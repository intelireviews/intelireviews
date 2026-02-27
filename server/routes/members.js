/**
 * Unified Member Management API.
 * Replaces both Users and GuestUsers routes with a single member model.
 */
const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
let graph;
try { graph = require('../graph'); } catch (_) { graph = null; }

const REDIRECT_URL = process.env.MSAL_REDIRECT_URI || 'https://inteliplanning.azurewebsites.net';

async function tableExists(pool, tableName) {
  const r = await pool.request().query(`SELECT OBJECT_ID('dbo.${tableName}', 'U') AS tid`);
  return r.recordset[0].tid != null;
}

async function isAccountAdmin(req) {
  if (!req.user || !req.user.oid) return false;
  const pool = await getPool();
  if (!(await tableExists(pool, 'Members'))) return false;
  const r = await pool.request()
    .input('oid', sql.NVarChar(100), req.user.oid)
    .query("SELECT 1 FROM dbo.Members WHERE AzureAdOid = @oid AND AccountRole = 'account_admin'");
  if (r.recordset.length > 0) return true;
  if (!(await tableExists(pool, 'AppAdmin'))) return false;
  const admin = await pool.request()
    .input('oid', sql.NVarChar(100), req.user.oid)
    .query('SELECT 1 FROM dbo.AppAdmin WHERE AzureAdOid = @oid');
  return admin.recordset.length > 0;
}

async function getCurrentMember(req) {
  if (!req.user || !req.user.oid) return null;
  const pool = await getPool();
  if (!(await tableExists(pool, 'Members'))) return null;
  const r = await pool.request()
    .input('oid', sql.NVarChar(100), req.user.oid)
    .query('SELECT * FROM dbo.Members WHERE AzureAdOid = @oid');
  return r.recordset.length > 0 ? r.recordset[0] : null;
}

