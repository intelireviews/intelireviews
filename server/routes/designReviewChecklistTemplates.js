const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission, addProjectScope } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

function getUserEmail(req) {
  return (req.user && req.user.email) || req.user?.preferred_username || getUsername(req);
}

let initialized = false;
async function ensureTables(pool) {
  if (initialized) return;
  try {
    const check = (name) => pool.request().query(`SELECT OBJECT_ID('dbo.${name}') AS tid`);

    const [tpl, tplItems] = await Promise.all([
      check('DesignReviewChecklistTemplates'),
      check('DesignReviewChecklistTemplateItems'),
    ]);

    if (!tpl.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.DesignReviewChecklistTemplates (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          ProjectId INT NOT NULL,
          TemplateName NVARCHAR(200) NOT NULL,
          Description NVARCHAR(500) NULL,
          State NVARCHAR(50) NOT NULL DEFAULT 'Active',
          CreatedBy NVARCHAR(100) NOT NULL,
          ModifiedBy NVARCHAR(100) NOT NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_DRCT_Projects FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id)
        )
      `);
      console.log('DesignReviewChecklistTemplates table created');
    }

    if (!tplItems.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.DesignReviewChecklistTemplateItems (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          TemplateId INT NOT NULL,
          SortOrder INT NOT NULL DEFAULT 0,
          ItemNumber NVARCHAR(50) NULL,
          ItemText NVARCHAR(1000) NOT NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_DRCTI_Template FOREIGN KEY (TemplateId) REFERENCES dbo.DesignReviewChecklistTemplates(Id) ON DELETE CASCADE
        )
      `);
      console.log('DesignReviewChecklistTemplateItems table created');
    } else {
      const cols = await pool.request().query(`
        SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'DesignReviewChecklistTemplateItems'
      `);
      const hasItemNumber = cols.recordset.some(r => r.COLUMN_NAME === 'ItemNumber');
      if (!hasItemNumber) {
        await pool.request().query(`ALTER TABLE dbo.DesignReviewChecklistTemplateItems ADD ItemNumber NVARCHAR(50) NULL`);
        console.log('DesignReviewChecklistTemplateItems: added ItemNumber column');
      }
      const hasCategory = cols.recordset.some(r => r.COLUMN_NAME === 'Category');
      if (!hasCategory) {
        await pool.request().query(`ALTER TABLE dbo.DesignReviewChecklistTemplateItems ADD Category NVARCHAR(200) NULL`);
        console.log('DesignReviewChecklistTemplateItems: added Category column');
      }
    }

    initialized = true;
  } catch (err) {
    console.error('ensureTables (designReviewChecklistTemplates) error:', err);
  }
}

// GET all templates (filter by projectId)
router.get('/', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const { projectId, state } = req.query;

    const conds = [];
    const request = pool.request();

    if (projectId) {
      conds.push('t.ProjectId = @projectId');
      request.input('projectId', sql.Int, projectId);
    } else {
      addProjectScope(req, request, conds, 't.ProjectId');
    }

    if (state) {
      conds.push('t.State = @state');
      request.input('state', sql.NVarChar(50), state);
    }

    const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';

    const result = await request.query(`
      SELECT t.*, (SELECT COUNT(*) FROM dbo.DesignReviewChecklistTemplateItems WHERE TemplateId = t.Id) AS ItemCount
      FROM dbo.DesignReviewChecklistTemplates t
      ${where}
      ORDER BY t.TemplateName
    `);

    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/design-review-checklist-templates error:', err);
    res.status(500).json({ error: 'Failed to fetch checklist templates' });
  }
});

// GET single template with items
router.get('/:id', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);

    const template = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM dbo.DesignReviewChecklistTemplates WHERE Id = @id');

    if (template.recordset.length === 0) {
      return res.status(404).json({ error: 'Checklist template not found' });
    }

    const items = await pool.request()
      .input('templateId', sql.Int, req.params.id)
      .query(`
        SELECT Id, TemplateId, SortOrder, ItemNumber, ItemText, Category, CreatedDate, ModifiedDate
        FROM dbo.DesignReviewChecklistTemplateItems
        WHERE TemplateId = @templateId
        ORDER BY SortOrder, Id
      `);

    res.json({
      ...template.recordset[0],
      items: items.recordset,
    });
  } catch (err) {
    console.error('GET /api/design-review-checklist-templates/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch checklist template' });
  }
});

