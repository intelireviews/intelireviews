const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

const DEFAULT_FUNCTIONS = [
  'Design Engineering',
  'Field Engineering',
  'Field Quality',
  'Office Quality',
  'Health and Safety',
  'System Engineering',
  'Project Management',
  'Scheduling'
];

let migrated = false;
async function ensureTable(pool) {
  if (migrated) return;
  try {
    const tableCheck = await pool.request().query(`
      SELECT OBJECT_ID('dbo.Functions') AS tid
    `);
    if (tableCheck.recordset[0].tid == null) {
      await pool.request().query(`
        CREATE TABLE dbo.Functions (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          FunctionName NVARCHAR(200) NOT NULL,
          [Description] NVARCHAR(500) NULL,
          Status NVARCHAR(50) NOT NULL DEFAULT 'Active',
          ProjectId INT NOT NULL,
          CreatedBy NVARCHAR(100) NULL DEFAULT 'system',
          ModifiedBy NVARCHAR(100) NULL DEFAULT 'system',
          CreatedDate DATETIME2(7) NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2(7) NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_Functions_Projects FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id),
          CONSTRAINT UQ_Functions_ProjectId_Name UNIQUE (ProjectId, FunctionName)
        )
      `);
      console.log('Functions: created table');
    }

    // Seed defaults for project 1 if empty
    const seedCheck = await pool.request()
      .input('ProjectId', sql.Int, 1)
      .query('SELECT COUNT(*) AS cnt FROM dbo.Functions WHERE ProjectId = @ProjectId');
    if (seedCheck.recordset[0].cnt === 0) {
      for (const name of DEFAULT_FUNCTIONS) {
        await pool.request()
          .input('FunctionName', sql.NVarChar(200), name)
          .input('ProjectId', sql.Int, 1)
          .query(`
            INSERT INTO dbo.Functions (FunctionName, ProjectId, Status, CreatedBy, ModifiedBy)
            VALUES (@FunctionName, @ProjectId, 'Active', 'system', 'system')
          `);
      }
      console.log('Functions: seeded defaults for project 1');
    }
  } catch (err) {
    console.error('Functions ensureTable error:', err);
  }
  migrated = true;
}

// GET all functions (optionally filtered by projectId)
router.get('/', requirePermission('project_config', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTable(pool);
    let query = 'SELECT Id, ProjectId, FunctionName, [Description], Status, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.Functions';
    const request = pool.request();
    if (req.query.projectId) {
      query += ' WHERE ProjectId = @ProjectId';
      request.input('ProjectId', sql.Int, req.query.projectId);
    }
    query += ' ORDER BY FunctionName';
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/functions error:', err);
    res.status(500).json({ error: 'Failed to fetch functions' });
  }
});

// GET single function by ID
router.get('/:id', requirePermission('project_config', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id, ProjectId, FunctionName, [Description], Status, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.Functions WHERE Id = @id');
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Function not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/functions/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch function' });
  }
});

// POST create new function
router.post('/', requirePermission('project_config', 'edit'), async (req, res) => {
  try {
    const { FunctionName, Description, Status, ProjectId } = req.body;
    const username = getUsername(req);

    if (!FunctionName) {
      return res.status(400).json({ error: 'FunctionName is required' });
    }

    const pool = await getPool();
    await ensureTable(pool);

    const dupReq = pool.request().input('FunctionName', sql.NVarChar(200), FunctionName);
    let dupQuery = 'SELECT Id FROM dbo.Functions WHERE FunctionName = @FunctionName';
    if (ProjectId) {
      dupQuery += ' AND ProjectId = @ProjectId';
      dupReq.input('ProjectId', sql.Int, ProjectId);
    }
    const dupCheck = await dupReq.query(dupQuery);
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Function '${FunctionName}' already exists in this project` });
    }

    const result = await pool.request()
      .input('FunctionName', sql.NVarChar(200), FunctionName)
      .input('Description', sql.NVarChar(500), Description || '')
      .input('ProjectId', sql.Int, ProjectId || null)
      .input('Status', sql.NVarChar(50), Status || 'Active')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.Functions (FunctionName, [Description], ProjectId, Status, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.Id, INSERTED.FunctionName, INSERTED.[Description], INSERTED.ProjectId, INSERTED.Status, INSERTED.CreatedBy, INSERTED.ModifiedBy, INSERTED.CreatedDate, INSERTED.ModifiedDate
        VALUES (@FunctionName, @Description, @ProjectId, @Status, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/functions error:', err);
    res.status(500).json({ error: 'Failed to create function' });
  }
});

// PUT update function
router.put('/:id', requirePermission('project_config', 'edit'), async (req, res) => {
  try {
    const { FunctionName, Description, Status, ProjectId } = req.body;
    const username = getUsername(req);

    if (!FunctionName) {
      return res.status(400).json({ error: 'FunctionName is required' });
    }

    const pool = await getPool();
    await ensureTable(pool);

    const dupReq = pool.request()
      .input('FunctionName', sql.NVarChar(200), FunctionName)
      .input('id', sql.Int, req.params.id);
    let dupQuery = 'SELECT Id FROM dbo.Functions WHERE FunctionName = @FunctionName AND Id != @id';
    if (ProjectId) {
      dupQuery += ' AND ProjectId = @DupProjectId';
      dupReq.input('DupProjectId', sql.Int, ProjectId);
    }
    const dupCheck = await dupReq.query(dupQuery);
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Function '${FunctionName}' already exists in this project` });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('FunctionName', sql.NVarChar(200), FunctionName)
      .input('Description', sql.NVarChar(500), Description || '')
      .input('ProjectId', sql.Int, ProjectId || null)
      .input('Status', sql.NVarChar(50), Status || 'Active')
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.Functions
        SET FunctionName = @FunctionName,
            [Description] = @Description,
            ProjectId = @ProjectId,
            Status = @Status,
            ModifiedBy = @ModifiedBy,
            ModifiedDate = GETDATE()
        OUTPUT INSERTED.Id, INSERTED.FunctionName, INSERTED.[Description], INSERTED.ProjectId, INSERTED.Status, INSERTED.CreatedBy, INSERTED.ModifiedBy, INSERTED.CreatedDate, INSERTED.ModifiedDate
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Function not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/functions/:id error:', err);
    res.status(500).json({ error: 'Failed to update function' });
  }
});

