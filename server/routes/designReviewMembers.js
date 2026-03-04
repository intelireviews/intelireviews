const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');
const graph = require('../graph');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

const APP_BASE_URL = process.env.MSAL_REDIRECT_URI || 'https://inteliplanning.azurewebsites.net';
const EMAIL_SENDER = process.env.INVITE_SENDER_EMAIL || 'admin@intelireviews.com';

async function createNotification(pool, { recipientMemberId, recipientOid, projectId, type, entityType, entityId, title, message }) {
  try {
    const notifExists = await pool.request().query("SELECT OBJECT_ID('dbo.Notifications') AS tid");
    if (!notifExists.recordset[0].tid) return;

    await pool.request()
      .input('recipientMemberId', sql.Int, recipientMemberId)
      .input('recipientOid', sql.NVarChar(100), recipientOid || null)
      .input('projectId', sql.Int, projectId || null)
      .input('type', sql.NVarChar(50), type)
      .input('entityType', sql.NVarChar(50), entityType || null)
      .input('entityId', sql.Int, entityId || null)
      .input('title', sql.NVarChar(500), title)
      .input('message', sql.NVarChar(sql.MAX), message || null)
      .query(`
        INSERT INTO dbo.Notifications
          (RecipientMemberId, RecipientOid, ProjectId, NotificationType, EntityType, EntityId, Title, Message)
        VALUES
          (@recipientMemberId, @recipientOid, @projectId, @type, @entityType, @entityId, @title, @message)
      `);

    if (graph.isGraphConfigured()) {
      (async () => {
        try {
          const r = await pool.request()
            .input('mid', sql.Int, recipientMemberId)
            .query(`SELECT m.Email, COALESCE(s.EmailNotificationsEnabled, 1) AS EmailEnabled
                    FROM dbo.Members m LEFT JOIN dbo.MemberSettings s ON s.MemberId = m.Id
                    WHERE m.Id = @mid`);
          if (r.recordset.length === 0 || !r.recordset[0].EmailEnabled || !r.recordset[0].Email) return;

          const htmlBody = `
            <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;">
              <h2 style="color:#1a73e8;margin-bottom:16px;">${title}</h2>
              ${(message || '').split('\n').filter(Boolean).map(l => `<p style="font-size:14px;color:#333;line-height:1.6;margin:4px 0;">${l}</p>`).join('')}
              <hr style="border:none;border-top:1px solid #eee;margin:24px 0;" />
              <p style="font-size:11px;color:#999;">This is an automated notification from InteliPlanning.</p>
            </div>`;
          await graph.sendMail(EMAIL_SENDER, r.recordset[0].Email, title, htmlBody);
        } catch (e) {
          console.error('Design review member email failed:', e.message);
        }
      })();
    }
  } catch (err) {
    console.error('createNotification (designReviewMembers) error:', err);
  }
}

// GET reviewers for a review
router.get('/by-review/:reviewId', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('reviewId', sql.Int, req.params.reviewId)
      .query(`
        SELECT drm.*, m.DisplayName, m.Email
        FROM dbo.DesignReviewMembers drm
        JOIN dbo.Members m ON drm.MemberId = m.Id
        WHERE drm.DesignReviewId = @reviewId
        ORDER BY drm.CreatedDate
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/design-review-members/by-review/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch review members' });
  }
});

// POST add reviewer (must be project member)
router.post('/', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    const { DesignReviewId, MemberId } = req.body;

    if (!DesignReviewId || !MemberId) {
      return res.status(400).json({ error: 'DesignReviewId and MemberId are required' });
    }

    const review = await pool.request()
      .input('reviewId', sql.Int, DesignReviewId)
      .query('SELECT Id, ProjectId, Status FROM dbo.DesignReviews WHERE Id = @reviewId');

    if (review.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review not found' });
    }

    const dr = review.recordset[0];
    if (dr.Status === 'Closed' || dr.Status === 'Cancelled') {
      return res.status(400).json({ error: 'Cannot add reviewers to a closed or cancelled review' });
    }

    // Verify member is on the project
    const pmCheck = await pool.request()
      .input('memberId', sql.Int, MemberId)
      .input('projectId', sql.Int, dr.ProjectId)
      .query('SELECT 1 FROM dbo.ProjectMembers WHERE MemberId = @memberId AND ProjectId = @projectId');

    if (pmCheck.recordset.length === 0) {
      return res.status(400).json({ error: 'Member must be assigned to the project before being added as a reviewer' });
    }

    // Check for duplicate
    const existing = await pool.request()
      .input('DesignReviewId', sql.Int, DesignReviewId)
      .input('MemberId', sql.Int, MemberId)
      .query('SELECT Id FROM dbo.DesignReviewMembers WHERE DesignReviewId = @DesignReviewId AND MemberId = @MemberId');

    if (existing.recordset.length > 0) {
      return res.status(400).json({ error: 'This member is already a reviewer for this review' });
    }

    const initialStatus = dr.Status === 'In Review' ? 'In Review' : 'Pending';

    const result = await pool.request()
      .input('DesignReviewId', sql.Int, DesignReviewId)
      .input('MemberId', sql.Int, MemberId)
      .input('Status', sql.NVarChar(50), initialStatus)
      .query(`
        INSERT INTO dbo.DesignReviewMembers (DesignReviewId, MemberId, Status)
        OUTPUT INSERTED.*
        VALUES (@DesignReviewId, @MemberId, @Status)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/design-review-members error:', err);
    res.status(500).json({ error: 'Failed to add reviewer' });
  }
});

