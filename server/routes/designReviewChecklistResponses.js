/**
 * Design Review Checklist Responses API.
 * The checklist belongs to the Design Review (DesignReviewId). The template is only used to
 * create the checklist faster—once created, checklist data is stored per review, not in the template.
 */
const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

function getUserEmail(req) {
  return (req.user && req.user.email) || req.user?.preferred_username || getUsername(req);
}

const designReviewsRouter = require('./designReviews');

let initialized = false;
async function ensureTables(pool) {
  if (initialized) return;
  try {
    const check = (name) => pool.request().query(`SELECT OBJECT_ID('dbo.${name}') AS tid`);

    const responsesCheck = await check('DesignReviewChecklistResponses');

    if (!responsesCheck.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.DesignReviewChecklistResponses (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          DesignReviewId INT NOT NULL,
          TemplateItemId INT NOT NULL,
          Status TINYINT NOT NULL DEFAULT 1,
          Comments NVARCHAR(MAX) NULL,
          ModifiedByEmail NVARCHAR(256) NULL,
          ModifiedDate DATETIME2 NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_DRCR_Review FOREIGN KEY (DesignReviewId) REFERENCES dbo.DesignReviews(Id) ON DELETE CASCADE,
          CONSTRAINT FK_DRCR_TemplateItem FOREIGN KEY (TemplateItemId) REFERENCES dbo.DesignReviewChecklistTemplateItems(Id) ON DELETE CASCADE,
          CONSTRAINT UQ_DRCR_ReviewItem UNIQUE (DesignReviewId, TemplateItemId)
        )
      `);
      console.log('DesignReviewChecklistResponses table created');
    } else {
      // Migrate IsChecked BIT -> Status TINYINT if needed
      const cols = await pool.request().query(`
        SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'DesignReviewChecklistResponses'
      `);
      const colNames = cols.recordset.map(c => c.COLUMN_NAME);
      if (colNames.includes('IsChecked') && !colNames.includes('Status')) {
        await pool.request().query(`ALTER TABLE dbo.DesignReviewChecklistResponses ADD Status TINYINT NOT NULL DEFAULT 1`);
        await pool.request().query(`UPDATE dbo.DesignReviewChecklistResponses SET Status = CASE WHEN IsChecked = 1 THEN 1 ELSE 0 END`);
        await pool.request().query(`ALTER TABLE dbo.DesignReviewChecklistResponses DROP COLUMN IsChecked`);
        console.log('DesignReviewChecklistResponses: migrated IsChecked -> Status');
      }
    }

    const customCheck = await check('DesignReviewChecklistCustomItems');
    if (!customCheck.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.DesignReviewChecklistCustomItems (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          DesignReviewId INT NOT NULL,
          ItemNumber NVARCHAR(50) NULL,
          ItemText NVARCHAR(1000) NOT NULL,
          Category NVARCHAR(200) NULL,
          SortOrder INT NOT NULL DEFAULT 0,
          Status TINYINT NOT NULL DEFAULT 1,
          Comments NVARCHAR(MAX) NULL,
          ModifiedByEmail NVARCHAR(256) NULL,
          ModifiedDate DATETIME2 NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_DRCCI_Review FOREIGN KEY (DesignReviewId) REFERENCES dbo.DesignReviews(Id) ON DELETE CASCADE
        )
      `);
      console.log('DesignReviewChecklistCustomItems table created');
    } else {
      // Migrate IsChecked BIT -> Status TINYINT if needed
      const cols = await pool.request().query(`
        SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'DesignReviewChecklistCustomItems'
      `);
      const colNames = cols.recordset.map(c => c.COLUMN_NAME);
      if (colNames.includes('IsChecked') && !colNames.includes('Status')) {
        await pool.request().query(`ALTER TABLE dbo.DesignReviewChecklistCustomItems ADD Status TINYINT NOT NULL DEFAULT 1`);
        await pool.request().query(`UPDATE dbo.DesignReviewChecklistCustomItems SET Status = CASE WHEN IsChecked = 1 THEN 1 ELSE 0 END`);
        await pool.request().query(`ALTER TABLE dbo.DesignReviewChecklistCustomItems DROP COLUMN IsChecked`);
        console.log('DesignReviewChecklistCustomItems: migrated IsChecked -> Status');
      }
      if (!colNames.includes('Category')) {
        await pool.request().query(`ALTER TABLE dbo.DesignReviewChecklistCustomItems ADD Category NVARCHAR(200) NULL`);
        console.log('DesignReviewChecklistCustomItems: added Category column');
      }
      const colNullable = await pool.request().query(`
        SELECT IS_NULLABLE FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'DesignReviewChecklistCustomItems' AND COLUMN_NAME = 'Status'
      `);
      if (colNullable.recordset[0]?.IS_NULLABLE === 'NO') {
        await pool.request().query(`ALTER TABLE dbo.DesignReviewChecklistCustomItems ALTER COLUMN Status TINYINT NULL`);
        console.log('DesignReviewChecklistCustomItems: Status column allows NULL (blank default)');
      }
    }

    // Ensure ChecklistItemRef column on DesignReviewIssues for auto-issue dedup
    const issuesCheck = await check('DesignReviewIssues');
    if (issuesCheck.recordset[0].tid) {
      const issueCols = await pool.request().query(`
        SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'DesignReviewIssues'
      `);
      if (!issueCols.recordset.map(c => c.COLUMN_NAME).includes('ChecklistItemRef')) {
        await pool.request().query(`ALTER TABLE dbo.DesignReviewIssues ADD ChecklistItemRef NVARCHAR(100) NULL`);
        console.log('DesignReviewIssues: added ChecklistItemRef column');
      }
    }

    initialized = true;
  } catch (err) {
    console.error('ensureTables (designReviewChecklistResponses) error:', err);
  }
}

