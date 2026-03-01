const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission, addProjectScope } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// Replanned (current) dates must be weekdays (Sat -> Fri, Sun -> Mon)
function toWeekdayDate(val) {
  if (val == null) return null;
  const d = val instanceof Date ? val : new Date(val);
  if (isNaN(d.getTime())) return null;
  const day = d.getDay();
  if (day === 0) { const m = new Date(d); m.setDate(m.getDate() + 1); return m; }
  if (day === 6) { const m = new Date(d); m.setDate(m.getDate() - 1); return m; }
  return d;
}

// Auto-create table on first use
async function ensureTable(pool) {
  const check = await pool.request().query(`
    SELECT OBJECT_ID('dbo.ProjectTasks') AS tid
  `);
  if (!check.recordset[0].tid) {
    await pool.request().query(`
      CREATE TABLE dbo.ProjectTasks (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        ProjectId INT NOT NULL,
        WBSId INT NULL,
        TaskTypeId INT NULL,
        ProductTypeId INT NULL,
        Description NVARCHAR(MAX) NULL,
        BaselineStartDate DATE NULL,
        BaselineFinishDate DATE NULL,
        CurrentStartDate DATE NULL,
        CurrentFinishDate DATE NULL,
        BaselineHours DECIMAL(10,2) NULL DEFAULT 0,
        ReplannedHours DECIMAL(10,2) NULL,
        CurrentHours DECIMAL(10,2) NULL DEFAULT 0,
        KPIRelevance NVARCHAR(10) NOT NULL DEFAULT 'Yes',
        ScheduleRelevance NVARCHAR(10) NOT NULL DEFAULT 'Yes',
        IsActive BIT NOT NULL DEFAULT 1,
        CreatedBy NVARCHAR(100) NULL,
        ModifiedBy NVARCHAR(100) NULL,
        CreatedDate DATETIME NOT NULL DEFAULT GETDATE(),
        ModifiedDate DATETIME NOT NULL DEFAULT GETDATE()
      )
    `);
  } else {
    // Migration: add ProductTypeId column if missing
    const colCheck = await pool.request().query(`
      SELECT 1 AS found FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.ProjectTasks') AND name = 'ProductTypeId'
    `);
    if (colCheck.recordset.length === 0) {
      await pool.request().query(`
        ALTER TABLE dbo.ProjectTasks ADD ProductTypeId INT NULL
      `);
    }
    // Migration: rename PlannedHours to BaselineHours if needed
    const phCheck = await pool.request().query(`
      SELECT 1 AS found FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.ProjectTasks') AND name = 'PlannedHours'
    `);
    if (phCheck.recordset.length > 0) {
      await pool.request().query(`EXEC sp_rename 'dbo.ProjectTasks.PlannedHours', 'BaselineHours', 'COLUMN'`);
    }
    // Migration: add ReplannedHours column if missing
    const rpCheck = await pool.request().query(`
      SELECT 1 AS found FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.ProjectTasks') AND name = 'ReplannedHours'
    `);
    if (rpCheck.recordset.length === 0) {
      await pool.request().query(`
        ALTER TABLE dbo.ProjectTasks ADD ReplannedHours DECIMAL(10,2) NULL
      `);
    }
    // Migration: add FunctionId column if missing (tasks assigned to functions, later to users)
    const fnCheck = await pool.request().query(`
      SELECT 1 AS found FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.ProjectTasks') AND name = 'FunctionId'
    `);
    if (fnCheck.recordset.length === 0) {
      await pool.request().query(`
        ALTER TABLE dbo.ProjectTasks ADD FunctionId INT NULL
      `);
    }
    // Migration: add ScheduleRelevance column if missing
    const schedCheck = await pool.request().query(`
      SELECT 1 AS found FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.ProjectTasks') AND name = 'ScheduleRelevance'
    `);
    if (schedCheck.recordset.length === 0) {
      await pool.request().query(`
        ALTER TABLE dbo.ProjectTasks ADD ScheduleRelevance NVARCHAR(10) NOT NULL DEFAULT 'Yes'
      `);
    }
  }
}

