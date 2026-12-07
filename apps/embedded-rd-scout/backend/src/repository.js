"use strict";
const { pool, sql } = require("./database");
const select = `SELECT p.id, p.name, p.job_title AS role, p.contact_status AS status,
  ISNULL(p.notes, N'') AS notes, p.email, p.phone, p.profile_url AS profileUrl,
  p.last_verified_at AS lastVerifiedAt, c.name AS company, c.city, c.country,
  ISNULL(c.technical_focus, N'') AS fit,
  (SELECT e.claim, e.excerpt, s.url, s.title, s.retrieved_at AS retrievedAt
   FROM dbo.evidence e JOIN dbo.sources s ON s.id=e.source_id
   WHERE e.person_id=p.id OR e.company_id=c.id
   ORDER BY e.created_at DESC FOR JSON PATH) AS evidenceJson,
  (SELECT o.title, o.description, o.type, o.status
   FROM dbo.opportunities o WHERE o.company_id=c.id AND (o.person_id IS NULL OR o.person_id=p.id)
   ORDER BY o.discovered_at DESC FOR JSON PATH) AS opportunitiesJson
  FROM dbo.people p JOIN dbo.companies c ON c.id=p.company_id`;
function prospect(row) {
  const { evidenceJson, opportunitiesJson, ...rest } = row;
  return { ...rest, location: [row.city,row.country].filter(Boolean).join(", "),
    evidence: JSON.parse(evidenceJson || "[]"), opportunities: JSON.parse(opportunitiesJson || "[]") };
}
async function list() {
  const db = await pool();
  const result = await db.request().query(select.replace("SELECT p.id", "SELECT TOP (501) p.id") + " ORDER BY c.name, p.name, p.id");
  return { prospects: result.recordset.slice(0,500).map(prospect), truncated: result.recordset.length > 500 };
}
async function update(id, body) {
  const db = await pool();
  const result = await db.request().input("id",sql.UniqueIdentifier,id)
    .input("status",sql.VarChar(30),body.status).input("notes",sql.NVarChar(4000),body.notes)
    .input("oldStatus",sql.VarChar(30),body.expected.status).input("oldNotes",sql.NVarChar(4000),body.expected.notes)
    .query(`UPDATE dbo.people SET contact_status=@status, notes=@notes
      OUTPUT inserted.id WHERE id=@id AND contact_status=@oldStatus AND ISNULL(notes,N'')=@oldNotes;`);
  if (!result.recordset.length) return null;
  // Return the committed values from this operation, avoiding a second read racing another writer.
  return { id, status: body.status, notes: body.notes };
}
async function ensureTestProspect() {
  const db = await pool();
  await db.request().query(`SET XACT_ABORT ON;
    BEGIN TRANSACTION;
    IF NOT EXISTS (SELECT 1 FROM dbo.companies WITH (UPDLOCK,HOLDLOCK) WHERE id='11111111-1111-4111-8111-111111111111')
      INSERT dbo.companies(id,name,city,country,technical_focus)
      VALUES ('11111111-1111-4111-8111-111111111111',N'TEST — Fictional Scout Company',N'Lund','SE',N'C++, Embedded Linux, Yocto');
    IF NOT EXISTS (SELECT 1 FROM dbo.people WITH (UPDLOCK,HOLDLOCK) WHERE id='22222222-2222-4222-8222-222222222222')
      INSERT dbo.people(id,company_id,name,job_title,notes)
      VALUES ('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111',
      N'TEST — Fictional Prospect',N'Embedded Software Manager',N'Fictional test record. Nobody has been contacted.');
    COMMIT TRANSACTION;`);
  return { id: "22222222-2222-4222-8222-222222222222" };
}
module.exports = { list, update, ensureTestProspect };