// Status values: 1 = Pass, 0 = Fail, 2 = N/A
function parseStatus(val) {
  if (val === 0 || val === '0' || val === 'fail') return 0;
  if (val === 2 || val === '2' || val === 'na') return 2;
  return 1; // default Pass
}

async function autoCreateIssueOnFail(pool, reviewId, itemRef, itemText, comments) {
  try {
    const existing = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .input('ref', sql.NVarChar(100), itemRef)
      .query(`SELECT Id FROM dbo.DesignReviewIssues WHERE DesignReviewId = @reviewId AND ChecklistItemRef = @ref AND Status = 'Open'`);

    if (existing.recordset.length > 0) return null;

    const nextNum = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query('SELECT ISNULL(MAX(IssueNumber), 0) + 1 AS NextNum FROM dbo.DesignReviewIssues WHERE DesignReviewId = @reviewId');

    const issueNumber = nextNum.recordset[0].NextNum;
    const desc = `Checklist Fail: ${itemText || 'Item'}`;

    const reviewCtx = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query(`
        SELECT dr.ProjectId, dr.ReviewNumber, dr.Title, dr.CreatedBy,
               ownerMem.Id AS OwnerMemberId, ownerMem.AzureAdOid AS OwnerOid
        FROM dbo.DesignReviews dr
        OUTER APPLY (
          SELECT TOP 1 m.Id, m.AzureAdOid
          FROM dbo.Members m
          WHERE m.Email = dr.CreatedBy OR m.AzureAdOid = dr.CreatedBy
          ORDER BY CASE WHEN m.Email = dr.CreatedBy THEN 0 ELSE 1 END
        ) ownerMem
        WHERE dr.Id = @reviewId
      `);

    let responsibleId = reviewCtx.recordset[0]?.OwnerMemberId || null;
    let responsibleOid = reviewCtx.recordset[0]?.OwnerOid || null;
    if (!responsibleId) {
      const fallback = await pool.request()
        .input('reviewId', sql.Int, reviewId)
        .query(`
          SELECT TOP 1 drm.MemberId, m.AzureAdOid
          FROM dbo.DesignReviewMembers drm
          JOIN dbo.Members m ON m.Id = drm.MemberId
          WHERE drm.DesignReviewId = @reviewId
          ORDER BY drm.CreatedDate
        `);
      if (fallback.recordset.length > 0) {
        responsibleId = fallback.recordset[0].MemberId;
        responsibleOid = fallback.recordset[0].AzureAdOid || null;
      }
    }

    const result = await pool.request()
      .input('DesignReviewId', sql.Int, reviewId)
      .input('IssueNumber', sql.Int, issueNumber)
      .input('Description', sql.NVarChar(sql.MAX), desc)
      .input('ResponsibleId', sql.Int, responsibleId)
      .input('Remarks', sql.NVarChar(sql.MAX), comments || null)
      .input('Status', sql.NVarChar(20), 'Open')
      .input('ChecklistItemRef', sql.NVarChar(100), itemRef)
      .query(`
        INSERT INTO dbo.DesignReviewIssues (DesignReviewId, IssueNumber, Description, ResponsibleId, DueDate, Remarks, Status, ChecklistItemRef)
        OUTPUT INSERTED.*
        VALUES (@DesignReviewId, @IssueNumber, @Description, @ResponsibleId, NULL, @Remarks, @Status, @ChecklistItemRef)
      `);

    const created = result.recordset[0] || null;
    if (created && responsibleId) {
      const projectId = reviewCtx.recordset[0]?.ProjectId || null;
      const reviewNumber = reviewCtx.recordset[0]?.ReviewNumber || `DR-${reviewId}`;
      const reviewTitle = reviewCtx.recordset[0]?.Title || '';
      const actionUrl = `/design-reviews?reviewId=${reviewId}&tab=issues`;
      const title = `Issue #${created.IssueNumber} assigned: ${reviewNumber}`;
      await designReviewsRouter.createReviewNotification(pool, {
        recipientMemberId: responsibleId,
        recipientOid: responsibleOid,
        projectId,
        type: 'IssueAssigned',
        entityType: 'DesignReviewIssue',
        entityId: created.Id,
        title,
        message: `You have been assigned issue #${created.IssueNumber} in design review ${reviewNumber} - ${reviewTitle}`.trim(),
        actionUrl,
      });
      await designReviewsRouter.createReviewActionItem(pool, {
        assigneeMemberId: responsibleId,
        assigneeOid: responsibleOid,
        projectId,
        entityType: 'DesignReviewIssue',
        entityId: created.Id,
        actionType: 'CloseIssue',
        title,
        description: created.Description || `Close issue #${created.IssueNumber} for ${reviewNumber}.`,
        dueDate: null,
        priority: 'Normal',
      });
    }

    return created;
  } catch (err) {
    console.error('autoCreateIssueOnFail error:', err);
    return null;
  }
}

