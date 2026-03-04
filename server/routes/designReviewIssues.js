const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');
const designReviewsRouter = require('./designReviews');

async function notifyAndCreateTaskForIssueAssignee(pool, issueId) {
  try {
    const ctx = await pool.request()
      .input('id', sql.Int, issueId)
      .query(`
        SELECT dri.Id, dri.DesignReviewId, dri.IssueNumber, dri.Description, dri.DueDate, dri.Status,
               dri.ResponsibleId, m.AzureAdOid,
               dr.ProjectId, dr.ReviewNumber, dr.Title
        FROM dbo.DesignReviewIssues dri
        JOIN dbo.DesignReviews dr ON dr.Id = dri.DesignReviewId
        LEFT JOIN dbo.Members m ON m.Id = dri.ResponsibleId
        WHERE dri.Id = @id
      `);
    if (ctx.recordset.length === 0) return;
    const issue = ctx.recordset[0];
    if (!issue.ResponsibleId || issue.Status !== 'Open') return;

    const aiTable = await pool.request().query("SELECT OBJECT_ID('dbo.UserActionItems') AS tid");
    const hasActionItems = !!aiTable.recordset[0]?.tid;
    let existingOpen = { recordset: [] };
    if (hasActionItems) {
      // Keep only one open issue-closing task per assignee for this issue.
      await pool.request()
        .input('entityId', sql.Int, issue.Id)
        .input('assigneeId', sql.Int, issue.ResponsibleId)
        .query(`
          UPDATE dbo.UserActionItems
          SET Status = 'Completed', CompletedDate = GETDATE(), ModifiedDate = GETDATE()
          WHERE EntityType = 'DesignReviewIssue'
            AND EntityId = @entityId
            AND Status = 'Open'
            AND (AssigneeMemberId IS NULL OR AssigneeMemberId <> @assigneeId)
        `);

      existingOpen = await pool.request()
        .input('entityId', sql.Int, issue.Id)
        .input('assigneeId', sql.Int, issue.ResponsibleId)
        .query(`
          SELECT TOP 1 Id
          FROM dbo.UserActionItems
          WHERE EntityType = 'DesignReviewIssue'
            AND EntityId = @entityId
            AND AssigneeMemberId = @assigneeId
            AND Status = 'Open'
        `);
    }

    const title = `Issue #${issue.IssueNumber} assigned: ${issue.ReviewNumber}`;
    const desc = issue.Description || `Close issue #${issue.IssueNumber} for ${issue.ReviewNumber}.`;
    const actionUrl = `/design-reviews?reviewId=${issue.DesignReviewId}&tab=issues`;

    await designReviewsRouter.createReviewNotification(pool, {
      recipientMemberId: issue.ResponsibleId,
      recipientOid: issue.AzureAdOid || null,
      projectId: issue.ProjectId,
      type: 'IssueAssigned',
      entityType: 'DesignReviewIssue',
      entityId: issue.Id,
      title,
      message: `You have been assigned issue #${issue.IssueNumber} in design review ${issue.ReviewNumber} - ${issue.Title || ''}`.trim(),
      actionUrl,
    });

    if (hasActionItems && existingOpen.recordset.length === 0) {
      await designReviewsRouter.createReviewActionItem(pool, {
        assigneeMemberId: issue.ResponsibleId,
        assigneeOid: issue.AzureAdOid || null,
        projectId: issue.ProjectId,
        entityType: 'DesignReviewIssue',
        entityId: issue.Id,
        actionType: 'CloseIssue',
        title,
        description: desc,
        dueDate: issue.DueDate || null,
        priority: 'Normal',
      });
    }
  } catch (err) {
    console.error('notifyAndCreateTaskForIssueAssignee error:', err);
  }
}