// Ensure TaskTypes has DocumentLinkable column (may not have been migrated yet if task-types API hasn't been called)
async function ensureTaskTypesDocLinkable(pool) {
  try {
    const check = await pool.request().query(`
      SELECT OBJECT_ID('dbo.TaskTypes') AS tid
    `);
    if (check.recordset[0].tid) {
      const colCheck = await pool.request().query(`
        SELECT 1 AS found FROM sys.columns
        WHERE object_id = OBJECT_ID('dbo.TaskTypes') AND name = 'DocumentLinkable'
      `);
      if (colCheck.recordset.length === 0) {
        await pool.request().query(`ALTER TABLE dbo.TaskTypes ADD DocumentLinkable BIT NOT NULL DEFAULT 0`);
        await pool.request().query(`UPDATE dbo.TaskTypes SET DocumentLinkable = 1 WHERE Name IN ('Design', 'Calculation', 'As-built')`);
      }
    }
  } catch (err) {
    console.error('ensureTaskTypesDocLinkable error:', err);
  }
}

let initialized = false;
async function init(pool) {
  if (!initialized) {
    await ensureTable(pool);
    await ensureTaskTypesDocLinkable(pool);
    initialized = true;
  }
}

// GET all tasks (with optional projectId filter)
router.get('/', requirePermission('tasks', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await init(pool);
    const { projectId, documentLinkable } = req.query;

    let query = `
      SELECT t.Id, t.ProjectId, t.WBSId, t.TaskTypeId, t.ProductTypeId, t.FunctionId, t.Description,
             t.BaselineStartDate, t.BaselineFinishDate,
             t.CurrentStartDate, t.CurrentFinishDate,
             t.BaselineHours, t.ReplannedHours, t.CurrentHours, t.KPIRelevance, t.ScheduleRelevance, t.IsActive,
             t.CreatedBy, t.ModifiedBy, t.CreatedDate, t.ModifiedDate,
             w.WBSNumber, tt.Name AS TaskType, pt.Name AS ProductType, fn.FunctionName,
             (SELECT COUNT(*) FROM dbo.Documents d WHERE d.TaskId = t.Id) AS LinkedDocCount,
             CASE WHEN EXISTS (
               SELECT 1
               FROM dbo.Documents d2
               JOIN dbo.SubmittalDocuments sd ON sd.DocumentId = d2.Id
                 AND (sd.IsRemoved IS NULL OR sd.IsRemoved = 0)
               JOIN dbo.SubmittalItems si ON sd.SubmittalItemId = si.Id
               WHERE d2.TaskId = t.Id
                 AND (
                   (t.BaselineFinishDate IS NOT NULL
                    AND ISNULL(si.ActualRequiredDate, si.BaselineRequiredDate) IS NOT NULL
                    AND ISNULL(si.ActualRequiredDate, si.BaselineRequiredDate) < t.BaselineFinishDate)
                   OR
                   (t.CurrentFinishDate IS NOT NULL
                    AND ISNULL(si.ActualRequiredDate, si.BaselineRequiredDate) IS NOT NULL
                    AND ISNULL(si.ActualRequiredDate, si.BaselineRequiredDate) < t.CurrentFinishDate)
                 )
             ) THEN 1 ELSE 0 END AS HasSubmittalDateConflict,
             (SELECT MIN(ISNULL(si3.ActualRequiredDate, si3.BaselineRequiredDate))
              FROM dbo.Documents d3
              JOIN dbo.SubmittalDocuments sd3 ON sd3.DocumentId = d3.Id
                AND (sd3.IsRemoved IS NULL OR sd3.IsRemoved = 0)
              JOIN dbo.SubmittalItems si3 ON sd3.SubmittalItemId = si3.Id
              WHERE d3.TaskId = t.Id
                AND (
                  (t.BaselineFinishDate IS NOT NULL
                   AND ISNULL(si3.ActualRequiredDate, si3.BaselineRequiredDate) IS NOT NULL
                   AND ISNULL(si3.ActualRequiredDate, si3.BaselineRequiredDate) < t.BaselineFinishDate)
                  OR
                  (t.CurrentFinishDate IS NOT NULL
                   AND ISNULL(si3.ActualRequiredDate, si3.BaselineRequiredDate) IS NOT NULL
                   AND ISNULL(si3.ActualRequiredDate, si3.BaselineRequiredDate) < t.CurrentFinishDate)
                )
             ) AS EarliestConflictDate
      FROM dbo.ProjectTasks t
      LEFT JOIN dbo.WBSItems w ON t.WBSId = w.WBSId
      LEFT JOIN dbo.TaskTypes tt ON t.TaskTypeId = tt.Id
      LEFT JOIN dbo.ProductTypes pt ON t.ProductTypeId = pt.Id
      LEFT JOIN dbo.Functions fn ON t.FunctionId = fn.Id
    `;

    const request = pool.request();
    const conditions = [];
    if (projectId) {
      conditions.push('t.ProjectId = @projectId');
      request.input('projectId', sql.Int, projectId);
    } else {
      addProjectScope(req, request, conditions, 't.ProjectId');
    }
    if (documentLinkable === '1') {
      conditions.push('tt.DocumentLinkable = 1');
      conditions.push("tt.KPIRelevance = 'Yes'");
    }
    if (req.query.scheduleRelevant === '1') {
      conditions.push("t.ScheduleRelevance = 'Yes'");
    }
    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }
    query += ' ORDER BY w.WBSNumber, tt.Name, t.Id';

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/tasks error:', err);
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

// GET single task by ID
router.get('/:id', requirePermission('tasks', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await init(pool);
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT t.*, w.WBSNumber, tt.Name AS TaskType, pt.Name AS ProductType, fn.FunctionName
        FROM dbo.ProjectTasks t
        LEFT JOIN dbo.WBSItems w ON t.WBSId = w.WBSId
        LEFT JOIN dbo.TaskTypes tt ON t.TaskTypeId = tt.Id
        LEFT JOIN dbo.ProductTypes pt ON t.ProductTypeId = pt.Id
        LEFT JOIN dbo.Functions fn ON t.FunctionId = fn.Id
        WHERE t.Id = @id
      `);
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/tasks/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch task' });
  }
});

// POST create new task
router.post('/', requirePermission('tasks', 'create'), async (req, res) => {
  try {
    const {
      ProjectId, WBSId, TaskTypeId, ProductTypeId, FunctionId, Description,
      BaselineStartDate, BaselineFinishDate, CurrentStartDate, CurrentFinishDate,
      BaselineHours, ReplannedHours, CurrentHours, KPIRelevance, ScheduleRelevance
    } = req.body;
    const username = getUsername(req);

    if (!ProjectId) return res.status(400).json({ error: 'ProjectId is required' });

    const pool = await getPool();
    await init(pool);

    const normCurrentStart = toWeekdayDate(CurrentStartDate);
    const normCurrentFinish = toWeekdayDate(CurrentFinishDate);

    const result = await pool.request()
      .input('ProjectId', sql.Int, ProjectId)
      .input('WBSId', sql.Int, WBSId || null)
      .input('TaskTypeId', sql.Int, TaskTypeId || null)
      .input('ProductTypeId', sql.Int, ProductTypeId || null)
      .input('FunctionId', sql.Int, FunctionId || null)
      .input('Description', sql.NVarChar(sql.MAX), Description || '')
      .input('BaselineStartDate', sql.Date, BaselineStartDate || null)
      .input('BaselineFinishDate', sql.Date, BaselineFinishDate || null)
      .input('CurrentStartDate', sql.Date, normCurrentStart != null ? normCurrentStart : (CurrentStartDate || null))
      .input('CurrentFinishDate', sql.Date, normCurrentFinish != null ? normCurrentFinish : (CurrentFinishDate || null))
      .input('BaselineHours', sql.Decimal(10, 2), BaselineHours || 0)
      .input('ReplannedHours', sql.Decimal(10, 2), ReplannedHours != null ? ReplannedHours : null)
      .input('CurrentHours', sql.Decimal(10, 2), CurrentHours || 0)
      .input('KPIRelevance', sql.NVarChar(10), KPIRelevance || 'Yes')
      .input('ScheduleRelevance', sql.NVarChar(10), ScheduleRelevance || 'Yes')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.ProjectTasks
        (ProjectId, WBSId, TaskTypeId, ProductTypeId, FunctionId, Description,
         BaselineStartDate, BaselineFinishDate, CurrentStartDate, CurrentFinishDate,
         BaselineHours, ReplannedHours, CurrentHours, KPIRelevance, ScheduleRelevance, IsActive, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES
        (@ProjectId, @WBSId, @TaskTypeId, @ProductTypeId, @FunctionId, @Description,
         @BaselineStartDate, @BaselineFinishDate, @CurrentStartDate, @CurrentFinishDate,
         @BaselineHours, @ReplannedHours, @CurrentHours, @KPIRelevance, @ScheduleRelevance, 1, @CreatedBy, @CreatedBy)
      `);

    // Return with joined fields
    const created = result.recordset[0];
    const full = await pool.request()
      .input('id', sql.Int, created.Id)
      .query(`
        SELECT t.*, w.WBSNumber, tt.Name AS TaskType, pt.Name AS ProductType, fn.FunctionName
        FROM dbo.ProjectTasks t
        LEFT JOIN dbo.WBSItems w ON t.WBSId = w.WBSId
        LEFT JOIN dbo.TaskTypes tt ON t.TaskTypeId = tt.Id
        LEFT JOIN dbo.ProductTypes pt ON t.ProductTypeId = pt.Id
        LEFT JOIN dbo.Functions fn ON t.FunctionId = fn.Id
        WHERE t.Id = @id
      `);
    res.status(201).json(full.recordset[0]);
  } catch (err) {
    console.error('POST /api/tasks error:', err);
    res.status(500).json({ error: 'Failed to create task' });
  }
});

