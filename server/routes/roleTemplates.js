/**
 * Role Template API.
 * CRUD for role templates and their per-module permission matrices.
 */
const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');

async function tableExists(pool, tableName) {
  const r = await pool.request().query(`SELECT OBJECT_ID('dbo.${tableName}', 'U') AS tid`);
  return r.recordset[0].tid != null;
}

async function isAdmin(req) {
  if (!req.user) return false;

  const emailOrUsername = req.user.username || req.user.email || '';
  const adminEmails = (process.env.APP_ADMIN_EMAIL || '')
    .split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (adminEmails.length && emailOrUsername && adminEmails.includes(emailOrUsername.toLowerCase())) {
    return true;
  }

  const pool = await getPool();
  if (!(await tableExists(pool, 'Members'))) return false;

  if (req.user.oid) {
    const r = await pool.request()
      .input('oid', sql.NVarChar(100), req.user.oid)
      .query("SELECT 1 FROM dbo.Members WHERE AzureAdOid = @oid AND AccountRole = 'account_admin'");
    if (r.recordset.length > 0) return true;
    if (await tableExists(pool, 'AppAdmin')) {
      const admin = await pool.request()
        .input('oid', sql.NVarChar(100), req.user.oid)
        .query('SELECT 1 FROM dbo.AppAdmin WHERE AzureAdOid = @oid');
      if (admin.recordset.length > 0) return true;
    }
  }

  if (emailOrUsername) {
    const r = await pool.request()
      .input('email', sql.NVarChar(200), emailOrUsername)
      .query("SELECT 1 FROM dbo.Members WHERE Email = @email AND AccountRole = 'account_admin'");
    if (r.recordset.length > 0) return true;
  }

  return false;
}