async function cleanupChecklistIssuesOnNonFail(pool, reviewId, itemRef) {
  try {
    const deleted = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .input('ref', sql.NVarChar(100), itemRef)
      .query(`
        DELETE FROM dbo.DesignReviewIssues
        OUTPUT DELETED.Id, DELETED.IssueNumber
        WHERE DesignReviewId = @reviewId
          AND ChecklistItemRef = @ref
      `);
    return deleted.recordset || [];
  } catch (err) {
    console.error('cleanupChecklistIssuesOnNonFail error:', err);
    return [];
  }
}

// GET checklist for a design review (scoped by reviewId). Template items are merged with
// responses/custom items stored under this review—the checklist lives under the review, not the template.
router.get('/by-review/:reviewId', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    if (designReviewsRouter.ensureDesignReviewTables) await designReviewsRouter.ensureDesignReviewTables(pool);
    await ensureTables(pool);
    const { reviewId } = req.params;

    const review = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query('SELECT DesignReviewChecklistTemplateId FROM dbo.DesignReviews WHERE Id = @reviewId');

    if (review.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review not found' });
    }

    const templateId = review.recordset[0].DesignReviewChecklistTemplateId;
    if (!templateId) {
      return res.json({ templateId: null, templateName: null, items: [] });
    }

    const template = await pool.request()
      .input('templateId', sql.Int, templateId)
      .query('SELECT TemplateName FROM dbo.DesignReviewChecklistTemplates WHERE Id = @templateId');

    if (template.recordset.length === 0) {
      return res.json({ templateId, templateName: null, items: [] });
    }

    const items = await pool.request()
      .input('templateId', sql.Int, templateId)
      .input('reviewId', sql.Int, reviewId)
      .query(`
        SELECT ti.Id AS TemplateItemId, ti.SortOrder, ti.ItemNumber, ti.ItemText, ti.Category,
               r.Id AS ResponseId, r.Status, r.Comments, r.ModifiedByEmail, r.ModifiedDate
        FROM dbo.DesignReviewChecklistTemplateItems ti
        LEFT JOIN dbo.DesignReviewChecklistResponses r ON r.TemplateItemId = ti.Id AND r.DesignReviewId = @reviewId
        WHERE ti.TemplateId = @templateId
        ORDER BY ti.SortOrder, ti.Id
      `);

    const templateItems = items.recordset.map(row => ({
      templateItemId: row.TemplateItemId,
      customItemId: null,
      sortOrder: row.SortOrder,
      itemNumber: row.ItemNumber || null,
      category: row.Category != null ? String(row.Category).trim() : '',
      itemText: row.ItemText,
      responseId: row.ResponseId,
      status: row.ResponseId != null ? (row.Status ?? 1) : null,
      comments: row.Comments || '',
      modifiedByEmail: row.ModifiedByEmail,
      modifiedDate: row.ModifiedDate,
      isCustom: false,
    }));

    const customItems = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query(`
        SELECT Id, ItemNumber, ItemText, SortOrder, Status, Comments, ModifiedByEmail, ModifiedDate, Category
        FROM dbo.DesignReviewChecklistCustomItems
        WHERE DesignReviewId = @reviewId
        ORDER BY SortOrder, Id
      `);

    const customMerged = (customItems.recordset || []).map(row => ({
      templateItemId: null,
      customItemId: row.Id,
      sortOrder: row.SortOrder,
      itemNumber: row.ItemNumber || null,
      category: row.Category != null ? String(row.Category).trim() : '',
      itemText: row.ItemText,
      responseId: null,
      status: row.Status != null ? row.Status : null,
      comments: row.Comments || '',
      modifiedByEmail: row.ModifiedByEmail,
      modifiedDate: row.ModifiedDate,
      isCustom: true,
    }));

    const baseSort = templateItems.length > 0 ? Math.max(...templateItems.map(t => t.sortOrder || 0)) + 1 : 0;
    const merged = [
      ...templateItems,
      ...customMerged.map((c, i) => ({ ...c, sortOrder: baseSort + i })),
    ];

    res.json({
      templateId,
      templateName: template.recordset[0].TemplateName,
      items: merged,
    });
  } catch (err) {
    console.error('GET /api/design-review-checklist-responses/by-review/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch checklist' });
  }
});

