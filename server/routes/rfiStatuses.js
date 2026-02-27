const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// Ensure Icon and State columns exist
async function ensureMigrations() {
  try {
    const pool = await getPool();
    const colCheck = await pool.request().query(`
      SELECT COUNT(*) as cnt FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.RFIStatuses') AND name = 'Icon'
    `);
    if (colCheck.recordset[0].cnt === 0) {
      await pool.request().query(`ALTER TABLE dbo.RFIStatuses ADD Icon NVARCHAR(50) NULL`);
      console.log('RFIStatuses: added Icon column');
    }
    const stateCheck = await pool.request().query(`
      SELECT COUNT(*) as cnt FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.RFIStatuses') AND name = 'State'
    `);
    if (stateCheck.recordset[0].cnt === 0) {
      await pool.request().query(`ALTER TABLE dbo.RFIStatuses ADD State NVARCHAR(50) NOT NULL DEFAULT('Active')`);
      console.log('RFIStatuses: added State column');
    }

    // Backfill default icons for existing statuses that have NULL Icon
    await pool.request().query(`
      UPDATE dbo.RFIStatuses SET Icon = 'draft'   WHERE Icon IS NULL AND StatusName = 'Draft';
      UPDATE dbo.RFIStatuses SET Icon = 'waiting'  WHERE Icon IS NULL AND StatusName = 'Waiting for Submission';
      UPDATE dbo.RFIStatuses SET Icon = 'review'   WHERE Icon IS NULL AND StatusName = 'Under Review';
      UPDATE dbo.RFIStatuses SET Icon = 'check'    WHERE Icon IS NULL AND StatusName = 'Closed';
    `);
  } catch (err) {
    console.error('RFIStatuses ensureMigrations error:', err);
  }
}
ensureMigrations();

// Default RFI statuses to seed per project
const DEFAULT_RFI_STATUSES = [
  { name: 'Draft',                  color: '#FFFF00', order: 1, icon: 'draft' },
  { name: 'Waiting for Submission', color: '#00FFFF', order: 2, icon: 'waiting' },
  { name: 'Under Review',           color: '#FF0000', order: 3, icon: 'review' },
  { name: 'Closed',                 color: '#80FF80', order: 4, icon: 'check' },
];

// Ensure table exists (column structure only - seeding per project happens on GET)
async function ensureRFIStatuses() {
  try {
    const pool = await getPool();

    await pool.request().query(`
      IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'RFIStatuses')
      BEGIN
        CREATE TABLE dbo.RFIStatuses (
          Id INT NOT NULL IDENTITY(1,1) PRIMARY KEY,
          StatusName NVARCHAR(100) NOT NULL,
          StatusDescription NVARCHAR(500) NULL,
          DisplayOrder INT NULL DEFAULT(0),
          Color NVARCHAR(20) NULL,
          ProjectId INT NOT NULL,
          CreatedBy NVARCHAR(100) NULL,
          ModifiedBy NVARCHAR(100) NULL,
          CreatedDate DATETIME NULL DEFAULT(GETDATE()),
          ModifiedDate DATETIME NULL DEFAULT(GETDATE())
        );
        CREATE UNIQUE NONCLUSTERED INDEX UQ_RFIStatuses_StatusName_ProjectId ON dbo.RFIStatuses (StatusName, ProjectId);
        CREATE UNIQUE NONCLUSTERED INDEX UQ_RFIStatuses_Color_ProjectId ON dbo.RFIStatuses (Color, ProjectId);
      END
    `);

    // Add ProjectId column if missing (existing tables)
    const colCheck = await pool.request().query(`
      SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'RFIStatuses' AND COLUMN_NAME = 'ProjectId'
    `);
    if (colCheck.recordset.length === 0) {
      await pool.request().query(`ALTER TABLE dbo.RFIStatuses ADD ProjectId INT NULL`);
      await pool.request().query(`UPDATE dbo.RFIStatuses SET ProjectId = 1 WHERE ProjectId IS NULL`);
      await pool.request().query(`ALTER TABLE dbo.RFIStatuses ALTER COLUMN ProjectId INT NOT NULL`);
    }

    console.log('RFIStatuses table ready');
  } catch (err) {
    console.error('Failed to ensure RFIStatuses table:', err);
  }
}

ensureRFIStatuses();

// Seed default statuses for a project if none exist
async function seedDefaultsForProject(pool, projectId) {
  const countResult = await pool.request()
    .input('projId', sql.Int, projectId)
    .query('SELECT COUNT(*) as cnt FROM dbo.RFIStatuses WHERE ProjectId = @projId');
  
  if (countResult.recordset[0].cnt === 0) {
    for (const s of DEFAULT_RFI_STATUSES) {
      await pool.request()
        .input('StatusName', sql.NVarChar(100), s.name)
        .input('Color', sql.NVarChar(20), s.color)
        .input('DisplayOrder', sql.Int, s.order)
        .input('Icon', sql.NVarChar(50), s.icon || null)
        .input('ProjectId', sql.Int, projectId)
        .input('CreatedBy', sql.NVarChar(100), 'system')
        .query(`
          INSERT INTO dbo.RFIStatuses (StatusName, DisplayOrder, Color, Icon, ProjectId, CreatedBy, ModifiedBy)
          VALUES (@StatusName, @DisplayOrder, @Color, @Icon, @ProjectId, @CreatedBy, @CreatedBy)
        `);
    }
    console.log(`RFI statuses seeded for project ${projectId}`);
  }
}

