const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

// GET task-submittal links for a project (documents linked to both a task and a submittal)
// Used by Unified Schedule for "Tasks that follow submittals" filter and optional predecessor lines
router.get('/task-submittal-links', requirePermission('schedule', 'view'), async (req, res) => {
  try {
    const { projectId } = req.query;
    if (!projectId) {
      return res.status(400).json({ error: 'projectId is required' });
    }
    const pool = await getPool();
    const result = await pool.request()
      .input('projectId', sql.Int, projectId)
      .query(`
        SELECT DISTINCT d.TaskId AS taskId, sd.SubmittalItemId AS submittalItemId
        FROM dbo.Documents d
        INNER JOIN dbo.SubmittalDocuments sd ON sd.DocumentId = d.Id
          AND (sd.IsRemoved IS NULL OR sd.IsRemoved = 0)
        WHERE d.ProjectId = @projectId
          AND d.TaskId IS NOT NULL
        ORDER BY d.TaskId, sd.SubmittalItemId
      `);
    res.json(result.recordset || []);
  } catch (err) {
    console.error('GET /api/schedule/task-submittal-links error:', err);
    res.status(500).json({ error: 'Failed to fetch task-submittal links' });
  }
});

module.exports = router;