// PUT upsert a single checklist item response
router.put('/by-review/:reviewId/item/:templateItemId', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const { reviewId, templateItemId } = req.params;
    const { status: statusVal, comments } = req.body;
    const userEmail = getUserEmail(req);
    const statusNum = parseStatus(statusVal);

    const review = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .input('templateItemId', sql.Int, templateItemId)
      .query(`
        SELECT dr.DesignReviewChecklistTemplateId, ti.Id AS ItemExists, ti.ItemText
        FROM dbo.DesignReviews dr
        JOIN dbo.DesignReviewChecklistTemplateItems ti ON ti.TemplateId = dr.DesignReviewChecklistTemplateId
        WHERE dr.Id = @reviewId AND ti.Id = @templateItemId
      `);

    if (review.recordset.length === 0) {
      return res.status(404).json({ error: 'Review or checklist item not found' });
    }

    const itemText = review.recordset[0].ItemText;

    const existing = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .input('templateItemId', sql.Int, templateItemId)
      .query('SELECT Id FROM dbo.DesignReviewChecklistResponses WHERE DesignReviewId = @reviewId AND TemplateItemId = @templateItemId');

    if (existing.recordset.length > 0) {
      await pool.request()
        .input('reviewId', sql.Int, reviewId)
        .input('templateItemId', sql.Int, templateItemId)
        .input('status', sql.TinyInt, statusNum)
        .input('comments', sql.NVarChar(sql.MAX), comments != null ? String(comments) : null)
        .input('userEmail', sql.NVarChar(256), userEmail)
        .query(`
          UPDATE dbo.DesignReviewChecklistResponses
          SET Status = @status, Comments = @comments,
              ModifiedByEmail = @userEmail, ModifiedDate = GETDATE()
          WHERE DesignReviewId = @reviewId AND TemplateItemId = @templateItemId
        `);
    } else {
      await pool.request()
        .input('reviewId', sql.Int, reviewId)
        .input('templateItemId', sql.Int, templateItemId)
        .input('status', sql.TinyInt, statusNum)
        .input('comments', sql.NVarChar(sql.MAX), comments != null ? String(comments) : null)
        .input('userEmail', sql.NVarChar(256), userEmail)
        .query(`
          INSERT INTO dbo.DesignReviewChecklistResponses (DesignReviewId, TemplateItemId, Status, Comments, ModifiedByEmail, ModifiedDate)
          VALUES (@reviewId, @templateItemId, @status, @comments, @userEmail, GETDATE())
        `);
    }

    const updated = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .input('templateItemId', sql.Int, templateItemId)
      .query(`
        SELECT r.Id AS ResponseId, r.Status, r.Comments, r.ModifiedByEmail, r.ModifiedDate
        FROM dbo.DesignReviewChecklistResponses r
        WHERE r.DesignReviewId = @reviewId AND r.TemplateItemId = @templateItemId
      `);

    const row = updated.recordset[0] || {};
    const response = {
      responseId: row.ResponseId,
      status: row.Status ?? 1,
      comments: row.Comments || '',
      modifiedByEmail: row.ModifiedByEmail,
      modifiedDate: row.ModifiedDate,
    };

    // Auto-create issue on Fail; remove linked issues when moved back to Pass/N/A.
    if (statusNum === 0) {
      const issue = await autoCreateIssueOnFail(pool, parseInt(reviewId), `template:${templateItemId}`, itemText, comments);
      if (issue) response.createdIssue = { id: issue.Id, issueNumber: issue.IssueNumber };
    } else {
      const removed = await cleanupChecklistIssuesOnNonFail(pool, parseInt(reviewId), `template:${templateItemId}`);
      if (removed.length > 0) {
        response.clearedIssues = removed.map(r => ({ id: r.Id, issueNumber: r.IssueNumber }));
      }
    }

    res.json(response);
  } catch (err) {
    console.error('PUT /api/design-review-checklist-responses item error:', err);
    res.status(500).json({ error: 'Failed to update checklist item' });
  }
});

