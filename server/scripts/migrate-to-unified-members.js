/**
 * Migration script: moves data from legacy tables into the unified Members model.
 *
 * Source tables -> Target:
 *   dbo.Users          -> dbo.Members (MemberType = 'internal')
 *   dbo.GuestCompany   -> dbo.Members (MemberType = 'guest')
 *   dbo.AppAdmin        -> Members.AccountRole = 'account_admin'
 *   dbo.CompanyAdmin    -> Members with company affiliation
 *   dbo.UserProjects    -> dbo.ProjectMembers (default "Engineer" role)
 *   dbo.ProjectGroupAdmin -> dbo.ProjectMembers ("Project Manager" role)
 *
 * Run once after the unified_members_schema.sql has been applied.
 * Safe to re-run -- uses MERGE to avoid duplicates.
 *
 * Usage: node server/scripts/migrate-to-unified-members.js
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env.azure') });
}
const { getPool, sql } = require('../db');

async function tableExists(pool, tableName) {
  const r = await pool.request()
    .input('name', sql.NVarChar(128), tableName)
    .query("SELECT 1 FROM sys.tables WHERE name = @name");
  return r.recordset.length > 0;
}

async function getRoleTemplateId(pool, roleName) {
  const r = await pool.request()
    .input('name', sql.NVarChar(100), roleName)
    .query('SELECT Id FROM dbo.RoleTemplates WHERE Name = @name AND IsSystem = 1');
  return r.recordset.length > 0 ? r.recordset[0].Id : null;
}

async function migrate() {
  const pool = await getPool();
  let migrated = { members: 0, guests: 0, admins: 0, projectMembers: 0 };

  // --- 1. Migrate dbo.Users -> dbo.Members ---
  if (await tableExists(pool, 'Users')) {
    const users = await pool.request().query(`
      SELECT u.Id, u.Username, u.Email, u.FirstName, u.LastName,
             u.CompanyId, u.IsActive, u.IsAdmin
      FROM dbo.Users u
    `);
    for (const u of users.recordset) {
      const oid = `legacy-user-${u.Id}`;
      const email = (u.Email || u.Username || '').trim();
      if (!email) continue;
      await pool.request()
        .input('oid', sql.NVarChar(100), oid)
        .input('email', sql.NVarChar(256), email)
        .input('displayName', sql.NVarChar(256), [u.FirstName, u.LastName].filter(Boolean).join(' ') || email)
        .input('firstName', sql.NVarChar(100), u.FirstName || null)
        .input('lastName', sql.NVarChar(100), u.LastName || null)
        .input('companyId', sql.Int, u.CompanyId || null)
        .input('accountRole', sql.NVarChar(50), u.IsAdmin ? 'project_admin' : 'member')
        .input('status', sql.NVarChar(20), u.IsActive ? 'active' : 'inactive')
        .query(`
          MERGE dbo.Members AS t
          USING (SELECT @oid AS AzureAdOid) AS s ON t.AzureAdOid = s.AzureAdOid
          WHEN NOT MATCHED THEN
            INSERT (AzureAdOid, Email, DisplayName, FirstName, LastName, CompanyId, AccountRole, MemberType, Status)
            VALUES (@oid, @email, @displayName, @firstName, @lastName, @companyId, @accountRole, 'internal', @status);
        `);
      migrated.members++;
    }
    console.log(`Migrated ${migrated.members} users -> Members`);
  }

  // --- 2. Migrate dbo.GuestCompany -> dbo.Members ---
  if (await tableExists(pool, 'GuestCompany')) {
    const guests = await pool.request().query(`
      SELECT gc.Id, gc.Email, gc.AzureAdOid, gc.CompanyId, gc.InvitedBy, gc.InvitedAt
      FROM dbo.GuestCompany gc
    `);
    for (const g of guests.recordset) {
      const oid = g.AzureAdOid || `legacy-guest-${g.Id}`;
      const email = (g.Email || '').trim();
      if (!email) continue;
      await pool.request()
        .input('oid', sql.NVarChar(100), oid)
        .input('email', sql.NVarChar(256), email)
        .input('companyId', sql.Int, g.CompanyId || null)
        .input('invitedBy', sql.NVarChar(256), g.InvitedBy || null)
        .input('invitedAt', sql.DateTime2, g.InvitedAt || null)
        .query(`
          MERGE dbo.Members AS t
          USING (SELECT @oid AS AzureAdOid) AS s ON t.AzureAdOid = s.AzureAdOid
          WHEN NOT MATCHED THEN
            INSERT (AzureAdOid, Email, DisplayName, CompanyId, MemberType, Status, InvitedBy, InvitedAt)
            VALUES (@oid, @email, @email, @companyId, 'guest', 'active', @invitedBy, @invitedAt)
          WHEN MATCHED AND t.MemberType = 'guest' THEN
            UPDATE SET CompanyId = COALESCE(t.CompanyId, @companyId),
                       InvitedBy = COALESCE(t.InvitedBy, @invitedBy);
        `);
      migrated.guests++;
    }
    console.log(`Migrated ${migrated.guests} guest company rows -> Members`);
  }

  // --- 3. Promote AppAdmin OIDs ---
  if (await tableExists(pool, 'AppAdmin')) {
    const admins = await pool.request().query('SELECT AzureAdOid FROM dbo.AppAdmin');
    for (const a of admins.recordset) {
      const oid = a.AzureAdOid;
      if (!oid) continue;
      const existing = await pool.request()
        .input('oid', sql.NVarChar(100), oid)
        .query('SELECT Id FROM dbo.Members WHERE AzureAdOid = @oid');
      if (existing.recordset.length > 0) {
        await pool.request()
          .input('oid', sql.NVarChar(100), oid)
          .query("UPDATE dbo.Members SET AccountRole = 'account_admin' WHERE AzureAdOid = @oid");
      } else {
        await pool.request()
          .input('oid', sql.NVarChar(100), oid)
          .query(`
            INSERT INTO dbo.Members (AzureAdOid, Email, DisplayName, AccountRole, MemberType, Status)
            VALUES (@oid, @oid, 'App Admin (migrated)', 'account_admin', 'internal', 'active')
          `);
      }
      migrated.admins++;
    }
    console.log(`Promoted ${migrated.admins} AppAdmin OIDs -> account_admin`);
  }

  // --- 4. Migrate UserProjects -> ProjectMembers ---
  const engineerRoleId = await getRoleTemplateId(pool, 'Engineer');
  const pmRoleId = await getRoleTemplateId(pool, 'Project Manager');

  if (await tableExists(pool, 'UserProjects') && engineerRoleId) {
    const ups = await pool.request().query(`
      SELECT up.UserId, up.ProjectId, up.CreatedBy
      FROM dbo.UserProjects up
    `);
    for (const up of ups.recordset) {
      const legacyOid = `legacy-user-${up.UserId}`;
      const member = await pool.request()
        .input('oid', sql.NVarChar(100), legacyOid)
        .query('SELECT Id FROM dbo.Members WHERE AzureAdOid = @oid');
      if (member.recordset.length === 0) continue;
      const memberId = member.recordset[0].Id;
      await pool.request()
        .input('projectId', sql.Int, up.ProjectId)
        .input('memberId', sql.Int, memberId)
        .input('roleId', sql.Int, engineerRoleId)
        .input('addedBy', sql.NVarChar(256), up.CreatedBy || 'migration')
        .query(`
          MERGE dbo.ProjectMembers AS t
          USING (SELECT @projectId AS ProjectId, @memberId AS MemberId) AS s
            ON t.ProjectId = s.ProjectId AND t.MemberId = s.MemberId
          WHEN NOT MATCHED THEN
            INSERT (ProjectId, MemberId, RoleTemplateId, AddedBy)
            VALUES (@projectId, @memberId, @roleId, @addedBy);
        `);
      migrated.projectMembers++;
    }
    console.log(`Migrated ${migrated.projectMembers} UserProjects -> ProjectMembers`);
  }

  // --- 5. Migrate ProjectGroupAdmin -> ProjectMembers with PM role ---
  if (await tableExists(pool, 'ProjectGroupAdmin') && pmRoleId) {
    const pgas = await pool.request().query('SELECT ProjectId, AzureAdOid FROM dbo.ProjectGroupAdmin');
    let pgaCount = 0;
    for (const pga of pgas.recordset) {
      const member = await pool.request()
        .input('oid', sql.NVarChar(100), pga.AzureAdOid)
        .query('SELECT Id FROM dbo.Members WHERE AzureAdOid = @oid');
      if (member.recordset.length === 0) continue;
      const memberId = member.recordset[0].Id;
      await pool.request()
        .input('projectId', sql.Int, pga.ProjectId)
        .input('memberId', sql.Int, memberId)
        .input('roleId', sql.Int, pmRoleId)
        .query(`
          MERGE dbo.ProjectMembers AS t
          USING (SELECT @projectId AS ProjectId, @memberId AS MemberId) AS s
            ON t.ProjectId = s.ProjectId AND t.MemberId = s.MemberId
          WHEN NOT MATCHED THEN
            INSERT (ProjectId, MemberId, RoleTemplateId, AddedBy)
            VALUES (@projectId, @memberId, @roleId, 'migration')
          WHEN MATCHED THEN
            UPDATE SET RoleTemplateId = @roleId;
        `);
      pgaCount++;
    }
    console.log(`Migrated ${pgaCount} ProjectGroupAdmin -> ProjectMembers (Project Manager)`);
  }

  console.log('Migration complete:', migrated);
  process.exit(0);
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
