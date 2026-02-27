const express = require('express');
const router = express.Router();
const { getPool } = require('../db');
const { requirePermission } = require('../middleware/permissions');

// GET all statuses
router.get('/', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(
      'SELECT Id, Name FROM dbo.Statuses ORDER BY Id'
    );
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/statuses error:', err);
    res.status(500).json({ error: 'Failed to fetch statuses' });
  }
});

module.exports = router;
