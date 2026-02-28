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

// GET /api/notifications
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    const oid = getOid(req);
    const memberId = await getCurrentMemberId(pool, oid);

    const tableCheck = await pool.request().query("SELECT OBJECT_ID('dbo.Notifications') AS tid");
    if (!tableCheck.recordset[0].tid) return res.json([]);

    const { unreadOnly, limit } = req.query;
    let query = 'SELECT * FROM dbo.Notifications WHERE 1=1';
    const request = pool.request();

    if (memberId) {
      query += ' AND RecipientMemberId = @memberId';
      request.input('memberId', sql.Int, memberId);
    } else if (oid) {
      query += ' AND RecipientOid = @oid';
      request.input('oid', sql.NVarChar(100), oid);
    } else {
      return res.json([]);
    }

    if (unreadOnly === 'true') {
      query += ' AND IsRead = 0';
    }
    query += ' ORDER BY CreatedDate DESC';
    if (limit) {
      query += ` OFFSET 0 ROWS FETCH NEXT ${parseInt(limit, 10)} ROWS ONLY`;
    }

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/notifications error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/notifications/count
router.get('/count', async (req, res) => {
  try {
    const pool = await getPool();
    const oid = getOid(req);
    const memberId = await getCurrentMemberId(pool, oid);

    const tableCheck = await pool.request().query("SELECT OBJECT_ID('dbo.Notifications') AS tid");
    if (!tableCheck.recordset[0].tid) return res.json({ unread: 0 });

    const request = pool.request();
    let query = 'SELECT COUNT(*) AS unread FROM dbo.Notifications WHERE IsRead = 0';

    if (memberId) {
      query += ' AND RecipientMemberId = @memberId';
      request.input('memberId', sql.Int, memberId);
    } else if (oid) {
      query += ' AND RecipientOid = @oid';
      request.input('oid', sql.NVarChar(100), oid);
    } else {
      return res.json({ unread: 0 });
    }

    const result = await request.query(query);
    res.json({ unread: result.recordset[0].unread });
  } catch (err) {
    console.error('GET /api/notifications/count error:', err);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/notifications/:id/read
router.put('/:id/read', async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request()
      .input('id', sql.Int, parseInt(req.params.id, 10))
      .query("UPDATE dbo.Notifications SET IsRead = 1, ReadDate = GETDATE() WHERE Id = @id");
    res.json({ success: true });
  } catch (err) {
    console.error('PUT /api/notifications/:id/read error:', err);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/notifications/read-all
router.put('/read-all', async (req, res) => {
  try {
    const pool = await getPool();
    const oid = getOid(req);
    const memberId = await getCurrentMemberId(pool, oid);

    const request = pool.request();
    let query = "UPDATE dbo.Notifications SET IsRead = 1, ReadDate = GETDATE() WHERE IsRead = 0";
    if (memberId) {
      query += ' AND RecipientMemberId = @memberId';
      request.input('memberId', sql.Int, memberId);
    } else if (oid) {
      query += ' AND RecipientOid = @oid';
      request.input('oid', sql.NVarChar(100), oid);
    }
    await request.query(query);
    res.json({ success: true });
  } catch (err) {
    console.error('PUT /api/notifications/read-all error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
