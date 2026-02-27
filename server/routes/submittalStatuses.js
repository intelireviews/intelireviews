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
      WHERE object_id = OBJECT_ID('dbo.SubmittalReturnStatus') AND name = 'Icon'
    `);
    if (colCheck.recordset[0].cnt === 0) {
      await pool.request().query(`ALTER TABLE dbo.SubmittalReturnStatus ADD Icon NVARCHAR(50) NULL`);
      console.log('SubmittalReturnStatus: added Icon column');
    }
    const stateCheck = await pool.request().query(`
      SELECT COUNT(*) as cnt FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.SubmittalReturnStatus') AND name = 'State'
    `);
    if (stateCheck.recordset[0].cnt === 0) {
      await pool.request().query(`ALTER TABLE dbo.SubmittalReturnStatus ADD State NVARCHAR(50) NOT NULL DEFAULT('Active')`);
      console.log('SubmittalReturnStatus: added State column');
    }
  } catch (err) {
    console.error('SubmittalReturnStatus ensureMigrations error:', err);
  }
}
ensureMigrations();

// GET all submittal return statuses (optionally filtered by projectId)
router.get('/', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const projectId = req.query.projectId;
    
    let query = `
      SELECT ss.Id, ss.StatusName, ss.StatusDescription, ss.Color, ss.Icon, ss.ResubmittalRequired,
             ss.ProjectId, p.ProjectNumber, ss.State,
             ss.CreatedBy, ss.ModifiedBy, ss.CreatedDate, ss.ModifiedDate
      FROM dbo.SubmittalReturnStatus ss
      LEFT JOIN dbo.Projects p ON ss.ProjectId = p.Id
    `;
    
    const request = pool.request();
    if (projectId) {
      query += ' WHERE ss.ProjectId = @projectId';
      request.input('projectId', sql.Int, projectId);
    }
    query += ' ORDER BY ss.StatusName';
    
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/submittal-statuses error:', err);
    res.status(500).json({ error: 'Failed to fetch submittal return statuses' });
  }
});

// POST copy all return statuses from a source project to a target project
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

    // Fetch all return statuses from the source project
    const sourceResult = await pool.request()
      .input('sourceProjectId', sql.Int, sourceProjectId)
      .query('SELECT StatusName, StatusDescription, DisplayOrder, Color, Icon, ResubmittalRequired, State FROM dbo.SubmittalReturnStatus WHERE ProjectId = @sourceProjectId ORDER BY DisplayOrder');

    if (sourceResult.recordset.length === 0) {
      return res.status(400).json({ error: 'Source project has no return statuses to copy' });
    }

    // Check if target project already has return statuses
    const targetCount = await pool.request()
      .input('targetProjectId', sql.Int, targetProjectId)
      .query('SELECT COUNT(*) as cnt FROM dbo.SubmittalReturnStatus WHERE ProjectId = @targetProjectId');

    if (targetCount.recordset[0].cnt > 0) {
      return res.status(400).json({ error: 'Target project already has return statuses. Delete them first before copying.' });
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
        .input('ResubmittalRequired', sql.NVarChar(10), s.ResubmittalRequired || null)
        .input('State', sql.NVarChar(50), s.State || 'Active')
        .input('ProjectId', sql.Int, targetProjectId)
        .input('CreatedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.SubmittalReturnStatus (StatusName, StatusDescription, DisplayOrder, Color, Icon, ResubmittalRequired, State, ProjectId, CreatedBy, ModifiedBy)
          VALUES (@StatusName, @StatusDescription, @DisplayOrder, @Color, @Icon, @ResubmittalRequired, @State, @ProjectId, @CreatedBy, @CreatedBy)
        `);
      copied++;
    }

    res.json({ success: true, copiedCount: copied });
  } catch (err) {
    console.error('POST /api/submittal-statuses/copy-from-project error:', err);
    res.status(500).json({ error: 'Failed to copy return statuses' });
  }
});

// GET single submittal return status
router.get('/:id', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM dbo.SubmittalReturnStatus WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal status not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/submittal-statuses/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch submittal status' });
  }
});