// POST add custom checklist item
router.post('/by-review/:reviewId/custom-items', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const { reviewId } = req.params;
    const { itemText, itemNumber } = req.body;
    const userEmail = getUserEmail(req);

    const review = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query('SELECT DesignReviewChecklistTemplateId FROM dbo.DesignReviews WHERE Id = @reviewId');

    if (review.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review not found' });
    }

    const maxSort = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query('SELECT ISNULL(MAX(SortOrder), 0) AS mx FROM dbo.DesignReviewChecklistCustomItems WHERE DesignReviewId = @reviewId');
    const sortOrder = (maxSort.recordset[0].mx || 0) + 1;

    const text = (itemText || '').toString().trim() || 'New item';
    const num = (itemNumber || '').toString().trim() || null;
    const category = (req.body.category != null ? String(req.body.category).trim() : '') || null;

    const result = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .input('itemText', sql.NVarChar(1000), text)
      .input('itemNumber', sql.NVarChar(50), num)
      .input('category', sql.NVarChar(200), category)
      .input('sortOrder', sql.Int, sortOrder)
      .input('userEmail', sql.NVarChar(256), userEmail)
      .query(`
        INSERT INTO dbo.DesignReviewChecklistCustomItems (DesignReviewId, ItemNumber, ItemText, Category, SortOrder, Status, ModifiedByEmail, ModifiedDate)
        OUTPUT INSERTED.*
        VALUES (@reviewId, @itemNumber, @itemText, @category, @sortOrder, NULL, @userEmail, GETDATE())
      `);

    const row = result.recordset[0];
    res.status(201).json({
      customItemId: row.Id,
      itemNumber: row.ItemNumber,
      itemText: row.ItemText,
      category: row.Category != null ? String(row.Category).trim() : '',
      sortOrder: row.SortOrder,
      status: row.Status != null ? row.Status : null,
      comments: '',
      modifiedByEmail: row.ModifiedByEmail,
      modifiedDate: row.ModifiedDate,
      isCustom: true,
    });
  } catch (err) {
    console.error('POST custom-items error:', err);
    res.status(500).json({ error: err.message });
  }
});

