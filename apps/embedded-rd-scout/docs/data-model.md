# Scout: data model and deployment

## Current state
/scout/ uses fictional, in-memory demo data. Notes and status changes disappear on reload. No database, backend, AI search or paid Azure resource has been created.

## Tables
database/001_initial_schema.sql is a proposed Azure SQL / SQL Server (T-SQL) migration to run once on an empty application database. It has not been executed against SQL Server.
- companies: UUID primary key, name, location and technical focus.
- people: UUID primary key; mandatory company FK; optional contact details, notes and verification date; constrained contact status.
- opportunities: company FK and optional contact. A composite FK enforces that the contact belongs to the same company.
- sources: URL, title and timestamps. A unique persisted SHA-256 URL hash prevents exact URL duplicates without indexing the full URL. Canonicalize URLs before insertion.
- evidence: mandatory source FK plus exactly one company, person or opportunity FK, enforced by a CHECK constraint.

Delete actions default to NO ACTION to preserve evidence. Names and emails are not unique; import duplicate review is required. Add evidence for each role, technical-fit or opportunity claim. Null last_verified_at means unverified. Timestamps are UTC; country is an ISO two-letter code by convention.

## Published layout and access
apps/portal/scout/ is inside the existing Azure deployment root; shared portal assets and workspace-role protection apply. No public route exception is added. SQL and docs are outside that published root. The sibling frontend directory is reserved for a future build-based frontend; current static UI is not duplicated.

## Next steps
Provision the selected database and execute/test the migration, including FK, URL uniqueness and exactly-one-target constraints. Add a backend with managed identity or server-side secrets; never expose database credentials in browser code. Enforce workspace authorization on every API endpoint and use validated inputs with parameterized SQL. Replace demo records with API queries, then persist edits. Add evidence-backed search imports with duplicate review.

## UI verification
Check combined text/location/status filters, no-results state, detail selection, notes/status edits and Reset demo. Changes are tab-only. Search ignores case. Table scrolls and details stack on small screens. All data is rendered through textContent; source links are limited to HTTP(S). All sample companies and people are fictional and source links use reserved example.com URLs.
