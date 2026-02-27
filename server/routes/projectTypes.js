const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// GET all project types
router.get('/', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(
      'SELECT Id, Name, Status, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.ProjectTypes ORDER BY Name'
    );
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/project-types error:', err);
    res.status(500).json({ error: 'Failed to fetch project types' });
  }
});

// GET single project type
router.get('/:id', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id, Name, Status, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.ProjectTypes WHERE Id = @id');
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Project type not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/project-types/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch project type' });
  }
});

// POST create project type
router.post('/', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { Name, Status } = req.body;
    const username = getUsername(req);
    const pool = await getPool();

    // Check for duplicate
    const existing = await pool.request()
      .input('name', sql.NVarChar, Name)
      .query('SELECT Id FROM dbo.ProjectTypes WHERE Name = @name');
    if (existing.recordset.length > 0) {
      return res.status(409).json({ error: `Project type '${Name}' already exists` });
    }

    const result = await pool.request()
      .input('name', sql.NVarChar, Name)
      .input('status', sql.NVarChar, Status || 'Active')
      .input('username', sql.NVarChar, username)
      .query(`
        INSERT INTO dbo.ProjectTypes (Name, Status, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate)
        VALUES (@name, @status, @username, @username, GETDATE(), GETDATE());
        SELECT SCOPE_IDENTITY() AS Id;
      `);
    res.status(201).json({ Id: result.recordset[0].Id, Name, Status: Status || 'Active' });
  } catch (err) {
    console.error('POST /api/project-types error:', err);
    res.status(500).json({ error: 'Failed to create project type' });
  }
});

// PUT update project type
router.put('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { Name, Status } = req.body;
    const username = getUsername(req);
    const pool = await getPool();

    // Check for duplicate (excluding current)
    const existing = await pool.request()
      .input('name', sql.NVarChar, Name)
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id FROM dbo.ProjectTypes WHERE Name = @name AND Id != @id');
    if (existing.recordset.length > 0) {
      return res.status(409).json({ error: `Project type '${Name}' already exists` });
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('name', sql.NVarChar, Name)
      .input('status', sql.NVarChar, Status)
      .input('username', sql.NVarChar, username)
      .query(`
        UPDATE dbo.ProjectTypes
        SET Name = @name, Status = @status, ModifiedBy = @username, ModifiedDate = GETDATE()
        WHERE Id = @id
      `);
    res.json({ Id: parseInt(req.params.id), Name, Status });
  } catch (err) {
    console.error('PUT /api/project-types/:id error:', err);
    res.status(500).json({ error: 'Failed to update project type' });
  }
});

// DELETE project type
router.delete('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.ProjectTypes WHERE Id = @id');
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/project-types/:id error:', err);
    res.status(500).json({ error: 'Failed to delete project type' });
  }
});

module.exports = router;