// PUT update task
router.put('/:id', requirePermission('tasks', 'edit'), async (req, res) => {
  try {
    const {
      WBSId, TaskTypeId, ProductTypeId, FunctionId, Description,
      BaselineStartDate, BaselineFinishDate, CurrentStartDate, CurrentFinishDate,
      BaselineHours, ReplannedHours, CurrentHours, KPIRelevance, ScheduleRelevance
    } = req.body;
    const username = getUsername(req);

    const pool = await getPool();
    await init(pool);

    const normCurrentStart = toWeekdayDate(CurrentStartDate);
    const normCurrentFinish = toWeekdayDate(CurrentFinishDate);

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('WBSId', sql.Int, WBSId || null)
      .input('TaskTypeId', sql.Int, TaskTypeId || null)
      .input('ProductTypeId', sql.Int, ProductTypeId || null)
      .input('FunctionId', sql.Int, FunctionId || null)
      .input('Description', sql.NVarChar(sql.MAX), Description || '')
      .input('BaselineStartDate', sql.Date, BaselineStartDate || null)
      .input('BaselineFinishDate', sql.Date, BaselineFinishDate || null)
      .input('CurrentStartDate', sql.Date, normCurrentStart != null ? normCurrentStart : (CurrentStartDate || null))
      .input('CurrentFinishDate', sql.Date, normCurrentFinish != null ? normCurrentFinish : (CurrentFinishDate || null))
      .input('BaselineHours', sql.Decimal(10, 2), BaselineHours || 0)
      .input('ReplannedHours', sql.Decimal(10, 2), ReplannedHours != null ? ReplannedHours : null)
      .input('CurrentHours', sql.Decimal(10, 2), CurrentHours || 0)
      .input('KPIRelevance', sql.NVarChar(10), KPIRelevance || 'Yes')
      .input('ScheduleRelevance', sql.NVarChar(10), ScheduleRelevance || 'Yes')
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.ProjectTasks
        SET WBSId = @WBSId, TaskTypeId = @TaskTypeId, ProductTypeId = @ProductTypeId, FunctionId = @FunctionId,
            Description = @Description,
            BaselineStartDate = @BaselineStartDate, BaselineFinishDate = @BaselineFinishDate,
            CurrentStartDate = @CurrentStartDate, CurrentFinishDate = @CurrentFinishDate,
            BaselineHours = @BaselineHours, ReplannedHours = @ReplannedHours, CurrentHours = @CurrentHours,
            KPIRelevance = @KPIRelevance, ScheduleRelevance = @ScheduleRelevance,
            ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        WHERE Id = @id
      `);

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // Auto-spread hours if budget changed
    try {
      await smartSpreadHoursForTask(pool, parseInt(req.params.id));
    } catch (spreadErr) {
      console.error('Auto-spread after task update failed:', spreadErr);
    }

    // Return with joined fields
    const full = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT t.*, w.WBSNumber, tt.Name AS TaskType, pt.Name AS ProductType, fn.FunctionName
        FROM dbo.ProjectTasks t
        LEFT JOIN dbo.WBSItems w ON t.WBSId = w.WBSId
        LEFT JOIN dbo.TaskTypes tt ON t.TaskTypeId = tt.Id
        LEFT JOIN dbo.ProductTypes pt ON t.ProductTypeId = pt.Id
        LEFT JOIN dbo.Functions fn ON t.FunctionId = fn.Id
        WHERE t.Id = @id
      `);
    res.json(full.recordset[0]);
  } catch (err) {
    console.error('PUT /api/tasks/:id error:', err);
    res.status(500).json({ error: 'Failed to update task' });
  }
});

