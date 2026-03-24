const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');
const { ensureEvaPlaceholderCatalog } = require('../evaCatalogEnsure');

// Helper: extract username from request headers or default
function getUsername(req) {
  // Priority: x-username header (sent from frontend) > default
  // When Microsoft auth is connected, the frontend will send the logged-in user's name/email
  return (req.user && req.user.username) || 'system';
}

// Migration: ensure ProjectId column exists, drop WBSNumber, restore group 15200
let migrated = false;
async function ensureMigrations(pool) {
  if (migrated) return;
  try {
    const colCheck = await pool.request().query(`
      SELECT 1 AS found FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.Groups') AND name = 'ProjectId'
    `);
    if (colCheck.recordset.length === 0) {
      await pool.request().query(`ALTER TABLE dbo.Groups ADD ProjectId INT NULL`);
      console.log('Groups: added ProjectId column');
    }
    // Fix orphaned rows (ProjectId NULL) on startup
    const orphanCheck = await pool.request().query(
      `SELECT COUNT(*) AS cnt FROM dbo.Groups WHERE ProjectId IS NULL`
    );
    if (orphanCheck.recordset[0].cnt > 0) {
      await pool.request().query(`UPDATE dbo.Groups SET ProjectId = 1 WHERE ProjectId IS NULL`);
      console.log('Groups: assigned orphaned rows to project 1');
    }

    // Drop WBSNumber column if it still exists (removed from API/UI)
    const wbsCheck = await pool.request().query(`
      SELECT 1 AS found FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.Groups') AND name = 'WBSNumber'
    `);
    if (wbsCheck.recordset.length > 0) {
      // Drop any default constraints on WBSNumber first
      const wbsConstraints = await pool.request().query(`
        SELECT dc.name AS constraint_name FROM sys.default_constraints dc
        JOIN sys.columns c ON dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id
        WHERE c.object_id = OBJECT_ID('dbo.Groups') AND c.name = 'WBSNumber'
      `);
      for (const row of wbsConstraints.recordset) {
        await pool.request().query(`ALTER TABLE dbo.Groups DROP CONSTRAINT [${row.constraint_name}]`);
      }
      await pool.request().query(`ALTER TABLE dbo.Groups DROP COLUMN WBSNumber`);
      console.log('Groups: dropped WBSNumber column');
    }

    // Restore group 15200 ("Runner") if it doesn't exist — documents reference it
    const group15200Check = await pool.request().query(`
      SELECT 1 AS found FROM dbo.Groups WHERE GroupNumber = '15200' AND ProjectId = 1
    `);
    if (group15200Check.recordset.length === 0) {
      await pool.request().query(`
        INSERT INTO dbo.Groups (GroupNumber, [Description], ProjectId, Status, CreatedBy, ModifiedBy)
        VALUES ('15200', 'Runner', 1, 'Active', 'system', 'system')
      `);
      console.log('Groups: restored group 15200 (Runner)');
    }

    // Migration: fix unique constraint on GroupNumber to be project-scoped (ProjectId, GroupNumber)
    const uqCheck = await pool.request().query(`
      SELECT i.name AS idx_name, i.is_unique_constraint
      FROM sys.indexes i
      JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id
      JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
      WHERE i.object_id = OBJECT_ID('dbo.Groups') AND i.is_unique = 1 AND c.name = 'GroupNumber'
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
          await pool.request().query(`ALTER TABLE dbo.Groups DROP CONSTRAINT [${constraintName}]`);
        } else {
          await pool.request().query(`DROP INDEX [${constraintName}] ON dbo.Groups`);
        }
        await pool.request().query(`
          CREATE UNIQUE NONCLUSTERED INDEX UQ_Groups_ProjectId_GroupNumber
          ON dbo.Groups (ProjectId, GroupNumber)
        `);
        console.log('Groups: updated unique constraint to be project-scoped (ProjectId, GroupNumber)');
      } catch (uqErr) {
        console.error('Groups: unique constraint migration error:', uqErr.message);
      }
    }
  } catch (err) {
    console.error('Groups migration error:', err);
  }
  await ensureEvaPlaceholderCatalog(pool);
  migrated = true;
}

// GET all groups (optionally filtered by projectId)
router.get('/', requirePermission('project_config', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureMigrations(pool);
    let query = 'SELECT Id, ProjectId, GroupNumber, [Description], Status, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.Groups';
    const request = pool.request();
    if (req.query.projectId) {
      query += ' WHERE ProjectId = @ProjectId';
      request.input('ProjectId', sql.Int, req.query.projectId);
    }
    query += ' ORDER BY Id';
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/groups error:', err);
    res.status(500).json({ error: 'Failed to fetch groups' });
  }
});

// GET single group by ID
router.get('/:id', requirePermission('project_config', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id, GroupNumber, [Description], Status, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.Groups WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Group not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/groups/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch group' });
  }
});

// POST create new group
router.post('/', requirePermission('project_config', 'edit'), async (req, res) => {
  try {
    const { GroupNumber, Description, Status, ProjectId } = req.body;
    const username = getUsername(req);

    if (!GroupNumber || !Description) {
      return res.status(400).json({ error: 'GroupNumber and Description are required' });
    }

    const pool = await getPool();
    await ensureMigrations(pool);

    // Check for duplicate GroupNumber scoped to project
    const dupReq = pool.request().input('GroupNumber', sql.NVarChar(50), GroupNumber);
    let dupQuery = 'SELECT Id FROM dbo.Groups WHERE GroupNumber = @GroupNumber';
    if (ProjectId) {
      dupQuery += ' AND ProjectId = @ProjectId';
      dupReq.input('ProjectId', sql.Int, ProjectId);
    }
    const dupCheck = await dupReq.query(dupQuery);
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Group number '${GroupNumber}' already exists` });
    }

    const result = await pool.request()
      .input('GroupNumber', sql.NVarChar(50), GroupNumber)
      .input('Description', sql.NVarChar(255), Description)
      .input('ProjectId', sql.Int, ProjectId || null)
      .input('Status', sql.NVarChar(50), Status || 'Active')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.Groups (GroupNumber, [Description], ProjectId, Status, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.Id, INSERTED.GroupNumber, INSERTED.[Description], INSERTED.ProjectId, INSERTED.Status, INSERTED.CreatedBy, INSERTED.ModifiedBy, INSERTED.CreatedDate, INSERTED.ModifiedDate
        VALUES (@GroupNumber, @Description, @ProjectId, @Status, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/groups error:', err);
    res.status(500).json({ error: 'Failed to create group' });
  }
});

