const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');
const { ensureEvaPlaceholderCatalog } = require('../evaCatalogEnsure');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// Auto-create table and seed on first use
async function ensureTable(pool) {
  const check = await pool.request().query(`
    SELECT OBJECT_ID('dbo.TaskTypes') AS tid
  `);
  if (!check.recordset[0].tid) {
    await pool.request().query(`
      CREATE TABLE dbo.TaskTypes (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        ProjectId INT NULL,
        Name NVARCHAR(100) NOT NULL,
        KPIRelevance NVARCHAR(10) NOT NULL DEFAULT 'Yes',
        DocumentLinkable BIT NOT NULL DEFAULT 0,
        State NVARCHAR(50) NOT NULL DEFAULT 'Active',
        CreatedBy NVARCHAR(100) NULL,
        ModifiedBy NVARCHAR(100) NULL,
        CreatedDate DATETIME NOT NULL DEFAULT GETDATE(),
        ModifiedDate DATETIME NOT NULL DEFAULT GETDATE()
      )
    `);
    // Seed default task types (Support types get KPI 'No'; Design/Calculation/As-built are DocumentLinkable)
    const seeds = [
      { name: 'Shop Support', kpi: 'No', linkable: 0 },
      { name: 'Site Support', kpi: 'No', linkable: 0 },
      { name: 'Site Visits', kpi: 'Yes', linkable: 0 },
      { name: 'Shop Visits', kpi: 'Yes', linkable: 0 },
      { name: 'NCRs', kpi: 'Yes', linkable: 0 },
      { name: 'As-built', kpi: 'Yes', linkable: 1 },
      { name: 'O&M Manuals', kpi: 'Yes', linkable: 0 },
      { name: 'Calculation', kpi: 'Yes', linkable: 1 },
      { name: 'Design', kpi: 'Yes', linkable: 1 },
      { name: 'Disposition Reports', kpi: 'Yes', linkable: 0 },
    ];
    for (const seed of seeds) {
      await pool.request()
        .input('Name', sql.NVarChar(100), seed.name)
        .input('KPI', sql.NVarChar(10), seed.kpi)
        .input('Linkable', sql.Bit, seed.linkable)
        .query(`INSERT INTO dbo.TaskTypes (Name, KPIRelevance, DocumentLinkable, CreatedBy, ModifiedBy) VALUES (@Name, @KPI, @Linkable, 'system', 'system')`);
    }
  } else {
    // Migration: add KPIRelevance column if missing
    const colCheck = await pool.request().query(`
      SELECT 1 AS found FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.TaskTypes') AND name = 'KPIRelevance'
    `);
    if (colCheck.recordset.length === 0) {
      await pool.request().query(`
        ALTER TABLE dbo.TaskTypes ADD KPIRelevance NVARCHAR(10) NOT NULL DEFAULT 'Yes'
      `);
      await pool.request().query(`
        UPDATE dbo.TaskTypes SET KPIRelevance = 'No' WHERE Name LIKE '%Support%'
      `);
    }
    // Migration: add DocumentLinkable column if missing
    const linkableCheck = await pool.request().query(`
      SELECT 1 AS found FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.TaskTypes') AND name = 'DocumentLinkable'
    `);
    if (linkableCheck.recordset.length === 0) {
      await pool.request().query(`
        ALTER TABLE dbo.TaskTypes ADD DocumentLinkable BIT NOT NULL DEFAULT 0
      `);
      await pool.request().query(`
        UPDATE dbo.TaskTypes SET DocumentLinkable = 1 WHERE Name IN ('Design', 'Calculation', 'As-built')
      `);
    }
    // Migration: add ProjectId column if missing
    const projCheck = await pool.request().query(`
      SELECT 1 AS found FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.TaskTypes') AND name = 'ProjectId'
    `);
    if (projCheck.recordset.length === 0) {
      await pool.request().query(`ALTER TABLE dbo.TaskTypes ADD ProjectId INT NULL`);
      // Assign existing orphaned task types to project 1
      await pool.request().query(`UPDATE dbo.TaskTypes SET ProjectId = 1 WHERE ProjectId IS NULL`);
    }

    // Migration: fix unique constraint on Name to be project-scoped (ProjectId, Name)
    const uqCheck = await pool.request().query(`
      SELECT i.name AS idx_name, i.is_unique_constraint
      FROM sys.indexes i
      JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id
      JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
      WHERE i.object_id = OBJECT_ID('dbo.TaskTypes') AND i.is_unique = 1 AND c.name = 'Name'
        AND NOT EXISTS (
          SELECT 1 FROM sys.index_columns ic2
          JOIN sys.columns c2 ON ic2.object_id = c2.object_id AND ic2.column_id = c2.column_id
          WHERE ic2.object_id = i.object_id AND ic2.index_id = i.index_id AND c2.name = 'ProjectId'
        )
    `);
    if (uqCheck.recordset.length > 0) {
      const constraintName = uqCheck.recordset[0].idx_name;
      const isConstraint = uqCheck.recordset[0].is_unique_constraint;
      try {
        if (isConstraint) {
          await pool.request().query(`ALTER TABLE dbo.TaskTypes DROP CONSTRAINT [${constraintName}]`);
        } else {
          await pool.request().query(`DROP INDEX [${constraintName}] ON dbo.TaskTypes`);
        }
        await pool.request().query(`
          CREATE UNIQUE NONCLUSTERED INDEX UQ_TaskTypes_ProjectId_Name
          ON dbo.TaskTypes (ProjectId, Name)
        `);
      } catch (uqErr) {
        console.error('TaskTypes: unique constraint migration error:', uqErr.message);
      }
    }
  }
  await ensureEvaPlaceholderCatalog(pool);
}