// POST create submittal return status
router.post('/', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { StatusName, StatusDescription, Color, Icon, ResubmittalRequired, ProjectId, State } = req.body;
    const username = getUsername(req);

    // Validate ResubmittalRequired is provided
    if (ResubmittalRequired === undefined || ResubmittalRequired === null || ResubmittalRequired === '') {
      return res.status(400).json({ error: 'Resubmittal Required is a mandatory field.' });
    }

    const pool = await getPool();

    // Check for duplicate status name within the same project
    const duplicateCheck = await pool.request()
      .input('StatusName', sql.NVarChar(100), StatusName)
      .input('ProjectId', sql.Int, ProjectId || null)
      .query(`
        SELECT Id FROM dbo.SubmittalReturnStatus 
        WHERE StatusName = @StatusName 
          AND (ProjectId = @ProjectId OR (ProjectId IS NULL AND @ProjectId IS NULL))
      `);

    if (duplicateCheck.recordset.length > 0) {
      return res.status(400).json({ 
        error: `Return Status "${StatusName}" already exists for this project. Please use a different name.`
      });
    }

    const result = await pool.request()
      .input('StatusName', sql.NVarChar(100), StatusName)
      .input('StatusDescription', sql.NVarChar(500), StatusDescription || null)
      .input('Color', sql.NVarChar(20), Color || null)
      .input('Icon', sql.NVarChar(50), Icon || null)
      .input('ResubmittalRequired', sql.NVarChar(10), ResubmittalRequired)
      .input('ProjectId', sql.Int, ProjectId || null)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.SubmittalReturnStatus (StatusName, StatusDescription, Color, Icon, ResubmittalRequired, ProjectId, State, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@StatusName, @StatusDescription, @Color, @Icon, @ResubmittalRequired, @ProjectId, @State, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/submittal-statuses error:', err);
    res.status(500).json({ error: 'Failed to create submittal return status' });
  }
});

// PUT update submittal return status
router.put('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { StatusName, StatusDescription, Color, Icon, ResubmittalRequired, ProjectId, State } = req.body;
    const username = getUsername(req);

    // Validate ResubmittalRequired is provided
    if (ResubmittalRequired === undefined || ResubmittalRequired === null || ResubmittalRequired === '') {
      return res.status(400).json({ error: 'Resubmittal Required is a mandatory field.' });
    }

    const pool = await getPool();

    // Check for duplicate status name within the same project (excluding current record)
    const duplicateCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('StatusName', sql.NVarChar(100), StatusName)
      .input('ProjectId', sql.Int, ProjectId || null)
      .query(`
        SELECT Id FROM dbo.SubmittalReturnStatus 
        WHERE StatusName = @StatusName 
          AND (ProjectId = @ProjectId OR (ProjectId IS NULL AND @ProjectId IS NULL))
          AND Id != @id
      `);

    if (duplicateCheck.recordset.length > 0) {
      return res.status(400).json({ 
        error: `Return Status "${StatusName}" already exists for this project. Please use a different name.`
      });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('StatusName', sql.NVarChar(100), StatusName)
      .input('StatusDescription', sql.NVarChar(500), StatusDescription || null)
      .input('Color', sql.NVarChar(20), Color || null)
      .input('Icon', sql.NVarChar(50), Icon || null)
      .input('ResubmittalRequired', sql.NVarChar(10), ResubmittalRequired)
      .input('ProjectId', sql.Int, ProjectId || null)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.SubmittalReturnStatus
        SET StatusName = @StatusName, StatusDescription = @StatusDescription, 
            Color = @Color, Icon = @Icon, ResubmittalRequired = @ResubmittalRequired, ProjectId = @ProjectId,
            State = @State, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal status not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/submittal-statuses/:id error:', err);
    res.status(500).json({ error: 'Failed to update submittal status' });
  }
});

// DELETE submittal return status
router.delete('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();

    // Check if any submittals reference this return status
    const usageCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT COUNT(*) AS cnt FROM dbo.SubmittalItems WHERE ReturnStatusId = @id');
    const usageCount = usageCheck.recordset[0].cnt;
    if (usageCount > 0) {
      return res.status(409).json({
        error: `Cannot delete return status — it is assigned to ${usageCount} submittal(s). Set its status to 'Inactive' instead.`
      });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.SubmittalReturnStatus WHERE Id = @id');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Submittal status not found' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/submittal-statuses/:id error:', err);
    res.status(500).json({ error: 'Failed to delete submittal status' });
  }
});

module.exports = router;
