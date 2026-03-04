const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

function getOid(req) {
  return req.user && req.user.oid;
}

async function getCurrentMemberId(pool, oid, email) {
  if (oid) {
    const r = await pool.request()
      .input('oid', sql.NVarChar(100), oid)
      .query('SELECT Id FROM dbo.Members WHERE AzureAdOid = @oid');
    if (r.recordset.length > 0) return r.recordset[0].Id;
  }
  if (email) {
    const r = await pool.request()
      .input('email', sql.NVarChar(200), email)
      .query('SELECT Id FROM dbo.Members WHERE Email = @email');
    if (r.recordset.length > 0) return r.recordset[0].Id;
  }
  return null;
}

// GET all comments for a review
router.get('/by-review/:reviewId', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('reviewId', sql.Int, req.params.reviewId)
      .query(`
        SELECT drc.*, m.DisplayName, m.Email
        FROM dbo.DesignReviewComments drc
        JOIN dbo.Members m ON drc.MemberId = m.Id
        WHERE drc.DesignReviewId = @reviewId
        ORDER BY drc.CreatedDate
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/design-review-comments/by-review/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch review comments' });
  }
});

// GET comments for a specific document in a review
router.get('/by-document/:reviewId/:drDocId', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('reviewId', sql.Int, req.params.reviewId)
      .input('drDocId', sql.Int, req.params.drDocId)
      .query(`
        SELECT drc.*, m.DisplayName, m.Email
        FROM dbo.DesignReviewComments drc
        JOIN dbo.Members m ON drc.MemberId = m.Id
        WHERE drc.DesignReviewId = @reviewId AND drc.DesignReviewDocumentId = @drDocId
        ORDER BY drc.CreatedDate
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/design-review-comments/by-document error:', err);
    res.status(500).json({ error: 'Failed to fetch document comments' });
  }
});

// POST add comment
router.post('/', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const { DesignReviewId, DesignReviewDocumentId, CommentText } = req.body;

    if (!DesignReviewId || !CommentText) {
      return res.status(400).json({ error: 'DesignReviewId and CommentText are required' });
    }

    const memberId = await getCurrentMemberId(pool, getOid(req), getUsername(req));
    if (!memberId) {
      return res.status(403).json({ error: 'Could not resolve current user' });
    }

    const result = await pool.request()
      .input('DesignReviewId', sql.Int, DesignReviewId)
      .input('DesignReviewDocumentId', sql.Int, DesignReviewDocumentId || null)
      .input('MemberId', sql.Int, memberId)
      .input('CommentText', sql.NVarChar(sql.MAX), CommentText)
      .query(`
        INSERT INTO dbo.DesignReviewComments (DesignReviewId, DesignReviewDocumentId, MemberId, CommentText)
        OUTPUT INSERTED.*
        VALUES (@DesignReviewId, @DesignReviewDocumentId, @MemberId, @CommentText)
      `);

    // Fetch with member info
    const comment = await pool.request()
      .input('id', sql.Int, result.recordset[0].Id)
      .query(`
        SELECT drc.*, m.DisplayName, m.Email
        FROM dbo.DesignReviewComments drc
        JOIN dbo.Members m ON drc.MemberId = m.Id
        WHERE drc.Id = @id
      `);

    res.status(201).json(comment.recordset[0]);
  } catch (err) {
    console.error('POST /api/design-review-comments error:', err);
    res.status(500).json({ error: 'Failed to add comment' });
  }
});

// PUT edit own comment
router.put('/:id', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const { CommentText } = req.body;

    if (!CommentText) {
      return res.status(400).json({ error: 'CommentText is required' });
    }

    const memberId = await getCurrentMemberId(pool, getOid(req), getUsername(req));

    const existing = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT MemberId FROM dbo.DesignReviewComments WHERE Id = @id');

    if (existing.recordset.length === 0) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    if (existing.recordset[0].MemberId !== memberId) {
      return res.status(403).json({ error: 'You can only edit your own comments' });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('CommentText', sql.NVarChar(sql.MAX), CommentText)
      .query(`
        UPDATE dbo.DesignReviewComments
        SET CommentText = @CommentText, ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/design-review-comments/:id error:', err);
    res.status(500).json({ error: 'Failed to update comment' });
  }
});

// DELETE own comment
router.delete('/:id', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const memberId = await getCurrentMemberId(pool, getOid(req), getUsername(req));

    const existing = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT MemberId FROM dbo.DesignReviewComments WHERE Id = @id');

    if (existing.recordset.length === 0) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    if (existing.recordset[0].MemberId !== memberId) {
      return res.status(403).json({ error: 'You can only delete your own comments' });
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.DesignReviewComments WHERE Id = @id');

    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/design-review-comments/:id error:', err);
    res.status(500).json({ error: 'Failed to delete comment' });
  }
});

module.exports = router;
