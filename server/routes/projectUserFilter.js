const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || (req.user && req.user.email) || 'system';
}

let initialized = false;

async function ensureTableExists() {
  if (initialized) return;
  try {
    const pool = await getPool();
    const tableCheck = await pool.request().query(`
      SELECT OBJECT_ID('dbo.ProjectUserFilter') AS tid
    `);
    if (!tableCheck.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.ProjectUserFilter (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          ProjectId INT NOT NULL,
          ExcludedUserEmails NVARCHAR(MAX) NULL,
          ModifiedAt DATETIME2(7) NOT NULL DEFAULT GETUTCDATE(),
          ModifiedBy NVARCHAR(100) NULL,
          CONSTRAINT UQ_ProjectUserFilter_ProjectId UNIQUE (ProjectId),
          CONSTRAINT FK_ProjectUserFilter_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id) ON DELETE CASCADE
        )
      `);
      await pool.request().query(`
        CREATE INDEX IX_ProjectUserFilter_ProjectId ON dbo.ProjectUserFilter(ProjectId)
      `);
      console.log('ProjectUserFilter: created table');
    }
    initialized = true;
  } catch (err) {
    console.error('ProjectUserFilter ensureTableExists error:', err);
    throw err;
  }
}

// GET project's user filter (excluded emails)
router.get('/', requirePermission('capacity', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTableExists();
    const { projectId } = req.query;

    if (!projectId) {
      return res.status(400).json({ error: 'projectId is required' });
    }

    const result = await pool.request()
      .input('ProjectId', sql.Int, parseInt(projectId, 10))
      .query(`
        SELECT ExcludedUserEmails
        FROM dbo.ProjectUserFilter
        WHERE ProjectId = @ProjectId
      `);

    const row = result.recordset[0];
    let excludedUserEmails = null;
    if (row && row.ExcludedUserEmails) {
      try {
        excludedUserEmails = JSON.parse(row.ExcludedUserEmails);
        if (!Array.isArray(excludedUserEmails) || excludedUserEmails.length === 0) {
          excludedUserEmails = null;
        }
      } catch (_) {
        excludedUserEmails = null;
      }
    }

    res.json({ excludedUserEmails });
  } catch (err) {
    console.error('GET /api/project-user-filter error:', err);
    res.status(500).json({ error: 'Failed to fetch project user filter' });
  }
});

// PUT save project's user filter
router.put('/', requirePermission('capacity', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTableExists();
    const { projectId, excludedUserEmails } = req.body || {};
    const username = getUsername(req);

    if (!projectId) {
      return res.status(400).json({ error: 'projectId is required' });
    }

    const jsonValue =
      excludedUserEmails == null || !Array.isArray(excludedUserEmails) || excludedUserEmails.length === 0
        ? null
        : JSON.stringify(excludedUserEmails.map(e => String(e).trim()).filter(Boolean));

    await pool.request()
      .input('ProjectId', sql.Int, parseInt(projectId, 10))
      .input('ExcludedUserEmails', sql.NVarChar(sql.MAX), jsonValue)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        MERGE dbo.ProjectUserFilter AS t
        USING (SELECT @ProjectId AS ProjectId) AS s
        ON t.ProjectId = s.ProjectId
        WHEN MATCHED THEN
          UPDATE SET ExcludedUserEmails = @ExcludedUserEmails, ModifiedAt = GETUTCDATE(), ModifiedBy = @ModifiedBy
        WHEN NOT MATCHED THEN
          INSERT (ProjectId, ExcludedUserEmails, ModifiedBy)
          VALUES (@ProjectId, @ExcludedUserEmails, @ModifiedBy);
      `);

    res.json({ excludedUserEmails: jsonValue ? JSON.parse(jsonValue) : null });
  } catch (err) {
    console.error('PUT /api/project-user-filter error:', err);
    res.status(500).json({ error: 'Failed to save project user filter' });
  }
});

module.exports = router;
