"use strict";

const statuses = new Set(["new", "shortlisted", "contacted", "replied", "not_interested"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" };
function reply(status, body) { return { status, headers, jsonBody: body }; }
function authorized(request) {
  try {
    const raw = request.headers.get("x-ms-client-principal");
    if (!raw || raw.length > 20000) return false;
    const p = JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
    return p.identityProvider === "aad" && typeof p.userId === "string" && !!p.userId &&
      Array.isArray(p.userRoles) && p.userRoles.includes("authenticated") && p.userRoles.includes("workspace");
  } catch { return false; }
}
function mutationAllowed(request, siteOrigin) {
  if (!siteOrigin) return false;
  try {
    return new URL(siteOrigin).origin === request.headers.get("origin") &&
      request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json";
  } catch { return false; }
}
function databaseFailure(error, env) {
  const keys = ["SCOUT_SQL_SERVER","SCOUT_SQL_DATABASE","SCOUT_TENANT_ID","SCOUT_CLIENT_ID","SCOUT_CLIENT_SECRET"];
  const missing = keys.filter(key => !env[key]?.trim());
  if (missing.length) return { code: "CONFIG_MISSING", error: "Missing Azure backend settings: " + missing.join(", ") + ". Add them to levchenko-home Production environment variables and save." };
  // The driver can wrap Entra failures in nested AggregateError.errors.
  const chain = [], queue = [error], seen = new Set();
  while (queue.length && chain.length < 50) {
    const item = queue.shift();
    if (!item || typeof item !== "object" || seen.has(item)) continue;
    seen.add(item); chain.push(item);
    queue.push(item.originalError, item.info, item.cause);
    if (Array.isArray(item.errors)) queue.push(...item.errors.slice(0,20));
    if (Array.isArray(item.precedingErrors)) queue.push(...item.precedingErrors.slice(0,20));
  }
  const numbers = chain.map(e => Number(e.number));
  const codes = chain.map(e => e.code);
  const text = chain.map(e => String(e.message || "")).join(" ");
  if (numbers.includes(40615) || /firewall|not allowed to access the server/i.test(text))
    return { code: "SQL_FIREWALL", error: "The SQL firewall rejected the backend connection. Check embedded-scout server Networking settings." };
  if (/AADSTS7000215|AADSTS7000222/i.test(text))
    return { code: "CLIENT_SECRET", error: "Microsoft rejected the backend client secret. Check SCOUT_CLIENT_SECRET contains the secret Value (not Secret ID), and that it has not expired." };
  if (/AADSTS700016|AADSTS90002/i.test(text))
    return { code: "APP_IDENTITY", error: "Microsoft could not find the backend application in this tenant. Check SCOUT_CLIENT_ID is Application (client) ID and SCOUT_TENANT_ID is Directory (tenant) ID." };
  if (numbers.includes(229))
    return { code: "SQL_PERMISSION", error: "The backend signed in but lacks permission to query the database. Check the scout-api database grants." };
  if (numbers.includes(208))
    return { code: "SQL_SCHEMA", error: "The backend reached a database where Scout tables were not found. Check SCOUT_SQL_DATABASE is embedded-rd-scout." };
  if (codes.includes("EFEDAUTH")) {
    const aadCode = text.match(/AADSTS[0-9]{5,10}/i)?.[0].toUpperCase();
    return { code: "ENTRA_TOKEN", error: "Microsoft could not issue the backend's SQL access token" + (aadCode ? " (" + aadCode + ")" : "") + ". Check the backend application client ID, tenant ID and client secret Value. Database tables do not need to be recreated." };
  }
  if (codes.includes("ELOGIN") || numbers.includes(18456))
    return { code: "SQL_LOGIN", error: "Backend database sign-in failed. Check its client ID, secret and the Enterprise application identity mapped to the scout-api database user." };
  if (codes.some(code => ["ETIMEOUT","ESOCKET","ENOTFOUND","ECONNREFUSED","EINSTLOOKUP"].includes(code)))
    return { code: "SQL_CONNECTION", error: "The backend could not establish a SQL connection. Check SCOUT_SQL_SERVER and the server firewall. If the database was paused, wait briefly and click Reload prospects." };
  if (codes.includes("EREQUEST"))
    return { code: "SQL_QUERY", error: "The backend reached SQL but its query failed. This needs a code or schema check. Report diagnostic SQL_QUERY." };
  const knownNames = ["TypeError","ReferenceError","SyntaxError","RangeError","AggregateError","AuthenticationError","CredentialUnavailableError","RestError","ConnectionError","RequestError"];
  const name = chain.map(e => e.name).find(n => knownNames.includes(n));
  const tag = name ? "DATABASE_ERROR/" + name : "DATABASE_ERROR/UNCLASSIFIED";
  return { code: "DATABASE_ERROR", error: "The backend failed with diagnostic " + tag + ". Report this diagnostic; no database reset is needed." };
}

function makeHandlers(repo, env = process.env) {
  function wrap(action, write = false) {
    return async (request, context) => {
      if (!authorized(request)) return reply(403, { error: "Access requires your invited Microsoft account." });
      if (write && !env.SCOUT_SITE_ORIGIN) return reply(503, { error: "Backend setup is incomplete. Configure SCOUT_SITE_ORIGIN in Azure." });
      if (write && !mutationAllowed(request, env.SCOUT_SITE_ORIGIN)) return reply(403, { error: "This change must be made from your Scout website." });
      try { return await action(request); }
      catch (error) {
        // Never log tokens, database messages, submitted notes or connection configuration.
        const failure = databaseFailure(error, env);
        context?.error("Scout operation failed", { code: failure.code });
        return reply(503, failure);
      }
    };
  }
  return {
    list: wrap(async () => reply(200, await repo.list())),
    update: wrap(async request => {
      if (!uuid.test(request.params.id || "")) return reply(400, { error: "Invalid prospect ID." });
      let body;
      try {
        const text = await request.text();
        if (Buffer.byteLength(text, "utf8") > 40000) return reply(413, { error: "Request too large." });
        body = JSON.parse(text);
      } catch { return reply(400, { error: "Expected a JSON request." }); }
      if (!body || !statuses.has(body.status) || typeof body.notes !== "string" || body.notes.length > 4000 ||
          !body.expected || !statuses.has(body.expected.status) || typeof body.expected.notes !== "string" || body.expected.notes.length > 4000) {
        return reply(400, { error: "Choose a valid status and use notes of at most 4,000 characters." });
      }
      const saved = await repo.update(request.params.id, body);
      return saved ? reply(200, { prospect: saved }) : reply(409, { error: "This prospect changed or was removed. Reload prospects before editing again." });
    }, true),
    testProspect: wrap(async () => reply(200, { prospect: await repo.ensureTestProspect() }), true)
  };
}
module.exports = { makeHandlers, authorized, mutationAllowed, databaseFailure };
