"use strict";
const sql = require("mssql");
let pending;
function configuration(env = process.env) {
  for (const key of ["SCOUT_SQL_SERVER", "SCOUT_SQL_DATABASE", "SCOUT_TENANT_ID", "SCOUT_CLIENT_ID", "SCOUT_CLIENT_SECRET"]) {
    if (!env[key]) throw Object.assign(new Error("Missing backend configuration"), { code: "CONFIG_MISSING" });
  }
  return {
    server: env.SCOUT_SQL_SERVER, database: env.SCOUT_SQL_DATABASE,
    authentication: { type: "azure-active-directory-service-principal-secret", options: {
      tenantId: env.SCOUT_TENANT_ID, clientId: env.SCOUT_CLIENT_ID, clientSecret: env.SCOUT_CLIENT_SECRET
    } },
    options: { encrypt: true, trustServerCertificate: false },
    pool: { max: 3, min: 0, idleTimeoutMillis: 10000 },
    connectionTimeout: 20000, requestTimeout: 20000
  };
}
async function pool() {
  if (!pending) {
    const connection = new sql.ConnectionPool(configuration());
    connection.on("error", () => { pending = undefined; connection.close().catch(() => {}); });
    pending = connection.connect().catch(error => { pending = undefined; throw error; });
  }
  return pending;
}
module.exports = { pool, configuration, sql };