// GET /api/role-templates
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'RoleTemplates'))) return res.json([]);

    const hasPM = await tableExists(pool, 'ProjectMembers');
    const r = await pool.request().query(`
      SELECT rt.*
        ${hasPM ? ", (SELECT COUNT(*) FROM dbo.ProjectMembers pm WHERE pm.RoleTemplateId = rt.Id) AS AssignedCount" : ", 0 AS AssignedCount"}
      FROM dbo.RoleTemplates rt
      ORDER BY rt.IsSystem DESC, rt.Name
    `);
    res.json(r.recordset);
  } catch (err) {
    console.error('GET /api/role-templates error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/role-templates/:id
router.get('/:id', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'RoleTemplates'))) return res.status(404).json({ error: 'Role template schema not deployed yet' });

    const r = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM dbo.RoleTemplates WHERE Id = @id');
    if (r.recordset.length === 0) return res.status(404).json({ error: 'Role template not found' });

    let permissions = [];
    if (await tableExists(pool, 'RoleTemplatePermissions')) {
      const perms = await pool.request()
        .input('id', sql.Int, req.params.id)
        .query('SELECT * FROM dbo.RoleTemplatePermissions WHERE RoleTemplateId = @id ORDER BY Module');
      permissions = perms.recordset;
    }

    res.json({ ...r.recordset[0], permissions });
  } catch (err) {
    console.error('GET /api/role-templates/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/role-templates
router.post('/', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'RoleTemplates'))) return res.status(503).json({ error: 'Role template schema not deployed yet' });
    if (!(await isAdmin(req))) return res.status(403).json({ error: 'Admin required' });

    const { name, description, isDefault, companyId } = req.body;
    if (!name) return res.status(400).json({ error: 'Name is required' });
    const r = await pool.request()
      .input('name', sql.NVarChar(100), name)
      .input('description', sql.NVarChar(500), description || null)
      .input('isDefault', sql.Bit, isDefault ? 1 : 0)
      .input('companyId', sql.Int, companyId || null)
      .query(`
        INSERT INTO dbo.RoleTemplates (Name, Description, IsDefault, IsSystem, CompanyId)
        OUTPUT INSERTED.*
        VALUES (@name, @description, @isDefault, 0, @companyId)
      `);

    res.status(201).json(r.recordset[0]);
  } catch (err) {
    console.error('POST /api/role-templates error:', err);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/role-templates/:id
router.put('/:id', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'RoleTemplates'))) return res.status(503).json({ error: 'Role template schema not deployed yet' });
    if (!(await isAdmin(req))) return res.status(403).json({ error: 'Admin required' });

    const { name, description, isDefault } = req.body;

    const existing = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT IsSystem FROM dbo.RoleTemplates WHERE Id = @id');
    if (existing.recordset.length === 0) return res.status(404).json({ error: 'Not found' });
    if (existing.recordset[0].IsSystem) return res.status(400).json({ error: 'Cannot modify system role templates' });

    const r = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('name', sql.NVarChar(100), name || null)
      .input('description', sql.NVarChar(500), description || null)
      .input('isDefault', sql.Bit, isDefault != null ? (isDefault ? 1 : 0) : null)
      .query(`
        UPDATE dbo.RoleTemplates SET
          Name = COALESCE(@name, Name),
          Description = COALESCE(@description, Description),
          IsDefault = COALESCE(@isDefault, IsDefault)
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    res.json(r.recordset[0]);
  } catch (err) {
    console.error('PUT /api/role-templates/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/role-templates/:id
router.delete('/:id', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'RoleTemplates'))) return res.status(503).json({ error: 'Role template schema not deployed yet' });
    if (!(await isAdmin(req))) return res.status(403).json({ error: 'Admin required' });
    const existing = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT IsSystem FROM dbo.RoleTemplates WHERE Id = @id');
    if (existing.recordset.length === 0) return res.status(404).json({ error: 'Not found' });
    if (existing.recordset[0].IsSystem) return res.status(400).json({ error: 'Cannot delete system role templates' });

    const usage = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT COUNT(*) AS cnt FROM dbo.ProjectMembers WHERE RoleTemplateId = @id');
    if (usage.recordset[0].cnt > 0) {
      return res.status(400).json({ error: `Template is assigned to ${usage.recordset[0].cnt} project members` });
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.RoleTemplatePermissions WHERE RoleTemplateId = @id');
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.RoleTemplates WHERE Id = @id');

    res.json({ message: 'Role template deleted' });
  } catch (err) {
    console.error('DELETE /api/role-templates/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/role-templates/:id/permissions
router.get('/:id/permissions', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'RoleTemplatePermissions'))) return res.json([]);
    const r = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM dbo.RoleTemplatePermissions WHERE RoleTemplateId = @id ORDER BY Module');
    res.json(r.recordset);
  } catch (err) {
    console.error('GET /api/role-templates/:id/permissions error:', err);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/role-templates/:id/permissions
router.put('/:id/permissions', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'RoleTemplatePermissions'))) return res.status(503).json({ error: 'Role template schema not deployed yet' });
    if (!(await isAdmin(req))) return res.status(403).json({ error: 'Admin required' });

    const { permissions } = req.body;
    if (!Array.isArray(permissions)) return res.status(400).json({ error: 'permissions array required' });
    for (const perm of permissions) {
      if (!perm.module || !perm.accessLevel) continue;
      await pool.request()
        .input('roleId', sql.Int, req.params.id)
        .input('module', sql.NVarChar(50), perm.module)
        .input('level', sql.NVarChar(20), perm.accessLevel)
        .query(`
          MERGE dbo.RoleTemplatePermissions AS t
          USING (SELECT @roleId AS RoleTemplateId, @module AS Module) AS s
            ON t.RoleTemplateId = s.RoleTemplateId AND t.Module = s.Module
          WHEN MATCHED THEN UPDATE SET AccessLevel = @level
          WHEN NOT MATCHED THEN INSERT (RoleTemplateId, Module, AccessLevel) VALUES (@roleId, @module, @level);
        `);
    }

    const r = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM dbo.RoleTemplatePermissions WHERE RoleTemplateId = @id ORDER BY Module');
    res.json(r.recordset);
  } catch (err) {
    console.error('PUT /api/role-templates/:id/permissions error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
