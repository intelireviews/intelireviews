const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// GET all users (with company name), scoped to caller's company
router.get('/', requirePermission('users', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const request = pool.request();
    let query = `
      SELECT u.Id, u.Username, u.Email, u.FirstName, u.LastName, u.CompanyId, c.CompanyName,
             u.IsActive, u.IsAdmin, u.CreatedBy, u.ModifiedBy, u.CreatedDate, u.ModifiedDate
      FROM dbo.Users u
      LEFT JOIN dbo.Companies c ON u.CompanyId = c.Id`;
    if (!req.isAdmin && req.companyId) {
      query += ' WHERE u.CompanyId = @companyId';
      request.input('companyId', sql.Int, req.companyId);
    }
    query += ' ORDER BY u.LastName, u.FirstName';
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/users error:', err);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// GET single user by ID (with company and projects)
router.get('/:id', requirePermission('users', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const userResult = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT u.Id, u.Username, u.Email, u.FirstName, u.LastName, u.CompanyId, c.CompanyName,
               u.IsActive, u.IsAdmin, u.CreatedBy, u.ModifiedBy, u.CreatedDate, u.ModifiedDate
        FROM dbo.Users u
        LEFT JOIN dbo.Companies c ON u.CompanyId = c.Id
        WHERE u.Id = @id
      `);

    if (userResult.recordset.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Get user's project assignments
    const projectsResult = await pool.request()
      .input('userId', sql.Int, req.params.id)
      .query(`
        SELECT up.ProjectId, p.ProjectNumber, p.Plant
        FROM dbo.UserProjects up
        JOIN dbo.Projects p ON up.ProjectId = p.Id
        WHERE up.UserId = @userId
        ORDER BY p.ProjectNumber
      `);

    const user = {
      ...userResult.recordset[0],
      Projects: projectsResult.recordset
    };

    res.json(user);
  } catch (err) {
    console.error('GET /api/users/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

// POST create new user
router.post('/', requirePermission('users', 'admin'), async (req, res) => {
  try {
    const { Username, Email, FirstName, LastName, CompanyId, IsActive, IsAdmin } = req.body;
    const username = getUsername(req);

    if (!Username) {
      return res.status(400).json({ error: 'Username is required' });
    }

    const pool = await getPool();

    // Check for duplicate username
    const dupCheck = await pool.request()
      .input('Username', sql.NVarChar(100), Username)
      .query('SELECT Id FROM dbo.Users WHERE Username = @Username');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Username '${Username}' already exists` });
    }

    // Check for duplicate email if provided
    if (Email) {
      const emailCheck = await pool.request()
        .input('Email', sql.NVarChar(200), Email)
        .query('SELECT Id FROM dbo.Users WHERE Email = @Email');
      if (emailCheck.recordset.length > 0) {
        return res.status(409).json({ error: `Email '${Email}' already exists` });
      }
    }

    const result = await pool.request()
      .input('Username', sql.NVarChar(100), Username)
      .input('Email', sql.NVarChar(200), Email || null)
      .input('FirstName', sql.NVarChar(100), FirstName || null)
      .input('LastName', sql.NVarChar(100), LastName || null)
      .input('CompanyId', sql.Int, CompanyId || null)
      .input('IsActive', sql.Bit, IsActive !== false ? 1 : 0)
      .input('IsAdmin', sql.Bit, IsAdmin === true ? 1 : 0)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.Users (Username, Email, FirstName, LastName, CompanyId, IsActive, IsAdmin, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@Username, @Email, @FirstName, @LastName, @CompanyId, @IsActive, @IsAdmin, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/users error:', err);
    res.status(500).json({ error: 'Failed to create user' });
  }
});