// POST create template
router.post('/', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const username = getUsername(req);
    const { ProjectId, TemplateName, Description, State } = req.body;

    if (!ProjectId || !TemplateName) {
      return res.status(400).json({ error: 'ProjectId and TemplateName are required' });
    }

    const result = await pool.request()
      .input('ProjectId', sql.Int, ProjectId)
      .input('TemplateName', sql.NVarChar(200), TemplateName)
      .input('Description', sql.NVarChar(500), Description || null)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.DesignReviewChecklistTemplates (ProjectId, TemplateName, Description, State, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@ProjectId, @TemplateName, @Description, @State, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/design-review-checklist-templates error:', err);
    res.status(500).json({ error: 'Failed to create checklist template' });
  }
});

// PUT update template
router.put('/:id', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const username = getUsername(req);
    const { TemplateName, Description, State } = req.body;

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('TemplateName', sql.NVarChar(200), TemplateName || null)
      .input('Description', sql.NVarChar(500), Description !== undefined ? Description : null)
      .input('State', sql.NVarChar(50), State || null)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.DesignReviewChecklistTemplates
        SET TemplateName = COALESCE(@TemplateName, TemplateName),
            Description = CASE WHEN @Description IS NOT NULL THEN @Description ELSE Description END,
            State = COALESCE(@State, State),
            ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Checklist template not found' });
    }

    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/design-review-checklist-templates/:id error:', err);
    res.status(500).json({ error: 'Failed to update checklist template' });
  }
});

// DELETE template
router.delete('/:id', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);

    const existing = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id FROM dbo.DesignReviewChecklistTemplates WHERE Id = @id');

    if (existing.recordset.length === 0) {
      return res.status(404).json({ error: 'Checklist template not found' });
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.DesignReviewChecklistTemplates WHERE Id = @id');

    res.json({ message: 'Checklist template deleted' });
  } catch (err) {
    console.error('DELETE /api/design-review-checklist-templates/:id error:', err);
    res.status(500).json({ error: 'Failed to delete checklist template' });
  }
});

// ─── Template Items ───