// GET all issues for a review (with responsible member name)
router.get('/by-review/:reviewId', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('reviewId', sql.Int, req.params.reviewId)
      .query(`
        SELECT dri.*, m.DisplayName AS ResponsibleName, m.Email AS ResponsibleEmail
        FROM dbo.DesignReviewIssues dri
        LEFT JOIN dbo.Members m ON dri.ResponsibleId = m.Id
        WHERE dri.DesignReviewId = @reviewId
        ORDER BY dri.IssueNumber
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/design-review-issues/by-review error:', err);
    res.status(500).json({ error: 'Failed to fetch review issues' });
  }
});

// POST add issue (auto IssueNumber = max+1)
router.post('/', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    const { DesignReviewId, Description, ResponsibleId, DueDate, Remarks, Status } = req.body;

    if (!DesignReviewId) {
      return res.status(400).json({ error: 'DesignReviewId is required' });
    }

    const nextNum = await pool.request()
      .input('reviewId', sql.Int, DesignReviewId)
      .query('SELECT ISNULL(MAX(IssueNumber), 0) + 1 AS NextNum FROM dbo.DesignReviewIssues WHERE DesignReviewId = @reviewId');

    const issueNumber = nextNum.recordset[0].NextNum;
    const statusVal = (Status === 'Closed' ? 'Closed' : 'Open') || 'Open';

    const result = await pool.request()
      .input('DesignReviewId', sql.Int, DesignReviewId)
      .input('IssueNumber', sql.Int, issueNumber)
      .input('Description', sql.NVarChar(sql.MAX), Description || null)
      .input('ResponsibleId', sql.Int, ResponsibleId || null)
      .input('DueDate', sql.Date, DueDate || null)
      .input('Remarks', sql.NVarChar(sql.MAX), Remarks || null)
      .input('Status', sql.NVarChar(20), statusVal)
      .query(`
        INSERT INTO dbo.DesignReviewIssues (DesignReviewId, IssueNumber, Description, ResponsibleId, DueDate, Remarks, Status)
        OUTPUT INSERTED.*
        VALUES (@DesignReviewId, @IssueNumber, @Description, @ResponsibleId, @DueDate, @Remarks, @Status)
      `);

    const row = result.recordset[0];
    await notifyAndCreateTaskForIssueAssignee(pool, row.Id);
    const withMember = await pool.request()
      .input('id', sql.Int, row.Id)
      .query(`
        SELECT dri.*, m.DisplayName AS ResponsibleName, m.Email AS ResponsibleEmail
        FROM dbo.DesignReviewIssues dri
        LEFT JOIN dbo.Members m ON dri.ResponsibleId = m.Id
        WHERE dri.Id = @id
      `);
    res.status(201).json(withMember.recordset[0]);
  } catch (err) {
    console.error('POST /api/design-review-issues error:', err);
    res.status(500).json({ error: err.message || 'Failed to add issue' });
  }
});

// PUT update issue
router.put('/:id', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    const { Description, ResponsibleId, DueDate, Remarks, Status } = req.body;
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid issue id' });

    const statusVal = (Status === 'Closed' || Status === 'Open') ? Status : 'Open';

    const existing = await pool.request()
      .input('id', sql.Int, id)
      .query('SELECT Id, ResponsibleId, Status FROM dbo.DesignReviewIssues WHERE Id = @id');
    if (existing.recordset.length === 0) return res.status(404).json({ error: 'Issue not found' });
    const prev = existing.recordset[0];

    await pool.request()
      .input('id', sql.Int, id)
      .input('Description', sql.NVarChar(sql.MAX), Description == null ? '' : Description)
      .input('ResponsibleId', sql.Int, ResponsibleId == null || ResponsibleId === '' ? null : ResponsibleId)
      .input('DueDate', sql.Date, DueDate || null)
      .input('Remarks', sql.NVarChar(sql.MAX), Remarks == null ? '' : Remarks)
      .input('Status', sql.NVarChar(20), statusVal)
      .query(`
        UPDATE dbo.DesignReviewIssues
        SET Description = @Description,
            ResponsibleId = @ResponsibleId,
            DueDate = @DueDate,
            Remarks = @Remarks,
            Status = @Status,
            ModifiedDate = GETDATE()
        WHERE Id = @id
      `);

    const updated = await pool.request()
      .input('id', sql.Int, id)
      .query(`
        SELECT dri.*, m.DisplayName AS ResponsibleName, m.Email AS ResponsibleEmail
        FROM dbo.DesignReviewIssues dri
        LEFT JOIN dbo.Members m ON dri.ResponsibleId = m.Id
        WHERE dri.Id = @id
      `);
    if (updated.recordset.length === 0) return res.status(404).json({ error: 'Issue not found' });

    const now = updated.recordset[0];
    const assignmentChanged = (prev.ResponsibleId || null) !== (now.ResponsibleId || null);
    const reopenedWithAssignee = prev.Status === 'Closed' && now.Status === 'Open' && !!now.ResponsibleId;
    if (assignmentChanged || reopenedWithAssignee) {
      await notifyAndCreateTaskForIssueAssignee(pool, now.Id);
    }

    if (now.Status === 'Closed') {
      const aiTable = await pool.request().query("SELECT OBJECT_ID('dbo.UserActionItems') AS tid");
      if (aiTable.recordset[0]?.tid) {
      await pool.request()
        .input('entityId', sql.Int, now.Id)
        .query(`
          UPDATE dbo.UserActionItems
          SET Status = 'Completed', CompletedDate = GETDATE(), ModifiedDate = GETDATE()
          WHERE EntityType = 'DesignReviewIssue'
            AND EntityId = @entityId
            AND Status = 'Open'
        `);
      }
    }
    res.json(now);
  } catch (err) {
    console.error('PUT /api/design-review-issues/:id error:', err);
    res.status(500).json({ error: err.message || 'Failed to update issue' });
  }
});

// DELETE issue (renumber remaining optional: frontend can show by order)
router.delete('/:id', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid issue id' });

    const r = await pool.request().input('id', sql.Int, id).query('DELETE FROM dbo.DesignReviewIssues WHERE Id = @id');
    if (r.rowsAffected[0] === 0) return res.status(404).json({ error: 'Issue not found' });
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/design-review-issues/:id error:', err);
    res.status(500).json({ error: err.message || 'Failed to delete issue' });
  }
});

module.exports = router;