// PUT update user
router.put('/:id', requirePermission('users', 'admin'), async (req, res) => {
  try {
    const { Username, Email, FirstName, LastName, CompanyId, IsActive, IsAdmin } = req.body;
    const username = getUsername(req);

    if (!Username) {
      return res.status(400).json({ error: 'Username is required' });
    }

    const pool = await getPool();

    // Check for duplicate username (excluding current)
    const dupCheck = await pool.request()
      .input('Username', sql.NVarChar(100), Username)
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id FROM dbo.Users WHERE Username = @Username AND Id != @id');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Username '${Username}' already exists` });
    }

    // Check for duplicate email if provided (excluding current)
    if (Email) {
      const emailCheck = await pool.request()
        .input('Email', sql.NVarChar(200), Email)
        .input('id', sql.Int, req.params.id)
        .query('SELECT Id FROM dbo.Users WHERE Email = @Email AND Id != @id');
      if (emailCheck.recordset.length > 0) {
        return res.status(409).json({ error: `Email '${Email}' already exists` });
      }
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('Username', sql.NVarChar(100), Username)
      .input('Email', sql.NVarChar(200), Email || null)
      .input('FirstName', sql.NVarChar(100), FirstName || null)
      .input('LastName', sql.NVarChar(100), LastName || null)
      .input('CompanyId', sql.Int, CompanyId || null)
      .input('IsActive', sql.Bit, IsActive !== false ? 1 : 0)
      .input('IsAdmin', sql.Bit, IsAdmin === true ? 1 : 0)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.Users
        SET Username = @Username,
            Email = @Email,
            FirstName = @FirstName,
            LastName = @LastName,
            CompanyId = @CompanyId,
            IsActive = @IsActive,
            IsAdmin = @IsAdmin,
            ModifiedBy = @ModifiedBy,
            ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/users/:id error:', err);
    res.status(500).json({ error: 'Failed to update user' });
  }
});

// DELETE user
router.delete('/:id', requirePermission('users', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();

    // Delete user's project assignments first
    await pool.request()
      .input('userId', sql.Int, req.params.id)
      .query('DELETE FROM dbo.UserProjects WHERE UserId = @userId');

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.Users WHERE Id = @id');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ message: 'User deleted successfully', deletedBy: username });
  } catch (err) {
    console.error('DELETE /api/users/:id error:', err);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

// ===================== USER PROJECT ASSIGNMENTS =====================

// GET user's project assignments
router.get('/:userId/projects', requirePermission('users', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('userId', sql.Int, req.params.userId)
      .query(`
        SELECT up.Id, up.UserId, up.ProjectId, p.ProjectNumber, p.Plant, up.CreatedBy, up.CreatedDate
        FROM dbo.UserProjects up
        JOIN dbo.Projects p ON up.ProjectId = p.Id
        WHERE up.UserId = @userId
        ORDER BY p.ProjectNumber
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/users/:userId/projects error:', err);
    res.status(500).json({ error: 'Failed to fetch user projects' });
  }
});

// POST assign project to user
router.post('/:userId/projects', requirePermission('users', 'admin'), async (req, res) => {
  try {
    const { ProjectId } = req.body;
    const username = getUsername(req);

    if (!ProjectId) {
      return res.status(400).json({ error: 'ProjectId is required' });
    }

    const pool = await getPool();

    // Check if assignment already exists
    const dupCheck = await pool.request()
      .input('UserId', sql.Int, req.params.userId)
      .input('ProjectId', sql.Int, ProjectId)
      .query('SELECT Id FROM dbo.UserProjects WHERE UserId = @UserId AND ProjectId = @ProjectId');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: 'User is already assigned to this project' });
    }

    const result = await pool.request()
      .input('UserId', sql.Int, req.params.userId)
      .input('ProjectId', sql.Int, ProjectId)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.UserProjects (UserId, ProjectId, CreatedBy)
        OUTPUT INSERTED.*
        VALUES (@UserId, @ProjectId, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/users/:userId/projects error:', err);
    res.status(500).json({ error: 'Failed to assign project to user' });
  }
});

// DELETE remove project assignment from user
router.delete('/:userId/projects/:projectId', requirePermission('users', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    const result = await pool.request()
      .input('UserId', sql.Int, req.params.userId)
      .input('ProjectId', sql.Int, req.params.projectId)
      .query('DELETE FROM dbo.UserProjects WHERE UserId = @UserId AND ProjectId = @ProjectId');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Project assignment not found' });
    }
    res.json({ message: 'Project assignment removed successfully', deletedBy: username });
  } catch (err) {
    console.error('DELETE /api/users/:userId/projects/:projectId error:', err);
    res.status(500).json({ error: 'Failed to remove project assignment' });
  }
});

module.exports = router;
