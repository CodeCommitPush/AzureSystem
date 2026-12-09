# Connect Scout to Azure SQL

The repository now deploys a Node.js 22 managed Functions API alongside the existing Static Web App. The frontend calls /api/scout/prospects and saves notes/status through PATCH. All API routes require the SWA workspace role; handlers also check the platform-provided principal. Writes require JSON and the configured same-origin Origin header. Never deploy this backend as a standalone public Function App: it trusts the SWA identity header.

## 1. Register the backend identity

In Azure Portal > Microsoft Entra ID > App registrations > New registration:
- Name: scout-api
- Supported accounts: this organizational directory only (single tenant)
- Redirect URI: leave blank (this app is a backend identity, not the website login).

Record Application (client) ID and Directory (tenant) ID. Under Certificates & secrets, create a client secret; copy its VALUE directly to Azure's backend settings in step 3. Do not copy secrets into GitHub, frontend files, chat, logs or screenshots. Record its expiry and rotate before expiry. No delegated Microsoft Graph permissions are needed for this API.

Use the Application (client) ID for both SCOUT_CLIENT_ID and explicit SQL service-principal SID creation. Do not substitute either Object ID.

## 2. Grant database access

Open embedded-rd-scout > Query editor as the Entra admin. For the corrected identity and restricted grants, follow section 7 of the [working Azure setup runbook](../../../docs/azure-setup-runbook.md). The original database/002_grant_api_access.sql uses the wrong ID and must not be run unmodified. Do not rerun 001_initial_schema.sql. This grants table SELECT, two-column UPDATE and INSERT on companies/people for the explicit test button. It grants no database owner, schema modification or DELETE permissions. WITH SID avoids requiring directory-reader permissions on the SQL server identity.

## 3. Configure API settings

In Static Web Apps > levchenko-home > Settings > Environment variables (called Configuration/Application settings in some portal versions), add these BACKEND application settings for Production:

| Name | Value |
|---|---|
| SCOUT_SQL_SERVER | embedded-scout.database.windows.net |
| SCOUT_SQL_DATABASE | embedded-rd-scout |
| SCOUT_TENANT_ID | Directory (tenant) ID |
| SCOUT_CLIENT_ID | Application (client) ID |
| SCOUT_CLIENT_SECRET | Client secret VALUE |
| SCOUT_SITE_ORIGIN | Exact homepage origin, e.g. https://your-site.azurestaticapps.net (no trailing slash or path) |

Save and press Apply. These are server-side settings, not GitHub build variables. Azure injects them into managed Functions. Preview environments do not automatically get permission to the production database; do not copy production credentials to untrusted preview deployments. The website can load while the API reports an incomplete-setup error.

## 4. Allow the backend through the SQL firewall

The rule for your own client IP permits Query editor but not the hosted API. Keep Public network access on Selected networks. For the managed Static Web Apps backend, the simple connection option is SQL server > Networking > Allow Azure services and resources to access this server > Yes, then Save.

This setting admits network connections from Azure resources outside your subscription too; it does NOT grant database authentication or permissions. Entra authentication and the restricted scout-api user still enforce access. If that wider network scope is unsuitable, keep it off: a separate backend with controlled egress or private networking is a different hosting setup and must be planned before switching. Managed SWA Functions do not support managed identity; their outbound IPs are not exposed as a stable app-specific firewall allowlist.

## 5. Verify persistence

Wait for the GitHub deployment to succeed, sign in to your homepage, and open Scout. It should show Connected to Azure SQL and an empty list. Click Add fictional test prospect once (repeating the request reuses the same fixed IDs), select it, edit notes/status, Save changes, and reload the page. The saved values should remain. No real person or outreach is involved. Do not report the connection verified until this works against Azure.

Check an unsigned private browser window cannot read /api/scout/prospects and an authenticated account without workspace cannot access it. Failed writes must show an error, never a saved message. If setup is correct but the first request fails, a paused serverless database may need time to resume; retry rather than changing credentials.

## Limits and operation

- List queries return at most 500 people and display a truncation notice when more exist. Search and filters run on that loaded subset.
- Notes are limited to 4,000 characters for this first UI; contact-status values are constrained. Edits compare previous notes/status so concurrent changes return a conflict rather than overwriting silently.
- The database uses UTC dates. Sources/evidence are read from SQL; no AI search or general create/import form is implemented yet.
- A cached small connection pool closes idle connections, helping avoid holding the free serverless database awake unnecessarily. No polling/keepalive requests are added.
- After testing, you may remove the test endpoint and revoke the two INSERT grants if manual creation is not needed. Do not delete test records casually after evidence is attached.
- Original free database overage settings remain controlled in Azure, not this repository. No paid resource has been provisioned by this change.

## Local checks

From backend/: npm ci && npm test. Tests use mocked repositories and make no Azure calls. They check role/provider enforcement, request validation, same-origin writes, concurrency response handling and safe errors. Live SQL queries and Azure authentication/network access still require step 5.

References:
- https://learn.microsoft.com/azure/static-web-apps/faq
- https://learn.microsoft.com/azure/static-web-apps/application-settings
- https://learn.microsoft.com/azure/static-web-apps/languages-runtimes
- https://learn.microsoft.com/sql/t-sql/statements/create-user-transact-sql