// DELETE remove reviewer
router.delete('/:id', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();

    const record = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT drm.Id, drm.DesignReviewId, dr.Status
        FROM dbo.DesignReviewMembers drm
        JOIN dbo.DesignReviews dr ON drm.DesignReviewId = dr.Id
        WHERE drm.Id = @id
      `);

    if (record.recordset.length === 0) {
      return res.status(404).json({ error: 'Reviewer not found' });
    }

    if (record.recordset[0].Status === 'Closed' || record.recordset[0].Status === 'Cancelled') {
      return res.status(400).json({ error: 'Cannot modify a closed or cancelled review' });
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.DesignReviewMembers WHERE Id = @id');

    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/design-review-members/:id error:', err);
    res.status(500).json({ error: 'Failed to remove reviewer' });
  }
});

// POST mark review as complete for a reviewer
router.post('/:id/complete', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const { Comments } = req.body;

    const record = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT drm.*, dr.Id AS ReviewId, dr.Status AS ReviewStatus, dr.ProjectId,
               dr.ReviewNumber, dr.Title AS ReviewTitle, dr.CreatedBy AS ReviewCreatedBy
        FROM dbo.DesignReviewMembers drm
        JOIN dbo.DesignReviews dr ON drm.DesignReviewId = dr.Id
        WHERE drm.Id = @id
      `);

    if (record.recordset.length === 0) {
      return res.status(404).json({ error: 'Reviewer record not found' });
    }

    const row = record.recordset[0];

    if (row.ReviewStatus !== 'In Review') {
      return res.status(400).json({ error: 'Review is not currently in review' });
    }

    if (row.Status === 'Completed') {
      return res.status(400).json({ error: 'Review already marked as complete' });
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('Comments', sql.NVarChar(sql.MAX), Comments || null)
      .query("UPDATE dbo.DesignReviewMembers SET Status = 'Completed', CompletedDate = GETDATE(), Comments = @Comments WHERE Id = @id");

    // Complete the action item for this reviewer
    await pool.request()
      .input('memberId', sql.Int, row.MemberId)
      .input('entityId', sql.Int, row.ReviewId)
      .query("UPDATE dbo.UserActionItems SET Status = 'Completed', CompletedDate = GETDATE(), ModifiedDate = GETDATE() WHERE EntityType = 'DesignReview' AND EntityId = @entityId AND AssigneeMemberId = @memberId AND Status = 'Open'");

    // Notify review creator
    const creatorResult = await pool.request()
      .input('username', sql.NVarChar(100), row.ReviewCreatedBy)
      .query('SELECT Id, AzureAdOid FROM dbo.Members WHERE Email = @username OR DisplayName = @username');

    const reviewerName = await pool.request()
      .input('mid', sql.Int, row.MemberId)
      .query('SELECT DisplayName FROM dbo.Members WHERE Id = @mid');

    const rName = reviewerName.recordset.length > 0 ? reviewerName.recordset[0].DisplayName : 'A reviewer';

    if (creatorResult.recordset.length > 0) {
      const creator = creatorResult.recordset[0];
      await createNotification(pool, {
        recipientMemberId: creator.Id,
        recipientOid: creator.AzureAdOid,
        projectId: row.ProjectId,
        type: 'ReviewCompleted',
        entityType: 'DesignReview',
        entityId: row.ReviewId,
        title: `Reviewer completed: ${row.ReviewNumber} - ${row.ReviewTitle}`,
        message: `${rName} has completed their review for ${row.ReviewNumber}.`,
      });
    }

    // Check if all reviewers are complete -> auto-close
    const remaining = await pool.request()
      .input('reviewId', sql.Int, row.ReviewId)
      .query("SELECT COUNT(*) as cnt FROM dbo.DesignReviewMembers WHERE DesignReviewId = @reviewId AND Status != 'Completed'");

    if (remaining.recordset[0].cnt === 0) {
      await pool.request()
        .input('reviewId', sql.Int, row.ReviewId)
        .query("UPDATE dbo.DesignReviews SET Status = 'Closed', ClosedBy = 'system (auto-close)', ClosedDate = GETDATE(), ModifiedBy = 'system', ModifiedDate = GETDATE() WHERE Id = @reviewId");

      // Dismiss any remaining open action items
      await pool.request()
        .input('entityId', sql.Int, row.ReviewId)
        .query("UPDATE dbo.UserActionItems SET Status = 'Completed', CompletedDate = GETDATE(), ModifiedDate = GETDATE() WHERE EntityType = 'DesignReview' AND EntityId = @entityId AND Status = 'Open'");

      // Notify all reviewers that review is auto-closed
      const allMembers = await pool.request()
        .input('reviewId', sql.Int, row.ReviewId)
        .query(`
          SELECT drm.MemberId, m.AzureAdOid
          FROM dbo.DesignReviewMembers drm
          JOIN dbo.Members m ON drm.MemberId = m.Id
          WHERE drm.DesignReviewId = @reviewId
        `);

      for (const member of allMembers.recordset) {
        await createNotification(pool, {
          recipientMemberId: member.MemberId,
          recipientOid: member.AzureAdOid,
          projectId: row.ProjectId,
          type: 'ReviewClosed',
          entityType: 'DesignReview',
          entityId: row.ReviewId,
          title: `Design review closed: ${row.ReviewNumber} - ${row.ReviewTitle}`,
          message: `All reviewers have completed their review. ${row.ReviewNumber} is now closed.`,
        });
      }

      return res.json({ success: true, reviewAutoClose: true, newReviewStatus: 'Closed' });
    }

    res.json({ success: true, reviewAutoClose: false });
  } catch (err) {
    console.error('POST /api/design-review-members/:id/complete error:', err);
    res.status(500).json({ error: 'Failed to mark review as complete' });
  }
});

module.exports = router;