// GET all RFI statuses (scoped by projectId)
router.get('/', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const projectId = req.query.projectId ? parseInt(req.query.projectId) : null;
    const pool = await getPool();

    const request = pool.request();
    let query = `
      SELECT Id, StatusName, StatusDescription, DisplayOrder, Color, Icon, State, ProjectId,
             CreatedBy, ModifiedBy, CreatedDate, ModifiedDate
      FROM dbo.RFIStatuses
    `;
    if (projectId) {
      query += ' WHERE ProjectId = @projectId';
      request.input('projectId', sql.Int, projectId);
    }
    query += ' ORDER BY DisplayOrder, StatusName';

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/rfi-statuses error:', err);
    res.status(500).json({ error: 'Failed to fetch RFI statuses' });
  }
});

// GET single RFI status
router.get('/:id', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM dbo.RFIStatuses WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'RFI status not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/rfi-statuses/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch RFI status' });
  }
});

// POST create RFI status
router.post('/', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { StatusName, StatusDescription, DisplayOrder, Color, Icon, ProjectId, State } = req.body;
    const username = getUsername(req);

    if (!StatusName?.trim()) {
      return res.status(400).json({ error: 'StatusName is required' });
    }
    if (!ProjectId) {
      return res.status(400).json({ error: 'ProjectId is required' });
    }

    const pool = await getPool();

    // Check for duplicate name within the same project
    const nameDupCheck = await pool.request()
      .input('StatusName', sql.NVarChar(100), StatusName)
      .input('ProjectId', sql.Int, ProjectId)
      .query('SELECT Id FROM dbo.RFIStatuses WHERE StatusName = @StatusName AND ProjectId = @ProjectId');

    if (nameDupCheck.recordset.length > 0) {
      return res.status(400).json({ error: `RFI Status "${StatusName}" already exists for this project` });
    }

    // Check for duplicate color within the same project
    if (Color) {
      const colorDupCheck = await pool.request()
        .input('Color', sql.NVarChar(20), Color)
        .input('ProjectId2', sql.Int, ProjectId)
        .query('SELECT Id, StatusName FROM dbo.RFIStatuses WHERE Color = @Color AND ProjectId = @ProjectId2');

      if (colorDupCheck.recordset.length > 0) {
        const existing = colorDupCheck.recordset[0].StatusName;
        return res.status(400).json({ error: `Color "${Color}" is already used by status "${existing}" in this project` });
      }
    }

    const result = await pool.request()
      .input('StatusName', sql.NVarChar(100), StatusName)
      .input('StatusDescription', sql.NVarChar(500), StatusDescription || null)
      .input('DisplayOrder', sql.Int, DisplayOrder || 0)
      .input('Color', sql.NVarChar(20), Color || null)
      .input('Icon', sql.NVarChar(50), Icon || null)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('ProjectId', sql.Int, ProjectId)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.RFIStatuses (StatusName, StatusDescription, DisplayOrder, Color, Icon, State, ProjectId, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@StatusName, @StatusDescription, @DisplayOrder, @Color, @Icon, @State, @ProjectId, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/rfi-statuses error:', err);
    res.status(500).json({ error: 'Failed to create RFI status' });
  }
});

// PUT update RFI status
router.put('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { StatusName, StatusDescription, DisplayOrder, Color, Icon, State } = req.body;
    const username = getUsername(req);

    if (!StatusName?.trim()) {
      return res.status(400).json({ error: 'StatusName is required' });
    }

    const pool = await getPool();

    // Get the current record to know its ProjectId
    const current = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT ProjectId FROM dbo.RFIStatuses WHERE Id = @id');

    if (current.recordset.length === 0) {
      return res.status(404).json({ error: 'RFI status not found' });
    }
    const projectId = current.recordset[0].ProjectId;

    // Check for duplicate name (excluding current) within the same project
    const nameDupCheck = await pool.request()
      .input('id2', sql.Int, req.params.id)
      .input('StatusName', sql.NVarChar(100), StatusName)
      .input('ProjectId', sql.Int, projectId)
      .query('SELECT Id FROM dbo.RFIStatuses WHERE StatusName = @StatusName AND ProjectId = @ProjectId AND Id != @id2');

    if (nameDupCheck.recordset.length > 0) {
      return res.status(400).json({ error: `RFI Status "${StatusName}" already exists for this project` });
    }

    // Check for duplicate color (excluding current) within the same project
    if (Color) {
      const colorDupCheck = await pool.request()
        .input('id3', sql.Int, req.params.id)
        .input('Color', sql.NVarChar(20), Color)
        .input('ProjectId2', sql.Int, projectId)
        .query('SELECT Id, StatusName FROM dbo.RFIStatuses WHERE Color = @Color AND ProjectId = @ProjectId2 AND Id != @id3');

      if (colorDupCheck.recordset.length > 0) {
        const existing = colorDupCheck.recordset[0].StatusName;
        return res.status(400).json({ error: `Color "${Color}" is already used by status "${existing}" in this project` });
      }
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('StatusName', sql.NVarChar(100), StatusName)
      .input('StatusDescription', sql.NVarChar(500), StatusDescription || null)
      .input('DisplayOrder', sql.Int, DisplayOrder || 0)
      .input('Color', sql.NVarChar(20), Color || null)
      .input('Icon', sql.NVarChar(50), Icon || null)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.RFIStatuses
        SET StatusName = @StatusName, StatusDescription = @StatusDescription,
            DisplayOrder = @DisplayOrder, Color = @Color, Icon = @Icon,
            State = @State, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'RFI status not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/rfi-statuses/:id error:', err);
    res.status(500).json({ error: 'Failed to update RFI status' });
  }
});