// Initialize on first request
let initialized = false;
async function init(pool) {
  if (!initialized) {
    await ensureTable(pool);
    initialized = true;
  }
}

// GET all task types (optionally filtered by projectId)
router.get('/', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await init(pool);
    let query = 'SELECT Id, ProjectId, Name, KPIRelevance, DocumentLinkable, State, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.TaskTypes';
    const request = pool.request();
    if (req.query.projectId) {
      query += ' WHERE ProjectId = @ProjectId';
      request.input('ProjectId', sql.Int, req.query.projectId);
    }
    query += ' ORDER BY Name';
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/task-types error:', err);
    res.status(500).json({ error: 'Failed to fetch task types' });
  }
});

// GET single task type by ID
router.get('/:id', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await init(pool);
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id, ProjectId, Name, KPIRelevance, DocumentLinkable, State, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.TaskTypes WHERE Id = @id');
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Task type not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/task-types/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch task type' });
  }
});

// POST create new task type
router.post('/', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { Name, KPIRelevance, DocumentLinkable, State, ProjectId } = req.body;
    const username = getUsername(req);
    if (!Name) {
      return res.status(400).json({ error: 'Name is required' });
    }
    const pool = await getPool();
    await init(pool);

    // Duplicate check scoped to project
    const dupReq = pool.request().input('Name', sql.NVarChar(100), Name);
    let dupQuery = 'SELECT Id FROM dbo.TaskTypes WHERE Name = @Name';
    if (ProjectId) {
      dupQuery += ' AND ProjectId = @ProjectId';
      dupReq.input('ProjectId', sql.Int, ProjectId);
    }
    const dupCheck = await dupReq.query(dupQuery);
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Task type '${Name}' already exists` });
    }

    const linkableVal = DocumentLinkable === 'Yes' || DocumentLinkable === true || DocumentLinkable === 1 ? 1 : 0;
    const result = await pool.request()
      .input('Name', sql.NVarChar(100), Name)
      .input('KPIRelevance', sql.NVarChar(10), KPIRelevance || 'Yes')
      .input('DocumentLinkable', sql.Bit, linkableVal)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('ProjectId', sql.Int, ProjectId || null)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.TaskTypes (ProjectId, Name, KPIRelevance, DocumentLinkable, State, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@ProjectId, @Name, @KPIRelevance, @DocumentLinkable, @State, @CreatedBy, @CreatedBy)
      `);
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/task-types error:', err);
    res.status(500).json({ error: 'Failed to create task type' });
  }
});