// Helper: smart spread hours from task's active budget to non-overridden documents
async function smartSpreadHoursForTask(pool, taskId) {
  if (!taskId) return;
  const taskResult = await pool.request()
    .input('taskId', sql.Int, taskId)
    .query('SELECT ISNULL(ReplannedHours, BaselineHours) AS ActiveBudget FROM dbo.ProjectTasks WHERE Id = @taskId');
  if (taskResult.recordset.length === 0) return;
  const activeBudget = parseFloat(taskResult.recordset[0].ActiveBudget) || 0;

  const overriddenResult = await pool.request()
    .input('taskId', sql.Int, taskId)
    .query('SELECT ISNULL(SUM(PlannedHours), 0) AS LockedHours FROM dbo.Documents WHERE TaskId = @taskId AND HoursOverridden = 1');
  const lockedHours = parseFloat(overriddenResult.recordset[0].LockedHours) || 0;

  const countResult = await pool.request()
    .input('taskId', sql.Int, taskId)
    .query('SELECT COUNT(*) AS SpreadCount FROM dbo.Documents WHERE TaskId = @taskId AND HoursOverridden = 0');
  const spreadCount = countResult.recordset[0].SpreadCount;
  if (spreadCount === 0) return;

  const remainingHours = activeBudget - lockedHours;
  const hoursPerDoc = remainingHours / spreadCount;
  await pool.request()
    .input('taskId', sql.Int, taskId)
    .input('hours', sql.Float, hoursPerDoc)
    .query('UPDATE dbo.Documents SET PlannedHours = @hours WHERE TaskId = @taskId AND HoursOverridden = 0');
}

