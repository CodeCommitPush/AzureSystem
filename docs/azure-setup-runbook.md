# Azure workspace — setup and recovery runbook

**Status: working as of 9 December 2026.** The Scout UI reported `Connected to Azure SQL. Saved changes persist between visits.` after correcting the database identity and copying its permissions. This is the owner's reported live result, not a new independent Azure test.

## 1. What we built

The project is a modular private web workspace. The portal and Scout share one Azure Static Web App; CRM and bookkeeping are future applications, not implemented services.

```mermaid
flowchart TD
  G[GitHub main branch] -->|GitHub Actions deployment| W[Azure Static Web App]
  U[Browser] -->|Microsoft sign-in and workspace role| W
  W -->|Same-origin /api requests| F[Managed Node.js Azure Functions]
  F -->|Client credentials| E[Microsoft Entra ID]
  E -->|SQL access token| F
  F -->|Encrypted SQL connection| D[Azure SQL database]
```

There are two independent authentication layers: the human signs into the website; the backend application authenticates to SQL using its own Entra identity. The browser never receives the database secret or connects directly to SQL. No SQL username/password migration was performed.

## 2. Where things live

| Component | Location |
| --- | --- |
| Source control | This repository, `main` |
| Portal | `apps/portal/` |
| Scout UI | `apps/portal/scout/` |
| Website access rules | `apps/portal/staticwebapp.config.json` |
| API | `apps/embedded-rd-scout/backend/` |
| SQL connection configuration | `apps/embedded-rd-scout/backend/src/database.js` |
| API entry points | `apps/embedded-rd-scout/backend/src/functions.js` |
| SQL schema | `apps/embedded-rd-scout/database/001_initial_schema.sql` |
| Deployment | `.github/workflows/` |

Azure resources: the Static Web App, an Azure SQL logical server and database, and a single-tenant Microsoft Entra app registration for the backend. The backend runs as managed Static Web Apps Functions (Node.js 22); no separately deployed Function App is required. Actual resource hostnames, tenant/client GUIDs, account details and secret values are deliberately omitted from this public repository's runbook. Retrieve them in Azure Portal rather than guessing.

## 3. Website login

The Static Web App requires the custom `workspace` role, not just `authenticated`. Microsoft sign-in is enabled; GitHub login is blocked. To invite an authorized user, use Static Web App > Role Management > Invite, choose Microsoft Entra ID, assign `workspace`, and have the user accept the invitation. See [workspace access](authentication.md).

The `/api/*` route is protected by the same role. The API also validates the platform-provided identity and checks the origin for writes. Do not deploy these handlers directly as a standalone public Function App: their trust boundary depends on Static Web Apps.

## 4. Backend environment variables

Open the Static Web App > Settings > Environment variables, select Production, and save/apply changes. These values belong to the managed backend, not frontend JavaScript or GitHub source.

| Variable | Where to obtain the value |
| --- | --- |
| `SCOUT_SQL_SERVER` | Azure SQL logical server's fully qualified DNS name |
| `SCOUT_SQL_DATABASE` | Azure SQL database name |
| `SCOUT_TENANT_ID` | App registrations > backend app > Directory (tenant) ID |
| `SCOUT_CLIENT_ID` | App registrations > backend app > Application (client) ID |
| `SCOUT_CLIENT_SECRET` | Certificates & secrets > Client secrets > secret **Value** |
| `SCOUT_SITE_ORIGIN` | Exact website origin (scheme and hostname, no trailing slash) |

The driver (`mssql`) uses `azure-active-directory-service-principal-secret`, TLS encryption and certificate validation. It maintains a small connection pool. GitHub Actions' deployment token is a separate credential, already referenced as a GitHub Actions secret by the workflow.

## 5. The critical distinction between Azure IDs

| Identifier | Use here |
| --- | --- |
| Directory (tenant) ID | `SCOUT_TENANT_ID` |
| Application (client) ID | `SCOUT_CLIENT_ID` **and the SQL service principal SID** |
| App registration Object ID | Neither of the above |
| Enterprise application Object ID | Neither of the above for this explicit SQL SID creation |
| Client secret Value | `SCOUT_CLIENT_SECRET` |
| Secret ID | Metadata only, never the secret value |