// GET /api/members/me
router.get('/me', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'Members'))) {
      return res.status(404).json({ error: 'Member schema not deployed yet' });
    }

    let member = await getCurrentMember(req);
    if (!member && req.user && req.user.oid) {
      member = await autoCreateMember(req);
    }
    if (!member) return res.status(404).json({ error: 'Member record not found' });

    let permissions = [];
    if ((await tableExists(pool, 'ProjectMembers')) && (await tableExists(pool, 'RoleTemplatePermissions'))) {
      const perms = await pool.request()
        .input('memberId', sql.Int, member.Id)
        .query(`
          SELECT pm.ProjectId, rtp.Module, rtp.AccessLevel
          FROM dbo.ProjectMembers pm
          JOIN dbo.RoleTemplatePermissions rtp ON pm.RoleTemplateId = rtp.RoleTemplateId
          WHERE pm.MemberId = @memberId
        `);
      permissions = perms.recordset;
    }

    res.json({ member, permissions });
  } catch (err) {
    console.error('GET /api/members/me error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/members/by-project/:projectId -- efficient fetch of members assigned to a project
router.get('/by-project/:projectId', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'ProjectMembers')) || !(await tableExists(pool, 'Members'))) {
      return res.json([]);
    }
    const hasRoleTemplates = await tableExists(pool, 'RoleTemplates');
    const r = await pool.request()
      .input('projectId', sql.Int, req.params.projectId)
      .query(`
        SELECT pm.Id, pm.MemberId, pm.RoleTemplateId, pm.AddedBy, pm.AddedAt,
               m.Email AS MemberEmail, m.DisplayName AS MemberName, m.CompanyId
               ${hasRoleTemplates ? ", rt.Name AS RoleName" : ", NULL AS RoleName"}
        FROM dbo.ProjectMembers pm
        JOIN dbo.Members m ON pm.MemberId = m.Id
        ${hasRoleTemplates ? "JOIN dbo.RoleTemplates rt ON pm.RoleTemplateId = rt.Id" : ""}
        WHERE pm.ProjectId = @projectId
        ORDER BY m.DisplayName
      `);
    res.json(r.recordset);
  } catch (err) {
    console.error('GET /api/members/by-project/:projectId error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/members/for-project/:projectId -- members eligible to be added (same company as project)
router.get('/for-project/:projectId', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'Members'))) return res.json([]);

    const proj = await pool.request()
      .input('projectId', sql.Int, req.params.projectId)
      .query('SELECT CompanyId FROM dbo.Projects WHERE Id = @projectId');
    if (proj.recordset.length === 0) return res.status(404).json({ error: 'Project not found' });
    const projectCompanyId = proj.recordset[0].CompanyId;

    let query = `
      SELECT m.Id, m.Email, m.DisplayName, m.CompanyId, c.CompanyName
      FROM dbo.Members m
      LEFT JOIN dbo.Companies c ON m.CompanyId = c.Id
      WHERE m.Status = 'active'
    `;
    if (projectCompanyId) {
      query += ' AND m.CompanyId = @companyId';
    }
    query += ' ORDER BY m.DisplayName';

    const req2 = pool.request();
    if (projectCompanyId) req2.input('companyId', sql.Int, projectCompanyId);
    const r = await req2.query(query);
    res.json(r.recordset);
  } catch (err) {
    console.error('GET /api/members/for-project/:projectId error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/members
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'Members'))) return res.json([]);

    const admin = await isAccountAdmin(req);
    let query = `
      SELECT m.*, c.CompanyName
      FROM dbo.Members m
      LEFT JOIN dbo.Companies c ON m.CompanyId = c.Id
    `;
    if (!admin) {
      const me = await getCurrentMember(req);
      if (me && me.CompanyId) {
        query += ' WHERE m.CompanyId = @companyId';
        const r = await pool.request()
          .input('companyId', sql.Int, me.CompanyId)
          .query(query + ' ORDER BY m.DisplayName');
        return res.json(r.recordset);
      }
    }
    const r = await pool.request().query(query + ' ORDER BY m.DisplayName');
    res.json(r.recordset);
  } catch (err) {
    console.error('GET /api/members error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/members/:id
router.get('/:id', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'Members'))) return res.status(404).json({ error: 'Member schema not deployed yet' });

    const r = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT m.*, c.CompanyName
        FROM dbo.Members m LEFT JOIN dbo.Companies c ON m.CompanyId = c.Id
        WHERE m.Id = @id
      `);
    if (r.recordset.length === 0) return res.status(404).json({ error: 'Member not found' });
    res.json(r.recordset[0]);
  } catch (err) {
    console.error('GET /api/members/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

async function autoCreateMember(req) {
  if (!req.user || !req.user.oid) return null;
  const pool = await getPool();
  if (!(await tableExists(pool, 'Members'))) return null;
  const email = req.user.email || req.user.username || '';
  const tid = req.user.tid || null;

  let companyId = null;
  if (tid) {
    const co = await pool.request()
      .input('tid', sql.NVarChar(100), tid)
      .query('SELECT Id FROM dbo.Companies WHERE AzureTenantId = @tid');
    if (co.recordset.length > 0) companyId = co.recordset[0].Id;
  }

  const result = await pool.request()
    .input('oid', sql.NVarChar(100), req.user.oid)
    .input('email', sql.NVarChar(256), email)
    .input('displayName', sql.NVarChar(256), req.user.name || email)
    .input('companyId', sql.Int, companyId)
    .query(`
      INSERT INTO dbo.Members (AzureAdOid, Email, DisplayName, CompanyId, AccountRole, MemberType, Status, LastLoginAt)
      OUTPUT INSERTED.*
      VALUES (@oid, @email, @displayName, @companyId, 'member', 'internal', 'active', GETUTCDATE())
    `);
  return result.recordset[0] || null;
}

// POST /api/members (create/invite)
router.post('/', async (req, res) => {
  try {
    const pool0 = await getPool();
    if (!(await tableExists(pool0, 'Members'))) return res.status(503).json({ error: 'Member schema not deployed yet' });

    const admin = await isAccountAdmin(req);
    if (!admin) return res.status(403).json({ error: 'Account admin required' });

    const { email, displayName, firstName, lastName, companyId, accountRole, memberType } = req.body;
    if (!email) return res.status(400).json({ error: 'Email is required' });

    const pool = await getPool();
    const type = memberType || 'internal';
    let oid = null;

    if (type === 'guest' && graph && graph.isGraphConfigured()) {
      try {
        const invitation = await graph.inviteGuest(email, REDIRECT_URL);
        oid = invitation.invitedUser?.id || null;
      } catch (e) {
        console.error('B2B invite failed:', e.message);
      }
    }

    if (!oid && graph && graph.isGraphConfigured()) {
      try {
        const user = await graph.getUserByEmailOrUpn(email);
        if (user) oid = user.id;
      } catch (_) {}
    }

    oid = oid || `pending-${Date.now()}`;

    const result = await pool.request()
      .input('oid', sql.NVarChar(100), oid)
      .input('email', sql.NVarChar(256), email.trim())
      .input('displayName', sql.NVarChar(256), displayName || email)
      .input('firstName', sql.NVarChar(100), firstName || null)
      .input('lastName', sql.NVarChar(100), lastName || null)
      .input('companyId', sql.Int, companyId || null)
      .input('accountRole', sql.NVarChar(50), accountRole || 'member')
      .input('memberType', sql.NVarChar(20), type)
      .input('status', sql.NVarChar(20), type === 'guest' ? 'pending_invitation' : 'active')
      .input('invitedBy', sql.NVarChar(256), req.user.username || req.user.email || '')
      .query(`
        MERGE dbo.Members AS t
        USING (SELECT @email AS Email) AS s ON LOWER(t.Email) = LOWER(s.Email)
        WHEN NOT MATCHED THEN
          INSERT (AzureAdOid, Email, DisplayName, FirstName, LastName, CompanyId, AccountRole, MemberType, Status, InvitedBy, InvitedAt)
          VALUES (@oid, @email, @displayName, @firstName, @lastName, @companyId, @accountRole, @memberType, @status, @invitedBy, GETUTCDATE())
        WHEN MATCHED THEN
          UPDATE SET DisplayName = COALESCE(@displayName, t.DisplayName),
                     CompanyId = COALESCE(@companyId, t.CompanyId),
                     ModifiedAt = GETUTCDATE()
        OUTPUT INSERTED.*;
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/members error:', err);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/members/:id
router.put('/:id', async (req, res) => {
  try {
    const pool0 = await getPool();
    if (!(await tableExists(pool0, 'Members'))) return res.status(503).json({ error: 'Member schema not deployed yet' });

    const admin = await isAccountAdmin(req);
    if (!admin) return res.status(403).json({ error: 'Account admin required' });

    const { displayName, firstName, lastName, companyId, accountRole, status } = req.body;
    const pool = await getPool();

    const r = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('displayName', sql.NVarChar(256), displayName || null)
      .input('firstName', sql.NVarChar(100), firstName || null)
      .input('lastName', sql.NVarChar(100), lastName || null)
      .input('companyId', sql.Int, companyId != null ? companyId : null)
      .input('accountRole', sql.NVarChar(50), accountRole || null)
      .input('status', sql.NVarChar(20), status || null)
      .query(`
        UPDATE dbo.Members SET
          DisplayName = COALESCE(@displayName, DisplayName),
          FirstName = COALESCE(@firstName, FirstName),
          LastName = COALESCE(@lastName, LastName),
          CompanyId = COALESCE(@companyId, CompanyId),
          AccountRole = COALESCE(@accountRole, AccountRole),
          Status = COALESCE(@status, Status),
          ModifiedAt = GETUTCDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (r.recordset.length === 0) return res.status(404).json({ error: 'Member not found' });
    res.json(r.recordset[0]);
  } catch (err) {
    console.error('PUT /api/members/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/members/:id (deactivate)
router.delete('/:id', async (req, res) => {
  try {
    const pool0 = await getPool();
    if (!(await tableExists(pool0, 'Members'))) return res.status(503).json({ error: 'Member schema not deployed yet' });

    const admin = await isAccountAdmin(req);
    if (!admin) return res.status(403).json({ error: 'Account admin required' });

    const pool = await getPool();
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query("UPDATE dbo.Members SET Status = 'inactive', ModifiedAt = GETUTCDATE() WHERE Id = @id");
    res.json({ message: 'Member deactivated' });
  } catch (err) {
    console.error('DELETE /api/members/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/members/:id/projects
router.get('/:id/projects', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'ProjectMembers'))) return res.json([]);

    const hasRoleTemplates = await tableExists(pool, 'RoleTemplates');
    const r = await pool.request()
      .input('memberId', sql.Int, req.params.id)
      .query(`
        SELECT pm.*, p.ProjectName
               ${hasRoleTemplates ? ", rt.Name AS RoleName" : ", NULL AS RoleName"}
        FROM dbo.ProjectMembers pm
        JOIN dbo.Projects p ON pm.ProjectId = p.Id
        ${hasRoleTemplates ? "JOIN dbo.RoleTemplates rt ON pm.RoleTemplateId = rt.Id" : ""}
        WHERE pm.MemberId = @memberId
        ORDER BY p.ProjectName
      `);
    res.json(r.recordset);
  } catch (err) {
    console.error('GET /api/members/:id/projects error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/members/:id/projects
router.post('/:id/projects', async (req, res) => {
  try {
    const { projectId, roleTemplateId } = req.body;
    if (!projectId || !roleTemplateId) {
      return res.status(400).json({ error: 'projectId and roleTemplateId are required' });
    }
    const pool = await getPool();
    if (!(await tableExists(pool, 'ProjectMembers')) || !(await tableExists(pool, 'Members'))) {
      return res.status(503).json({ error: 'Member schema not deployed yet' });
    }

    // Enforce company isolation: member's company must match project's company
    const check = await pool.request()
      .input('memberId', sql.Int, req.params.id)
      .input('projectId', sql.Int, projectId)
      .query(`
        SELECT m.CompanyId AS MemberCompany, p.CompanyId AS ProjectCompany
        FROM dbo.Members m, dbo.Projects p
        WHERE m.Id = @memberId AND p.Id = @projectId
      `);
    if (check.recordset.length === 0) {
      return res.status(404).json({ error: 'Member or project not found' });
    }
    const { MemberCompany, ProjectCompany } = check.recordset[0];
    if (ProjectCompany && MemberCompany && MemberCompany !== ProjectCompany) {
      return res.status(403).json({ error: 'Member must belong to the same company as the project' });
    }

    const r = await pool.request()
      .input('projectId', sql.Int, projectId)
      .input('memberId', sql.Int, req.params.id)
      .input('roleId', sql.Int, roleTemplateId)
      .input('addedBy', sql.NVarChar(256), req.user.username || req.user.email || '')
      .query(`
        MERGE dbo.ProjectMembers AS t
        USING (SELECT @projectId AS ProjectId, @memberId AS MemberId) AS s
          ON t.ProjectId = s.ProjectId AND t.MemberId = s.MemberId
        WHEN NOT MATCHED THEN
          INSERT (ProjectId, MemberId, RoleTemplateId, AddedBy) VALUES (@projectId, @memberId, @roleId, @addedBy)
        WHEN MATCHED THEN
          UPDATE SET RoleTemplateId = @roleId
        OUTPUT INSERTED.*;
      `);
    res.status(201).json(r.recordset[0]);
  } catch (err) {
    console.error('POST /api/members/:id/projects error:', err);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/members/:id/projects/:pid
router.put('/:id/projects/:pid', async (req, res) => {
  try {
    const { roleTemplateId } = req.body;
    if (!roleTemplateId) return res.status(400).json({ error: 'roleTemplateId is required' });
    const pool = await getPool();
    if (!(await tableExists(pool, 'ProjectMembers'))) return res.status(503).json({ error: 'Member schema not deployed yet' });
    const r = await pool.request()
      .input('projectId', sql.Int, req.params.pid)
      .input('memberId', sql.Int, req.params.id)
      .input('roleId', sql.Int, roleTemplateId)
      .query(`
        UPDATE dbo.ProjectMembers SET RoleTemplateId = @roleId
        OUTPUT INSERTED.*
        WHERE ProjectId = @projectId AND MemberId = @memberId
      `);
    if (r.recordset.length === 0) return res.status(404).json({ error: 'Assignment not found' });
    res.json(r.recordset[0]);
  } catch (err) {
    console.error('PUT /api/members/:id/projects/:pid error:', err);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/members/:id/projects/:pid
router.delete('/:id/projects/:pid', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'ProjectMembers'))) return res.status(503).json({ error: 'Member schema not deployed yet' });
    await pool.request()
      .input('projectId', sql.Int, req.params.pid)
      .input('memberId', sql.Int, req.params.id)
      .query('DELETE FROM dbo.ProjectMembers WHERE ProjectId = @projectId AND MemberId = @memberId');
    res.json({ message: 'Removed from project' });
  } catch (err) {
    console.error('DELETE /api/members/:id/projects/:pid error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/members/bulk-invite
router.post('/bulk-invite', async (req, res) => {
  try {
    const pool0 = await getPool();
    if (!(await tableExists(pool0, 'Members'))) return res.status(503).json({ error: 'Member schema not deployed yet' });

    const admin = await isAccountAdmin(req);
    if (!admin) return res.status(403).json({ error: 'Account admin required' });

    const { emails, companyId, projectId, roleTemplateId } = req.body;
    if (!Array.isArray(emails) || emails.length === 0) {
      return res.status(400).json({ error: 'emails array is required' });
    }

    const results = [];
    for (const email of emails) {
      try {
        const fakeReq = { user: req.user, body: { email, companyId, memberType: 'guest' } };
        const pool = await getPool();
        let oid = `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`;

        if (graph && graph.isGraphConfigured()) {
          try {
            const invitation = await graph.inviteGuest(email, REDIRECT_URL);
            oid = invitation.invitedUser?.id || oid;
          } catch (_) {}
        }

        const r = await pool.request()
          .input('oid', sql.NVarChar(100), oid)
          .input('email', sql.NVarChar(256), email.trim())
          .input('companyId', sql.Int, companyId || null)
          .input('invitedBy', sql.NVarChar(256), req.user.username || req.user.email || '')
          .query(`
            MERGE dbo.Members AS t
            USING (SELECT @email AS Email) AS s ON LOWER(t.Email) = LOWER(s.Email)
            WHEN NOT MATCHED THEN
              INSERT (AzureAdOid, Email, DisplayName, CompanyId, MemberType, Status, InvitedBy, InvitedAt)
              VALUES (@oid, @email, @email, @companyId, 'guest', 'pending_invitation', @invitedBy, GETUTCDATE())
            OUTPUT INSERTED.Id;
          `);

        const memberId = r.recordset[0]?.Id;
        if (memberId && projectId && roleTemplateId) {
          await pool.request()
            .input('projectId', sql.Int, projectId)
            .input('memberId', sql.Int, memberId)
            .input('roleId', sql.Int, roleTemplateId)
            .input('addedBy', sql.NVarChar(256), req.user.username || '')
            .query(`
              MERGE dbo.ProjectMembers AS t
              USING (SELECT @projectId AS ProjectId, @memberId AS MemberId) AS s
                ON t.ProjectId = s.ProjectId AND t.MemberId = s.MemberId
              WHEN NOT MATCHED THEN
                INSERT (ProjectId, MemberId, RoleTemplateId, AddedBy) VALUES (@projectId, @memberId, @roleId, @addedBy);
            `);
        }

        results.push({ email, success: true, memberId });
      } catch (e) {
        results.push({ email, success: false, error: e.message });
      }
    }

    res.status(201).json({ results });
  } catch (err) {
    console.error('POST /api/members/bulk-invite error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
module.exports.isAccountAdmin = isAccountAdmin;
module.exports.getCurrentMember = getCurrentMember;