// POST bulk import items (from Excel or similar)
router.post('/:templateId/items/bulk', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const { templateId } = req.params;
    const { items: rawItems } = req.body;

    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      return res.status(400).json({ error: 'items array is required' });
    }

    const maxSort = await pool.request()
      .input('templateId', sql.Int, templateId)
      .query('SELECT ISNULL(MAX(SortOrder), 0) AS mx FROM dbo.DesignReviewChecklistTemplateItems WHERE TemplateId = @templateId');
    let sort = (maxSort.recordset[0].mx || 0) + 1;

    const items = rawItems.map((it, i) => ({
      itemNumber: (it.itemNumber ?? it.ItemNumber ?? it.no ?? it.NO ?? '').toString().trim() || null,
      itemText: (it.itemText ?? it.ItemText ?? it.item ?? it.ITEM ?? '').toString().trim() || '',
      category: (it.category ?? it.Category ?? it.CATEGORY ?? '').toString().trim() || null,
    })).filter(it => it.itemText);

    if (items.length === 0) {
      return res.status(400).json({ error: 'No valid items found. Expected columns: NO (or ItemNumber), ITEM (or ItemText)' });
    }

    const inserted = [];
    for (const it of items) {
      const r = await pool.request()
        .input('TemplateId', sql.Int, templateId)
        .input('SortOrder', sql.Int, sort++)
        .input('ItemNumber', sql.NVarChar(50), it.itemNumber || null)
        .input('ItemText', sql.NVarChar(1000), it.itemText)
        .input('Category', sql.NVarChar(200), it.category || null)
        .query(`
          INSERT INTO dbo.DesignReviewChecklistTemplateItems (TemplateId, SortOrder, ItemNumber, ItemText, Category)
          OUTPUT INSERTED.*
          VALUES (@TemplateId, @SortOrder, @ItemNumber, @ItemText, @Category)
        `);
      inserted.push(r.recordset[0]);
    }

    res.status(201).json({ count: inserted.length, items: inserted });
  } catch (err) {
    console.error('POST bulk items error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST add item to template
router.post('/:templateId/items', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const { templateId } = req.params;
    const { ItemText, SortOrder, ItemNumber, Category } = req.body;

    if (!ItemText || !ItemText.trim()) {
      return res.status(400).json({ error: 'ItemText is required' });
    }

    const maxSort = await pool.request()
      .input('templateId', sql.Int, templateId)
      .query('SELECT ISNULL(MAX(SortOrder), 0) AS mx FROM dbo.DesignReviewChecklistTemplateItems WHERE TemplateId = @templateId');

    const sort = SortOrder != null ? parseInt(SortOrder, 10) : (maxSort.recordset[0].mx || 0) + 1;

    const result = await pool.request()
      .input('TemplateId', sql.Int, templateId)
      .input('SortOrder', sql.Int, sort)
      .input('ItemNumber', sql.NVarChar(50), (ItemNumber || '').toString().trim() || null)
      .input('ItemText', sql.NVarChar(1000), ItemText.trim())
      .input('Category', sql.NVarChar(200), (Category != null ? String(Category).trim() : '') || null)
      .query(`
        INSERT INTO dbo.DesignReviewChecklistTemplateItems (TemplateId, SortOrder, ItemNumber, ItemText, Category)
        OUTPUT INSERTED.*
        VALUES (@TemplateId, @SortOrder, @ItemNumber, @ItemText, @Category)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/design-review-checklist-templates/:templateId/items error:', err);
    res.status(500).json({ error: 'Failed to add checklist item' });
  }
});

// PUT update item
router.put('/:templateId/items/:itemId', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const { templateId, itemId } = req.params;
    const { ItemText, SortOrder, ItemNumber, Category } = req.body;

    const updates = [];
    const request = pool.request().input('itemId', sql.Int, itemId).input('templateId', sql.Int, templateId);

    if (ItemText !== undefined) {
      updates.push('ItemText = @ItemText');
      request.input('ItemText', sql.NVarChar(1000), ItemText.trim());
    }
    if (SortOrder !== undefined) {
      updates.push('SortOrder = @SortOrder');
      request.input('SortOrder', sql.Int, parseInt(SortOrder, 10));
    }
    if (ItemNumber !== undefined) {
      updates.push('ItemNumber = @ItemNumber');
      request.input('ItemNumber', sql.NVarChar(50), (ItemNumber || '').toString().trim() || null);
    }
    if (Category !== undefined) {
      updates.push('Category = @Category');
      request.input('Category', sql.NVarChar(200), (Category != null ? String(Category).trim() : '') || null);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    updates.push('ModifiedDate = GETDATE()');

    const result = await request.query(`
      UPDATE dbo.DesignReviewChecklistTemplateItems
      SET ${updates.join(', ')}
      OUTPUT INSERTED.*
      WHERE Id = @itemId AND TemplateId = @templateId
    `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Checklist item not found' });
    }

    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/design-review-checklist-templates/:templateId/items/:itemId error:', err);
    res.status(500).json({ error: 'Failed to update checklist item' });
  }
});

// DELETE item
router.delete('/:templateId/items/:itemId', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const { templateId, itemId } = req.params;

    const result = await pool.request()
      .input('itemId', sql.Int, itemId)
      .input('templateId', sql.Int, templateId)
      .query('DELETE FROM dbo.DesignReviewChecklistTemplateItems OUTPUT DELETED.Id WHERE Id = @itemId AND TemplateId = @templateId');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Checklist item not found' });
    }

    res.json({ message: 'Checklist item deleted' });
  } catch (err) {
    console.error('DELETE /api/design-review-checklist-templates/:templateId/items/:itemId error:', err);
    res.status(500).json({ error: 'Failed to delete checklist item' });
  }
});

module.exports = router;