// POST /api/tasks/:id/spread-hours - Smart spread (preserve overrides)
router.post('/:id/spread-hours', requirePermission('tasks', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await init(pool);
    const taskId = parseInt(req.params.id);

    await smartSpreadHoursForTask(pool, taskId);

    res.json({ message: 'Hours spread successfully', taskId });
  } catch (err) {
    console.error('POST /api/tasks/:id/spread-hours error:', err);
    res.status(500).json({ error: 'Failed to spread hours' });
  }
});

// POST /api/tasks/:id/respread-hours - Full re-spread (reset all overrides)
router.post('/:id/respread-hours', requirePermission('tasks', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await init(pool);
    const taskId = parseInt(req.params.id);

    // Reset all overrides
    await pool.request()
      .input('taskId', sql.Int, taskId)
      .query('UPDATE dbo.Documents SET HoursOverridden = 0 WHERE TaskId = @taskId');

    // Get task's active budget
    const taskResult = await pool.request()
      .input('taskId', sql.Int, taskId)
      .query('SELECT ISNULL(ReplannedHours, BaselineHours) AS ActiveBudget FROM dbo.ProjectTasks WHERE Id = @taskId');
    if (taskResult.recordset.length === 0) return res.status(404).json({ error: 'Task not found' });
    const activeBudget = parseFloat(taskResult.recordset[0].ActiveBudget) || 0;

    // Count all docs
    const countResult = await pool.request()
      .input('taskId', sql.Int, taskId)
      .query('SELECT COUNT(*) AS TotalCount FROM dbo.Documents WHERE TaskId = @taskId');
    const totalCount = countResult.recordset[0].TotalCount;

    if (totalCount > 0) {
      const hoursPerDoc = activeBudget / totalCount;
      await pool.request()
        .input('taskId', sql.Int, taskId)
        .input('hours', sql.Float, hoursPerDoc)
        .query('UPDATE dbo.Documents SET PlannedHours = @hours WHERE TaskId = @taskId');
    }

    res.json({ message: 'Hours re-spread successfully (all overrides reset)', taskId });
  } catch (err) {
    console.error('POST /api/tasks/:id/respread-hours error:', err);
    res.status(500).json({ error: 'Failed to re-spread hours' });
  }
});

// DELETE task
router.delete('/:id', requirePermission('tasks', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    await init(pool);

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.ProjectTasks WHERE Id = @id');
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }
    res.json({ message: 'Task deleted successfully', deletedBy: username });
  } catch (err) {
    console.error('DELETE /api/tasks/:id error:', err);
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

module.exports = router;
