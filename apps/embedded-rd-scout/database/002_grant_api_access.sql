-- Run in embedded-rd-scout as the Microsoft Entra administrator.
-- Replace this value with Enterprise applications > scout-api > Object ID.
-- This is NOT the Object ID on the App registrations page or the client ID.
SET XACT_ABORT ON;
DECLARE @objectId uniqueidentifier = TRY_CONVERT(uniqueidentifier, 'REPLACE_WITH_ENTERPRISE_APPLICATION_OBJECT_ID');
IF @objectId IS NULL THROW 50001, 'Set the enterprise application Object ID before running this script.', 1;

DECLARE @sid varbinary(16) = CONVERT(varbinary(16), @objectId);
IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name=N'scout-api' AND sid <> @sid)
  THROW 50002, 'scout-api already exists with another identity. Review the existing user.', 1;
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name=N'scout-api')
BEGIN
  DECLARE @sql nvarchar(max) = N'CREATE USER [scout-api] WITH SID = ' + CONVERT(nvarchar(34), @sid, 1) + N', TYPE = E;';
  EXEC sys.sp_executesql @sql;
END;
GRANT CONNECT TO [scout-api];
GRANT SELECT ON OBJECT::dbo.companies TO [scout-api];
GRANT SELECT ON OBJECT::dbo.people TO [scout-api];
GRANT SELECT ON OBJECT::dbo.opportunities TO [scout-api];
GRANT SELECT ON OBJECT::dbo.sources TO [scout-api];
GRANT SELECT ON OBJECT::dbo.evidence TO [scout-api];
GRANT UPDATE (contact_status, notes) ON OBJECT::dbo.people TO [scout-api];
-- Only needed by the explicit fictional-test-prospect endpoint.
GRANT INSERT ON OBJECT::dbo.companies TO [scout-api];
GRANT INSERT ON OBJECT::dbo.people TO [scout-api];
