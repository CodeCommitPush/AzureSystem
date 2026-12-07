# Scout: data model and deployment

## Current state
The Azure SQL schema has been created by the owner. /scout/ now uses the managed Functions API, with setup and persistence verification documented in backend-setup.md. No AI search is connected. The test button creates an explicitly fictional record only when requested.

## Tables
database/001_initial_schema.sql is a proposed Azure SQL / SQL Server (T-SQL) migration to run once on an empty application database. The owner executed it successfully in Azure SQL and confirmed all five tables.
- companies: UUID primary key, name, location and technical focus.
- people: UUID primary key; mandatory company FK; optional contact details, notes and verification date; constrained contact status.
- opportunities: company FK and optional contact. A composite FK enforces that the contact belongs to the same company.
- sources: URL, title and timestamps. A unique persisted SHA-256 URL hash prevents exact URL duplicates without indexing the full URL. Canonicalize URLs before insertion.
- evidence: mandatory source FK plus exactly one company, person or opportunity FK, enforced by a CHECK constraint.

Delete actions default to NO ACTION to preserve evidence. Names and emails are not unique; import duplicate review is required. Add evidence for each role, technical-fit or opportunity claim. Null last_verified_at means unverified. Timestamps are UTC; country is an ISO two-letter code by convention.

## Published layout and access
apps/portal/scout/ is inside the existing Azure deployment root; shared portal assets and workspace-role protection apply. No public route exception is added. SQL and docs are outside that published root. The sibling frontend directory is reserved for a future build-based frontend; current static UI is not duplicated.

## Next steps
Complete backend-setup.md: register the backend Entra identity, grant its database permissions and configure server-side application settings and networking. Verify persistence against Azure SQL, then add evidence-backed search imports with duplicate review. Constraint failure cases still need live database checks.

## UI verification
Check combined text/location/status filters, no-results state, detail selection, notes/status edits and Reload prospects. Changes save through the API. Search ignores case and filters the first 500 loaded prospects. The table scrolls and details stack on small screens. Data uses textContent and source links allow HTTP(S). The test prospect has no evidence and is explicitly unverified.

