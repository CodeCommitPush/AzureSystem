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
function makeHandlers(repo, env = process.env) {
  function wrap(action, write = false) {
    return async (request, context) => {
      if (!authorized(request)) return reply(403, { error: "Access requires your invited Microsoft account." });
      if (write && !env.SCOUT_SITE_ORIGIN) return reply(503, { error: "Backend setup is incomplete. Configure SCOUT_SITE_ORIGIN in Azure." });
      if (write && !mutationAllowed(request, env.SCOUT_SITE_ORIGIN)) return reply(403, { error: "This change must be made from your Scout website." });
      try { return await action(request); }
      catch (error) {
        // Never log tokens, database messages, submitted notes or connection configuration.
        context?.error("Scout operation failed", { code: error.code || "UNKNOWN" });
        return reply(503, { error: "Database unavailable or backend setup incomplete. Check Azure configuration, database permissions and networking, then retry." });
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
module.exports = { makeHandlers, authorized, mutationAllowed };