For an explicitly created Azure SQL service principal (`CREATE USER ... WITH SID ..., TYPE = E`), Microsoft specifies the application/client ID. This is the central lesson from our debugging. See [Microsoft CREATE USER documentation](https://learn.microsoft.com/en-us/sql/t-sql/statements/create-user-transact-sql).

## 6. What went wrong and what fixed it

1. Microsoft could not find the backend application: an incorrect client ID had been entered. We replaced it with the Application (client) ID. The environment settings were not effective until Apply was pressed.
2. Microsoft rejected the client secret: we generated a fresh secret and copied its **Value**, not the Secret ID, into the backend settings.
3. Azure SQL still rejected the backend login: the original database user `scout-api` had been created with the enterprise application's object ID rather than the application/client ID.
4. We created a second contained database user, `scout-api-correct`, using the binary representation of the application/client ID.
5. We copied the old user's explicit object and column grants to the new user, preserving limited UPDATE rights. The new user already had CONNECT.
6. The owner confirmed the connection and persistence were working. The SQL-password alternative was not needed. No application code changes were required for this fix.

The original database user was deliberately retained during troubleshooting. Cleanup is pending; do not remove it or old client secrets without checking dependencies and testing the active identity first.

## 7. SQL identity and permissions — recovery reference

Run SQL only in the intended Scout database as an authorized Entra administrator. For the existing working deployment, these are diagnostic/recovery instructions, not steps to rerun routinely.

Read-only identity check:

```sql
SELECT name, type_desc,
       CAST(CAST(sid AS varbinary(16)) AS uniqueidentifier) AS principal_id_guid
FROM sys.database_principals
WHERE name IN ('scout-api', 'scout-api-correct');
```

The corrected user's GUID must equal the app registration's Application (client) ID. `principal_id_guid` is just a query alias, not SQL's integer principal_id.

To recreate the corrected identity only if absent, substitute the actual Application (client) ID:

```sql
DECLARE @id uniqueidentifier = TRY_CONVERT(uniqueidentifier,
    'REPLACE_WITH_APPLICATION_CLIENT_ID');
IF @id IS NULL THROW 50001, 'Set the application client ID.', 1;
DECLARE @sid varbinary(16) = CONVERT(varbinary(16), @id);
IF EXISTS (SELECT 1 FROM sys.database_principals
           WHERE name = N'scout-api-correct' AND sid <> @sid)
    THROW 50002, 'Existing user has a different SID; investigate.', 1;
IF NOT EXISTS (SELECT 1 FROM sys.database_principals
               WHERE name = N'scout-api-correct')
BEGIN
    DECLARE @sql nvarchar(max) = N'CREATE USER [scout-api-correct] WITH SID = '
        + CONVERT(nvarchar(34), @sid, 1) + N', TYPE = E;';
    EXEC sys.sp_executesql @sql;
END;
```

Review permissions (including column-level restrictions):

```sql
SELECT u.name, p.permission_name, p.state_desc,
       OBJECT_SCHEMA_NAME(p.major_id) AS schema_name,
       OBJECT_NAME(p.major_id) AS object_name,
       COL_NAME(p.major_id, NULLIF(p.minor_id, 0)) AS column_name
FROM sys.database_permissions p
JOIN sys.database_principals u ON u.principal_id = p.grantee_principal_id
WHERE u.name IN ('scout-api', 'scout-api-correct');
```

The intended grants, based on the original SQL script and the permission-copy procedure:

```sql
GRANT CONNECT TO [scout-api-correct];
GRANT SELECT, INSERT ON OBJECT::dbo.companies TO [scout-api-correct];
GRANT SELECT, INSERT ON OBJECT::dbo.people TO [scout-api-correct];
GRANT UPDATE (contact_status, notes) ON OBJECT::dbo.people TO [scout-api-correct];
GRANT SELECT ON OBJECT::dbo.opportunities TO [scout-api-correct];
GRANT SELECT ON OBJECT::dbo.sources TO [scout-api-correct];
GRANT SELECT ON OBJECT::dbo.evidence TO [scout-api-correct];
```

No broad database owner, DELETE or schema modification grants are needed. INSERT is for the explicit fictional test prospect endpoint. The old `002_grant_api_access.sql` is historical and contains the incorrect object-ID procedure; do not run it unmodified. Do not rerun the initial schema against an existing production database.

## 8. SQL network access

Network reachability is separate from authentication and permissions. SQL server > Networking controls the public endpoint/firewall. The original setup guide used Selected networks and the Allow Azure services and resources to access this server setting for managed SWA Functions, because a local IP rule alone does not permit the hosted API. The actual current firewall configuration has not been independently inspected.

That Azure-services option admits connections from Azure resources outside this subscription as well; database authentication still applies. Do not disable authentication or open all networks to fix a login problem. A more restrictive network design would require a separately planned hosting approach.

## 9. Deployment and API

Push to `main` triggers GitHub Actions. The workflow installs Node.js 22 dependencies, runs tests, and deploys the portal and managed API together. Check the Actions tab for success. Local tests: from `apps/embedded-rd-scout/backend`, run `npm ci` followed by `npm test`. These tests use mocks rather than proving live database connectivity.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/scout/prospects` | Read prospect list |
| PATCH | `/api/scout/prospects/{id}` | Save contact status and notes |
| POST | `/api/scout/test-prospect` | Add or reuse a fictional test record |

After a deployment or settings change, sign in, open Scout, check the connection banner, save a test change, refresh and verify persistence. Confirm that an unsigned browser and a signed-in user without `workspace` cannot read the API. Do not use real prospect data for testing.

## 10. Client secret renewal

Before expiry, create a new client secret under the existing backend app registration. Copy its Value immediately into `SCOUT_CLIENT_SECRET`, press Apply, and verify a fresh backend connection and save/reload test. Keep the existing secret until the replacement is verified, then remove the superseded secret if it has no other consumers. Record the expiration date in a private reminder, never the secret itself. The actual expiry is not known to this document.

## 11. Troubleshooting checklist

| Symptom | First check |
| --- | --- |
| Homepage redirects or access denied | Microsoft login and `workspace` role invitation |
| Application not found | Application/client ID and Directory/tenant ID; press Apply |
| Client secret rejected | Value vs Secret ID, expiry, correct app registration |
| Backend database sign-in failed | Correct database name and service principal SID (client ID) |
| Login works but query or write fails | Explicit table and column grants |
| Connection timeout | SQL firewall/network and serverless resume |
| Changes disappear on reload | API PATCH result and actual live DB connection |

Change one thing at a time. Never paste secrets into chat, screenshots, logs or source. Preserve the current working setup unless there is a specific reason to change it.

Related documentation: [backend setup](../apps/embedded-rd-scout/docs/backend-setup.md), [data model](../apps/embedded-rd-scout/docs/data-model.md), [workspace access](authentication.md).