// PUT update task type
router.put('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { Name, KPIRelevance, DocumentLinkable, State, ProjectId } = req.body;
    const username = getUsername(req);
    if (!Name) {
      return res.status(400).json({ error: 'Name is required' });
    }
    const pool = await getPool();
    await init(pool);

    // Duplicate check (excluding self) scoped to project
    const dupReq = pool.request()
      .input('Name', sql.NVarChar(100), Name)
      .input('id', sql.Int, req.params.id);
    let dupQuery = 'SELECT Id FROM dbo.TaskTypes WHERE Name = @Name AND Id != @id';
    if (ProjectId) {
      dupQuery += ' AND ProjectId = @DupProjectId';
      dupReq.input('DupProjectId', sql.Int, ProjectId);
    }
    const dupCheck = await dupReq.query(dupQuery);
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Task type '${Name}' already exists` });
    }

    const linkableVal = DocumentLinkable === 'Yes' || DocumentLinkable === true || DocumentLinkable === 1 ? 1 : 0;
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('Name', sql.NVarChar(100), Name)
      .input('KPIRelevance', sql.NVarChar(10), KPIRelevance || 'Yes')
      .input('DocumentLinkable', sql.Bit, linkableVal)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('ProjectId', sql.Int, ProjectId || null)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.TaskTypes
        SET Name = @Name, KPIRelevance = @KPIRelevance, DocumentLinkable = @DocumentLinkable,
            State = @State, ProjectId = @ProjectId, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Task type not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/task-types/:id error:', err);
    res.status(500).json({ error: 'Failed to update task type' });
  }
});

// POST copy task types from another project
router.post('/copy-from-project', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { sourceProjectId, targetProjectId } = req.body;
    const username = getUsername(req);
    const pool = await getPool();
    await init(pool);

    if (!sourceProjectId || !targetProjectId) {
      return res.status(400).json({ error: 'sourceProjectId and targetProjectId are required' });
    }
    if (parseInt(sourceProjectId) === parseInt(targetProjectId)) {
      return res.status(400).json({ error: 'Source and target projects must be different' });
    }

    // Check source has task types
    const sourceTypes = await pool.request()
      .input('sourceId', sql.Int, sourceProjectId)
      .query('SELECT Name, KPIRelevance, DocumentLinkable, State FROM dbo.TaskTypes WHERE ProjectId = @sourceId');
    if (sourceTypes.recordset.length === 0) {
      return res.status(400).json({ error: 'Source project has no task types to copy' });
    }

    // Check target is empty
    const targetCheck = await pool.request()
      .input('targetId', sql.Int, targetProjectId)
      .query('SELECT COUNT(*) AS cnt FROM dbo.TaskTypes WHERE ProjectId = @targetId');
    if (targetCheck.recordset[0].cnt > 0) {
      return res.status(409).json({ error: 'Target project already has task types. Remove them first or add individually.' });
    }

    // Copy each task type
    let copiedCount = 0;
    for (const tt of sourceTypes.recordset) {
      await pool.request()
        .input('ProjectId', sql.Int, targetProjectId)
        .input('Name', sql.NVarChar(100), tt.Name)
        .input('KPIRelevance', sql.NVarChar(10), tt.KPIRelevance || 'Yes')
        .input('DocumentLinkable', sql.Bit, tt.DocumentLinkable)
        .input('State', sql.NVarChar(50), tt.State || 'Active')
        .input('CreatedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.TaskTypes (ProjectId, Name, KPIRelevance, DocumentLinkable, State, CreatedBy, ModifiedBy)
          VALUES (@ProjectId, @Name, @KPIRelevance, @DocumentLinkable, @State, @CreatedBy, @CreatedBy)
        `);
      copiedCount++;
    }

    res.json({ success: true, copiedCount });
  } catch (err) {
    console.error('POST /api/task-types/copy-from-project error:', err);
    res.status(500).json({ error: 'Failed to copy task types' });
  }
});

// DELETE task type (blocked if assigned to any tasks)
router.delete('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    await init(pool);

    const usageCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT COUNT(*) AS cnt FROM dbo.Documents WHERE TaskTypeId = @id');
    const usageCount = usageCheck.recordset[0].cnt;
    if (usageCount > 0) {
      return res.status(409).json({
        error: `Cannot delete task type — it is assigned to ${usageCount} document(s). Set its State to 'Inactive' instead.`
      });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.TaskTypes WHERE Id = @id');
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Task type not found' });
    }
    res.json({ message: 'Task type deleted successfully', deletedBy: username });
  } catch (err) {
    console.error('DELETE /api/task-types/:id error:', err);
    res.status(500).json({ error: 'Failed to delete task type' });
  }
});

module.exports = router;
