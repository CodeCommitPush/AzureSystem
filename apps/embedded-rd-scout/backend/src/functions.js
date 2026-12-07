"use strict";
const { app } = require("@azure/functions");
const handlers = require("./handlers").makeHandlers(require("./repository"));
// SWA verifies the session and overwrites x-ms-client-principal before forwarding.
// The handlers check the workspace role too. Do not expose this as a standalone public Function App.
app.http("scoutProspects", { methods: ["GET"], authLevel: "anonymous", route: "scout/prospects", handler: handlers.list });
app.http("scoutUpdate", { methods: ["PATCH"], authLevel: "anonymous", route: "scout/prospects/{id}", handler: handlers.update });
app.http("scoutTestProspect", { methods: ["POST"], authLevel: "anonymous", route: "scout/test-prospect", handler: handlers.testProspect });