// POST copy functions from another project
router.post('/copy-from-project', requirePermission('project_config', 'edit'), async (req, res) => {
  try {
    const { sourceProjectId, targetProjectId } = req.body;
    const username = getUsername(req);
    const pool = await getPool();
    await ensureTable(pool);

    if (!sourceProjectId || !targetProjectId) {
      return res.status(400).json({ error: 'sourceProjectId and targetProjectId are required' });
    }
    if (parseInt(sourceProjectId) === parseInt(targetProjectId)) {
      return res.status(400).json({ error: 'Source and target projects must be different' });
    }

    const sourceFunctions = await pool.request()
      .input('sourceId', sql.Int, sourceProjectId)
      .query('SELECT FunctionName, [Description], Status FROM dbo.Functions WHERE ProjectId = @sourceId');
    if (sourceFunctions.recordset.length === 0) {
      return res.status(400).json({ error: 'Source project has no functions to copy' });
    }

    const targetCheck = await pool.request()
      .input('targetId', sql.Int, targetProjectId)
      .query('SELECT COUNT(*) AS cnt FROM dbo.Functions WHERE ProjectId = @targetId');
    if (targetCheck.recordset[0].cnt > 0) {
      return res.status(409).json({ error: 'Target project already has functions. Remove them first or add individually.' });
    }

    let copiedCount = 0;
    for (const f of sourceFunctions.recordset) {
      await pool.request()
        .input('ProjectId', sql.Int, targetProjectId)
        .input('FunctionName', sql.NVarChar(200), f.FunctionName)
        .input('Description', sql.NVarChar(500), f.Description || '')
        .input('Status', sql.NVarChar(50), f.Status || 'Active')
        .input('CreatedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.Functions (FunctionName, [Description], ProjectId, Status, CreatedBy, ModifiedBy)
          VALUES (@FunctionName, @Description, @ProjectId, @Status, @CreatedBy, @CreatedBy)
        `);
      copiedCount++;
    }

    res.json({ success: true, copiedCount });
  } catch (err) {
    console.error('POST /api/functions/copy-from-project error:', err);
    res.status(500).json({ error: 'Failed to copy functions' });
  }
});

// DELETE function
router.delete('/:id', requirePermission('project_config', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();

    // Refuse deletion if referenced by any submittal or task
    const submittalCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT COUNT(*) AS cnt FROM dbo.SubmittalItems WHERE FunctionId = @id');
    const taskCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT COUNT(*) AS cnt FROM dbo.ProjectTasks WHERE FunctionId = @id');
    const submittalCount = submittalCheck.recordset[0].cnt;
    const taskCount = taskCheck.recordset[0].cnt;
    if (submittalCount > 0 || taskCount > 0) {
      const parts = [];
      if (submittalCount > 0) parts.push(`${submittalCount} submittal(s)`);
      if (taskCount > 0) parts.push(`${taskCount} task(s)`);
      return res.status(409).json({
        error: `Cannot delete function — it is assigned to ${parts.join(' and ')}. Set its Status to 'Inactive' instead.`
      });
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`UPDATE dbo.Functions SET ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @id`);

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.Functions WHERE Id = @id');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Function not found' });
    }
    res.json({ message: 'Function deleted successfully', deletedBy: username });
  } catch (err) {
    console.error('DELETE /api/functions/:id error:', err);
    res.status(500).json({ error: 'Failed to delete function' });
  }
});

module.exports = router;