// POST copy all RFI statuses from a source project to a target project
router.post('/copy-from-project', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { sourceProjectId, targetProjectId } = req.body;
    const username = getUsername(req);

    if (!sourceProjectId || !targetProjectId) {
      return res.status(400).json({ error: 'sourceProjectId and targetProjectId are required' });
    }
    if (sourceProjectId === targetProjectId) {
      return res.status(400).json({ error: 'Source and target projects must be different' });
    }

    const pool = await getPool();

    // Fetch all statuses from the source project
    const sourceResult = await pool.request()
      .input('sourceProjectId', sql.Int, sourceProjectId)
      .query('SELECT StatusName, StatusDescription, DisplayOrder, Color, Icon, State FROM dbo.RFIStatuses WHERE ProjectId = @sourceProjectId ORDER BY DisplayOrder');

    if (sourceResult.recordset.length === 0) {
      return res.status(400).json({ error: 'Source project has no RFI statuses to copy' });
    }

    // Check if target project already has statuses
    const targetCount = await pool.request()
      .input('targetProjectId', sql.Int, targetProjectId)
      .query('SELECT COUNT(*) as cnt FROM dbo.RFIStatuses WHERE ProjectId = @targetProjectId');

    if (targetCount.recordset[0].cnt > 0) {
      return res.status(400).json({ error: 'Target project already has RFI statuses. Delete them first before copying.' });
    }

    // Insert each source status into the target project
    let copied = 0;
    for (const s of sourceResult.recordset) {
      await pool.request()
        .input('StatusName', sql.NVarChar(100), s.StatusName)
        .input('StatusDescription', sql.NVarChar(500), s.StatusDescription || null)
        .input('DisplayOrder', sql.Int, s.DisplayOrder || 0)
        .input('Color', sql.NVarChar(20), s.Color || null)
        .input('Icon', sql.NVarChar(50), s.Icon || null)
        .input('State', sql.NVarChar(50), s.State || 'Active')
        .input('ProjectId', sql.Int, targetProjectId)
        .input('CreatedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.RFIStatuses (StatusName, StatusDescription, DisplayOrder, Color, Icon, State, ProjectId, CreatedBy, ModifiedBy)
          VALUES (@StatusName, @StatusDescription, @DisplayOrder, @Color, @Icon, @State, @ProjectId, @CreatedBy, @CreatedBy)
        `);
      copied++;
    }

    res.json({ success: true, copiedCount: copied });
  } catch (err) {
    console.error('POST /api/rfi-statuses/copy-from-project error:', err);
    res.status(500).json({ error: 'Failed to copy RFI statuses' });
  }
});

// DELETE RFI status
router.delete('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();

    // Check if any RFIs are using this status
    const statusResult = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT StatusName, ProjectId FROM dbo.RFIStatuses WHERE Id = @id');

    if (statusResult.recordset.length === 0) {
      return res.status(404).json({ error: 'RFI status not found' });
    }

    const { StatusName, ProjectId } = statusResult.recordset[0];
    const usageCheck = await pool.request()
      .input('statusName', sql.NVarChar(100), StatusName)
      .input('projectId', sql.Int, ProjectId)
      .query('SELECT COUNT(*) as cnt FROM dbo.RFIs WHERE Status = @statusName AND ProjectId = @projectId');

    if (usageCheck.recordset[0].cnt > 0) {
      return res.status(409).json({ error: `Cannot delete status "${StatusName}" — it is used by ${usageCheck.recordset[0].cnt} RFI(s) in this project. Set its State to 'Inactive' instead.` });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.RFIStatuses WHERE Id = @id');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'RFI status not found' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/rfi-statuses/:id error:', err);
    res.status(500).json({ error: 'Failed to delete RFI status' });
  }
});

module.exports = router;
