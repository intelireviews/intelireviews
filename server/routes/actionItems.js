const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');

function getOid(req) {
  return req.user && req.user.oid;
}

async function getCurrentMemberId(pool, oid) {
  if (!oid) return null;
  const r = await pool.request()
    .input('oid', sql.NVarChar(100), oid)
    .query('SELECT Id FROM dbo.Members WHERE AzureAdOid = @oid');
  return r.recordset.length > 0 ? r.recordset[0].Id : null;
}

// GET /api/action-items
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    const oid = getOid(req);
    const memberId = await getCurrentMemberId(pool, oid);

    const tableCheck = await pool.request().query("SELECT OBJECT_ID('dbo.UserActionItems') AS tid");
    if (!tableCheck.recordset[0].tid) return res.json([]);

    const { status, projectId, entityType } = req.query;
    let query = 'SELECT * FROM dbo.UserActionItems WHERE 1=1';
    const request = pool.request();

    if (memberId) {
      query += ' AND AssigneeMemberId = @memberId';
      request.input('memberId', sql.Int, memberId);
    } else if (oid) {
      query += ' AND AssigneeOid = @oid';
      request.input('oid', sql.NVarChar(100), oid);
    } else {
      return res.json([]);
    }

    if (status) {
      query += ' AND Status = @status';
      request.input('status', sql.NVarChar(50), status);
    }
    if (projectId) {
      query += ' AND ProjectId = @projectId';
      request.input('projectId', sql.Int, parseInt(projectId, 10));
    }
    if (entityType) {
      query += ' AND EntityType = @entityType';
      request.input('entityType', sql.NVarChar(50), entityType);
    }

    query += ' ORDER BY CASE Priority WHEN \'Urgent\' THEN 0 WHEN \'High\' THEN 1 WHEN \'Normal\' THEN 2 WHEN \'Low\' THEN 3 ELSE 4 END, DueDate ASC, CreatedDate DESC';

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/action-items error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/action-items/count
router.get('/count', async (req, res) => {
  try {
    const pool = await getPool();
    const oid = getOid(req);
    const memberId = await getCurrentMemberId(pool, oid);

    const tableCheck = await pool.request().query("SELECT OBJECT_ID('dbo.UserActionItems') AS tid");
    if (!tableCheck.recordset[0].tid) return res.json({ open: 0 });

    const request = pool.request();
    let query = "SELECT COUNT(*) AS [open] FROM dbo.UserActionItems WHERE Status = 'Open'";
    if (memberId) {
      query += ' AND AssigneeMemberId = @memberId';
      request.input('memberId', sql.Int, memberId);
    } else if (oid) {
      query += ' AND AssigneeOid = @oid';
      request.input('oid', sql.NVarChar(100), oid);
    } else {
      return res.json({ open: 0 });
    }

    const result = await request.query(query);
    res.json({ open: result.recordset[0].open });
  } catch (err) {
    console.error('GET /api/action-items/count error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/action-items/entity-types (must be before /:id/dismiss)
router.get('/entity-types', async (req, res) => {
  try {
    const pool = await getPool();
    const oid = getOid(req);
    const memberId = await getCurrentMemberId(pool, oid);

    const tableCheck = await pool.request().query("SELECT OBJECT_ID('dbo.UserActionItems') AS tid");
    if (!tableCheck.recordset[0].tid) return res.json([]);

    const request = pool.request();
    let query = 'SELECT DISTINCT EntityType FROM dbo.UserActionItems WHERE EntityType IS NOT NULL';

    if (memberId) {
      query += ' AND AssigneeMemberId = @memberId';
      request.input('memberId', sql.Int, memberId);
    } else if (oid) {
      query += ' AND AssigneeOid = @oid';
      request.input('oid', sql.NVarChar(100), oid);
    } else {
      return res.json([]);
    }

    query += ' ORDER BY EntityType';
    const result = await request.query(query);
    res.json(result.recordset.map(r => r.EntityType));
  } catch (err) {
    console.error('GET /api/action-items/entity-types error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/action-items/bulk-dismiss - Dismiss multiple action items by ID
router.post('/bulk-dismiss', async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'ids must be a non-empty array' });
    }
    const safeIds = ids.filter(id => Number.isInteger(Number(id)) && id > 0);
    if (safeIds.length === 0) {
      return res.status(400).json({ error: 'No valid action item IDs provided' });
    }

    const pool = await getPool();
    const oid = getOid(req);
    const memberId = await getCurrentMemberId(pool, oid);

    const tableCheck = await pool.request().query("SELECT OBJECT_ID('dbo.UserActionItems') AS tid");
    if (!tableCheck.recordset[0].tid) return res.json({ success: true, dismissedCount: 0 });

    const request = pool.request();
    const placeholders = safeIds.map((_, i) => `@id${i}`).join(', ');
    safeIds.forEach((id, i) => {
      request.input(`id${i}`, sql.Int, id);
    });

    let query = `UPDATE dbo.UserActionItems SET Status = 'Dismissed', ModifiedDate = GETDATE() WHERE Id IN (${placeholders})`;
    if (memberId) {
      query += ' AND AssigneeMemberId = @memberId';
      request.input('memberId', sql.Int, memberId);
    } else if (oid) {
      query += ' AND AssigneeOid = @oid';
      request.input('oid', sql.NVarChar(100), oid);
    } else {
      return res.json({ success: true, dismissedCount: 0 });
    }

    const result = await request.query(query);
    const dismissedCount = result.rowsAffected[0] || 0;
    res.json({ success: true, dismissedCount });
  } catch (err) {
    console.error('POST /api/action-items/bulk-dismiss error:', err);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/action-items/:id/dismiss
router.put('/:id/dismiss', async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request()
      .input('id', sql.Int, parseInt(req.params.id, 10))
      .query("UPDATE dbo.UserActionItems SET Status = 'Dismissed', ModifiedDate = GETDATE() WHERE Id = @id");
    res.json({ success: true });
  } catch (err) {
    console.error('PUT /api/action-items/:id/dismiss error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