// PUT update group
router.put('/:id', requirePermission('project_config', 'edit'), async (req, res) => {
  try {
    const { GroupNumber, Description, Status, ProjectId } = req.body;
    const username = getUsername(req);

    if (!GroupNumber || !Description) {
      return res.status(400).json({ error: 'GroupNumber and Description are required' });
    }

    const pool = await getPool();
    await ensureMigrations(pool);

    // Check for duplicate GroupNumber (excluding current) scoped to project
    const dupReq = pool.request()
      .input('GroupNumber', sql.NVarChar(50), GroupNumber)
      .input('id', sql.Int, req.params.id);
    let dupQuery = 'SELECT Id FROM dbo.Groups WHERE GroupNumber = @GroupNumber AND Id != @id';
    if (ProjectId) {
      dupQuery += ' AND ProjectId = @DupProjectId';
      dupReq.input('DupProjectId', sql.Int, ProjectId);
    }
    const dupCheck = await dupReq.query(dupQuery);
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Group number '${GroupNumber}' already exists` });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('GroupNumber', sql.NVarChar(50), GroupNumber)
      .input('Description', sql.NVarChar(255), Description)
      .input('ProjectId', sql.Int, ProjectId || null)
      .input('Status', sql.NVarChar(50), Status || 'Active')
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.Groups 
        SET GroupNumber = @GroupNumber, 
            [Description] = @Description, 
            ProjectId = @ProjectId,
            Status = @Status,
            ModifiedBy = @ModifiedBy,
            ModifiedDate = GETDATE()
        OUTPUT INSERTED.Id, INSERTED.GroupNumber, INSERTED.[Description], INSERTED.ProjectId, INSERTED.Status, INSERTED.CreatedBy, INSERTED.ModifiedBy, INSERTED.CreatedDate, INSERTED.ModifiedDate
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Group not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/groups/:id error:', err);
    res.status(500).json({ error: 'Failed to update group' });
  }
});

// POST copy groups from another project
router.post('/copy-from-project', requirePermission('project_config', 'edit'), async (req, res) => {
  try {
    const { sourceProjectId, targetProjectId } = req.body;
    const username = getUsername(req);
    const pool = await getPool();
    await ensureMigrations(pool);

    if (!sourceProjectId || !targetProjectId) {
      return res.status(400).json({ error: 'sourceProjectId and targetProjectId are required' });
    }
    if (parseInt(sourceProjectId) === parseInt(targetProjectId)) {
      return res.status(400).json({ error: 'Source and target projects must be different' });
    }

    // Check source has groups
    const sourceGroups = await pool.request()
      .input('sourceId', sql.Int, sourceProjectId)
      .query('SELECT GroupNumber, [Description], Status FROM dbo.Groups WHERE ProjectId = @sourceId');
    if (sourceGroups.recordset.length === 0) {
      return res.status(400).json({ error: 'Source project has no groups to copy' });
    }

    // Check target is empty
    const targetCheck = await pool.request()
      .input('targetId', sql.Int, targetProjectId)
      .query('SELECT COUNT(*) AS cnt FROM dbo.Groups WHERE ProjectId = @targetId');
    if (targetCheck.recordset[0].cnt > 0) {
      return res.status(409).json({ error: 'Target project already has groups. Remove them first or add individually.' });
    }

    // Copy each group
    let copiedCount = 0;
    for (const g of sourceGroups.recordset) {
      await pool.request()
        .input('ProjectId', sql.Int, targetProjectId)
        .input('GroupNumber', sql.NVarChar(50), g.GroupNumber)
        .input('Description', sql.NVarChar(255), g.Description)
        .input('Status', sql.NVarChar(50), g.Status || 'Active')
        .input('CreatedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.Groups (GroupNumber, [Description], ProjectId, Status, CreatedBy, ModifiedBy)
          VALUES (@GroupNumber, @Description, @ProjectId, @Status, @CreatedBy, @CreatedBy)
        `);
      copiedCount++;
    }

    res.json({ success: true, copiedCount });
  } catch (err) {
    console.error('POST /api/groups/copy-from-project error:', err);
    res.status(500).json({ error: 'Failed to copy groups' });
  }
});

// DELETE group
router.delete('/:id', requirePermission('project_config', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();

    // Check if this group is in use by any documents (via GroupId FK)
    const usageCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT COUNT(*) AS cnt FROM dbo.Documents WHERE GroupId = @id');
    const usageCount = usageCheck.recordset[0].cnt;
    if (usageCount > 0) {
      return res.status(409).json({
        error: `Cannot delete group — it is assigned to ${usageCount} document(s). Set its Status to 'Inactive' instead.`
      });
    }

    // Log who deleted before removing
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`UPDATE dbo.Groups SET ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @id`);

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.Groups WHERE Id = @id');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Group not found' });
    }
    res.json({ message: 'Group deleted successfully', deletedBy: username });
  } catch (err) {
    console.error('DELETE /api/groups/:id error:', err);
    res.status(500).json({ error: 'Failed to delete group' });
  }
});

module.exports = router;
