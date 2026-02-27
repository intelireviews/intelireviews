const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// Migration: ensure ProjectId column exists
let migrated = false;
async function ensureMigrations(pool) {
  if (migrated) return;
  try {
    const colCheck = await pool.request().query(`
      SELECT 1 AS found FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.WBSItems') AND name = 'ProjectId'
    `);
    if (colCheck.recordset.length === 0) {
      await pool.request().query(`ALTER TABLE dbo.WBSItems ADD ProjectId INT NULL`);
      console.log('WBSItems: added ProjectId column');
    }
    // Fix orphaned rows (ProjectId NULL) on startup
    const orphanCheck = await pool.request().query(
      `SELECT COUNT(*) AS cnt FROM dbo.WBSItems WHERE ProjectId IS NULL`
    );
    if (orphanCheck.recordset[0].cnt > 0) {
      await pool.request().query(`UPDATE dbo.WBSItems SET ProjectId = 1 WHERE ProjectId IS NULL`);
      console.log('WBSItems: assigned orphaned rows to project 1');
    }
    // Migration: fix unique constraint on WBSNumber to be project-scoped (ProjectId, WBSNumber)
    const uqCheck = await pool.request().query(`
      SELECT i.name AS idx_name, i.is_unique_constraint
      FROM sys.indexes i
      JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id
      JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
      WHERE i.object_id = OBJECT_ID('dbo.WBSItems') AND i.is_unique = 1 AND c.name = 'WBSNumber'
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
          await pool.request().query(`ALTER TABLE dbo.WBSItems DROP CONSTRAINT [${constraintName}]`);
        } else {
          await pool.request().query(`DROP INDEX [${constraintName}] ON dbo.WBSItems`);
        }
        await pool.request().query(`
          CREATE UNIQUE NONCLUSTERED INDEX UQ_WBSItems_ProjectId_WBSNumber
          ON dbo.WBSItems (ProjectId, WBSNumber)
        `);
        console.log('WBSItems: updated unique constraint to be project-scoped (ProjectId, WBSNumber)');
      } catch (uqErr) {
        console.error('WBSItems: unique constraint migration error:', uqErr.message);
      }
    }
  } catch (err) {
    console.error('WBSItems migration error:', err);
  }
  migrated = true;
}

// GET all WBS items (flat list — frontend builds the tree via ParentId)
// Joins with ProductTypes to get the name from the FK
router.get('/', requirePermission('project_config', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureMigrations(pool);
    let query = `
      SELECT w.WBSId, w.ParentId, w.WBSNumber, w.Description, w.ProjectId,
             w.ProductTypeId, p.Name AS ProductType,
             w.Status, w.CreatedBy, w.ModifiedBy, w.CreatedDate, w.ModifiedDate
      FROM dbo.WBSItems w
      LEFT JOIN dbo.ProductTypes p ON w.ProductTypeId = p.Id`;
    const request = pool.request();
    if (req.query.projectId) {
      query += ' WHERE w.ProjectId = @ProjectId';
      request.input('ProjectId', sql.Int, req.query.projectId);
    }
    query += ' ORDER BY w.WBSId';
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/wbs-items error:', err);
    res.status(500).json({ error: 'Failed to fetch WBS items' });
  }
});

// GET single WBS item by ID
router.get('/:id', requirePermission('project_config', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT w.WBSId, w.ParentId, w.WBSNumber, w.Description,
               w.ProductTypeId, p.Name AS ProductType,
               w.Status, w.CreatedBy, w.ModifiedBy, w.CreatedDate, w.ModifiedDate
        FROM dbo.WBSItems w
        LEFT JOIN dbo.ProductTypes p ON w.ProductTypeId = p.Id
        WHERE w.WBSId = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'WBS item not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/wbs-items/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch WBS item' });
  }
});

// Helper: look up ProductTypeId from ProductType name
async function getProductTypeId(pool, productTypeName) {
  if (!productTypeName) return null;
  const result = await pool.request()
    .input('Name', sql.NVarChar(100), productTypeName)
    .query('SELECT Id FROM dbo.ProductTypes WHERE Name = @Name');
  return result.recordset.length > 0 ? result.recordset[0].Id : null;
}

// POST create new WBS item
router.post('/', requirePermission('project_config', 'edit'), async (req, res) => {
  try {
    const { ParentId, WBSNumber, Description, ProductType, Status, ProjectId } = req.body;
    const username = getUsername(req);

    if (!WBSNumber || !Description || !ProductType) {
      return res.status(400).json({ error: 'WBSNumber, Description, and ProductType are required' });
    }

    const pool = await getPool();
    await ensureMigrations(pool);

    // Check for duplicate WBSNumber scoped to project
    const dupReq = pool.request().input('WBSNumber', sql.NVarChar(20), WBSNumber);
    let dupQuery = 'SELECT WBSId FROM dbo.WBSItems WHERE WBSNumber = @WBSNumber';
    if (ProjectId) {
      dupQuery += ' AND ProjectId = @ProjectId';
      dupReq.input('ProjectId', sql.Int, ProjectId);
    }
    const dupCheck = await dupReq.query(dupQuery);
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `WBS number '${WBSNumber}' already exists` });
    }

    const productTypeId = await getProductTypeId(pool, ProductType);

    const result = await pool.request()
      .input('ParentId', sql.Int, ParentId || null)
      .input('WBSNumber', sql.NVarChar(20), WBSNumber)
      .input('Description', sql.NVarChar(255), Description)
      .input('ProductType', sql.NVarChar(100), ProductType)
      .input('ProductTypeId', sql.Int, productTypeId)
      .input('ProjectId', sql.Int, ProjectId || null)
      .input('Status', sql.NVarChar(50), Status || 'Active')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.WBSItems (ParentId, WBSNumber, Description, ProductType, ProductTypeId, ProjectId, Status, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@ParentId, @WBSNumber, @Description, @ProductType, @ProductTypeId, @ProjectId, @Status, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/wbs-items error:', err);
    res.status(500).json({ error: 'Failed to create WBS item' });
  }
});

// PUT update WBS item
router.put('/:id', requirePermission('project_config', 'edit'), async (req, res) => {
  try {
    const { ParentId, WBSNumber, Description, ProductType, Status, ProjectId } = req.body;
    const username = getUsername(req);

    if (!WBSNumber || !Description || !ProductType) {
      return res.status(400).json({ error: 'WBSNumber, Description, and ProductType are required' });
    }

    const pool = await getPool();
    await ensureMigrations(pool);

    // Check for duplicate WBSNumber (excluding current) scoped to project
    const dupReq = pool.request()
      .input('WBSNumber', sql.NVarChar(20), WBSNumber)
      .input('id', sql.Int, req.params.id);
    let dupQuery = 'SELECT WBSId FROM dbo.WBSItems WHERE WBSNumber = @WBSNumber AND WBSId != @id';
    if (ProjectId) {
      dupQuery += ' AND ProjectId = @DupProjectId';
      dupReq.input('DupProjectId', sql.Int, ProjectId);
    }
    const dupCheck = await dupReq.query(dupQuery);
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `WBS number '${WBSNumber}' already exists` });
    }

    const productTypeId = await getProductTypeId(pool, ProductType);

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ParentId', sql.Int, ParentId || null)
      .input('WBSNumber', sql.NVarChar(20), WBSNumber)
      .input('Description', sql.NVarChar(255), Description)
      .input('ProductType', sql.NVarChar(100), ProductType)
      .input('ProductTypeId', sql.Int, productTypeId)
      .input('ProjectId', sql.Int, ProjectId || null)
      .input('Status', sql.NVarChar(50), Status || 'Active')
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.WBSItems 
        SET ParentId = @ParentId,
            WBSNumber = @WBSNumber, 
            Description = @Description, 
            ProductType = @ProductType,
            ProductTypeId = @ProductTypeId,
            ProjectId = @ProjectId,
            Status = @Status,
            ModifiedBy = @ModifiedBy,
            ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE WBSId = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'WBS item not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/wbs-items/:id error:', err);
    res.status(500).json({ error: 'Failed to update WBS item' });
  }
});

// POST copy WBS items from another project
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

    // Check source has WBS items (include WBSId and ParentId for hierarchy)
    const sourceItems = await pool.request()
      .input('sourceId', sql.Int, sourceProjectId)
      .query('SELECT WBSId, ParentId, WBSNumber, Description, ProductType, ProductTypeId, Status FROM dbo.WBSItems WHERE ProjectId = @sourceId');
    if (sourceItems.recordset.length === 0) {
      return res.status(400).json({ error: 'Source project has no WBS items to copy' });
    }

    // Check target is empty
    const targetCheck = await pool.request()
      .input('targetId', sql.Int, targetProjectId)
      .query('SELECT COUNT(*) AS cnt FROM dbo.WBSItems WHERE ProjectId = @targetId');
    if (targetCheck.recordset[0].cnt > 0) {
      return res.status(409).json({ error: 'Target project already has WBS items. Remove them first or add individually.' });
    }

    // Copy WBS items preserving parent-child hierarchy (topological order)
    const idMap = {};
    const items = sourceItems.recordset;
    const inserted = new Set();
    let copiedCount = 0;

    while (inserted.size < items.length) {
      let progress = false;
      for (const item of items) {
        if (inserted.has(item.WBSId)) continue;
        // Insert if root (no parent) or parent already inserted
        if (item.ParentId === null || idMap[item.ParentId] !== undefined) {
          const newParentId = item.ParentId !== null ? idMap[item.ParentId] : null;
          const result = await pool.request()
            .input('ParentId', sql.Int, newParentId)
            .input('ProjectId', sql.Int, targetProjectId)
            .input('WBSNumber', sql.NVarChar(20), item.WBSNumber)
            .input('Description', sql.NVarChar(255), item.Description)
            .input('ProductType', sql.NVarChar(100), item.ProductType)
            .input('ProductTypeId', sql.Int, item.ProductTypeId)
            .input('Status', sql.NVarChar(50), item.Status || 'Active')
            .input('CreatedBy', sql.NVarChar(100), username)
            .query(`
              INSERT INTO dbo.WBSItems (ParentId, WBSNumber, Description, ProductType, ProductTypeId, ProjectId, Status, CreatedBy, ModifiedBy)
              OUTPUT INSERTED.WBSId
              VALUES (@ParentId, @WBSNumber, @Description, @ProductType, @ProductTypeId, @ProjectId, @Status, @CreatedBy, @CreatedBy)
            `);
          idMap[item.WBSId] = result.recordset[0].WBSId;
          inserted.add(item.WBSId);
          copiedCount++;
          progress = true;
        }
      }
      if (!progress) break;
    }

    res.json({ success: true, copiedCount });
  } catch (err) {
    console.error('POST /api/wbs-items/copy-from-project error:', err);
    res.status(500).json({ error: 'Failed to copy WBS items' });
  }
});

// DELETE WBS item (and all children recursively)
router.delete('/:id', requirePermission('project_config', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();

    // Check if this WBS item or any descendant is in use by tasks
    const usageCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        WITH Descendants AS (
          SELECT WBSId FROM dbo.WBSItems WHERE WBSId = @id
          UNION ALL
          SELECT w.WBSId FROM dbo.WBSItems w INNER JOIN Descendants d ON w.ParentId = d.WBSId
        )
        SELECT COUNT(*) AS cnt FROM dbo.ProjectTasks WHERE WBSId IN (SELECT WBSId FROM Descendants)
      `);
    const usageCount = usageCheck.recordset[0].cnt;
    if (usageCount > 0) {
      return res.status(409).json({
        error: `Cannot delete WBS item — it is assigned to ${usageCount} task(s). Set its Status to 'Inactive' instead.`
      });
    }

    // Delete children first (recursive CTE to find all descendants)
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        WITH Descendants AS (
          SELECT WBSId FROM dbo.WBSItems WHERE WBSId = @id
          UNION ALL
          SELECT w.WBSId FROM dbo.WBSItems w INNER JOIN Descendants d ON w.ParentId = d.WBSId
        )
        DELETE FROM dbo.WBSItems WHERE WBSId IN (SELECT WBSId FROM Descendants)
      `);

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'WBS item not found' });
    }
    res.json({ message: 'WBS item and children deleted successfully', deletedBy: username, rowsAffected: result.rowsAffected[0] });
  } catch (err) {
    console.error('DELETE /api/wbs-items/:id error:', err);
    res.status(500).json({ error: 'Failed to delete WBS item' });
  }
});

module.exports = router;