// PUT update custom checklist item
router.put('/by-review/:reviewId/custom-items/:id', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const { reviewId, id } = req.params;
    const { status: statusVal, comments, itemText, category } = req.body;
    const userEmail = getUserEmail(req);

    const updates = [];
    const request = pool.request()
      .input('reviewId', sql.Int, reviewId)
      .input('id', sql.Int, id)
      .input('userEmail', sql.NVarChar(256), userEmail);

    let statusNum;
    if (statusVal !== undefined) {
      statusNum = parseStatus(statusVal);
      updates.push('Status = @status');
      request.input('status', sql.TinyInt, statusNum);
    }
    if (comments !== undefined) {
      updates.push('Comments = @comments');
      request.input('comments', sql.NVarChar(sql.MAX), comments != null ? String(comments) : null);
    }
    if (itemText !== undefined) {
      updates.push('ItemText = @itemText');
      request.input('itemText', sql.NVarChar(1000), (itemText || '').toString().trim() || 'New item');
    }
    if (category !== undefined) {
      updates.push('Category = @category');
      request.input('category', sql.NVarChar(200), (category != null ? String(category).trim() : '') || null);
    }
    updates.push('ModifiedByEmail = @userEmail', 'ModifiedDate = GETDATE()');

    await request.query(`
      UPDATE dbo.DesignReviewChecklistCustomItems
      SET ${updates.join(', ')}
      WHERE DesignReviewId = @reviewId AND Id = @id
    `);

    const updated = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .input('id', sql.Int, id)
      .query('SELECT Id, ItemNumber, ItemText, Category, SortOrder, Status, Comments, ModifiedByEmail, ModifiedDate FROM dbo.DesignReviewChecklistCustomItems WHERE DesignReviewId = @reviewId AND Id = @id');

    if (updated.recordset.length === 0) {
      return res.status(404).json({ error: 'Custom item not found' });
    }

    const row = updated.recordset[0];
    const response = {
      customItemId: row.Id,
      status: row.Status != null ? row.Status : null,
      comments: row.Comments || '',
      modifiedByEmail: row.ModifiedByEmail,
      modifiedDate: row.ModifiedDate,
    };

    // Auto-create issue on Fail; remove linked issues when moved back to Pass/N/A.
    if (statusNum === 0) {
      const issue = await autoCreateIssueOnFail(pool, parseInt(reviewId), `custom:${id}`, row.ItemText, row.Comments);
      if (issue) response.createdIssue = { id: issue.Id, issueNumber: issue.IssueNumber };
    } else if (statusVal !== undefined) {
      const removed = await cleanupChecklistIssuesOnNonFail(pool, parseInt(reviewId), `custom:${id}`);
      if (removed.length > 0) {
        response.clearedIssues = removed.map(r => ({ id: r.Id, issueNumber: r.IssueNumber }));
      }
    }

    res.json(response);
  } catch (err) {
    console.error('PUT custom-items error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST clear all checklist data and unassign template for a review
router.post('/by-review/:reviewId/clear', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const { reviewId } = req.params;

    const review = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query('SELECT Id FROM dbo.DesignReviews WHERE Id = @reviewId');

    if (review.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review not found' });
    }

    await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query('DELETE FROM dbo.DesignReviewChecklistResponses WHERE DesignReviewId = @reviewId');

    await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query('DELETE FROM dbo.DesignReviewChecklistCustomItems WHERE DesignReviewId = @reviewId');

    await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query('UPDATE dbo.DesignReviews SET DesignReviewChecklistTemplateId = NULL WHERE Id = @reviewId');

    res.json({ success: true });
  } catch (err) {
    console.error('POST /by-review/:id/clear error:', err);
    res.status(500).json({ error: 'Failed to clear checklist' });
  }
});

// DELETE custom checklist item
router.delete('/by-review/:reviewId/custom-items/:id', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const { reviewId, id } = req.params;

    const result = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .input('id', sql.Int, id)
      .query('DELETE FROM dbo.DesignReviewChecklistCustomItems OUTPUT DELETED.Id WHERE DesignReviewId = @reviewId AND Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Custom item not found' });
    }

    res.json({ success: true });
  } catch (err) {
    console.error('DELETE custom-items error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
