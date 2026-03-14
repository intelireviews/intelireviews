const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission, addProjectScope } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

let initialized = false;

async function ensureTableExists() {
  if (initialized) return;
  try {
    const pool = await getPool();
    const tableCheck = await pool.request().query(`
      SELECT OBJECT_ID('dbo.ActualHours') AS tid
    `);
    if (!tableCheck.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.ActualHours (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          ProjectId INT NOT NULL,
          WBSNumber NVARCHAR(20) NOT NULL,
          UserEmail NVARCHAR(255) NOT NULL,
          HoursDate DATE NOT NULL,
          HoursSpent FLOAT NOT NULL DEFAULT 0,
          CreatedBy NVARCHAR(100) NULL,
          ModifiedBy NVARCHAR(100) NULL,
          CreatedDate DATETIME2(7) NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2(7) NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_ActualHours_Projects FOREIGN KEY (ProjectId) REFERENCES dbo.Projects (Id) ON DELETE CASCADE
        )
      `);
      await pool.request().query(`
        CREATE NONCLUSTERED INDEX IX_ActualHours_Project_WBS_User_Date
        ON dbo.ActualHours (ProjectId, WBSNumber, UserEmail, HoursDate)
      `);
      console.log('ActualHours: created table');
      await seedSampleData(pool);
    } else {
      await seedSampleDataIfEmpty(pool);
    }
    initialized = true;
  } catch (err) {
    console.error('ActualHours ensureTableExists error:', err);
    throw err;
  }
}

async function seedSampleDataIfEmpty(pool) {
  const countResult = await pool.request().query('SELECT COUNT(*) AS cnt FROM dbo.ActualHours');
  if (countResult.recordset[0].cnt > 0) return;
  await seedSampleData(pool);
}

async function seedSampleData(pool) {
  try {
    const wbsResult = await pool.request().query(`
      SELECT TOP 10 ProjectId, WBSNumber FROM dbo.WBSItems WHERE WBSNumber IS NOT NULL AND WBSNumber != ''
      ORDER BY ProjectId, WBSNumber
    `);
    const memberResult = await pool.request().query(`
      SELECT DISTINCT pm.ProjectId, m.Email
      FROM dbo.ProjectMembers pm
      JOIN dbo.Members m ON pm.MemberId = m.Id
      WHERE m.Email IS NOT NULL AND m.Email != ''
      ORDER BY pm.ProjectId
    `);
    const wbsRows = wbsResult.recordset || [];
    const memberRows = memberResult.recordset || [];

    if (wbsRows.length === 0 || memberRows.length === 0) {
      const projectsResult = await pool.request().query('SELECT TOP 1 Id FROM dbo.Projects');
      const projectId = projectsResult.recordset[0]?.Id || 1;
      const fallbackWbs = ['10-000', '20-000', '30-000'];
      const fallbackEmails = ['user1@example.com', 'user2@example.com'];
      const today = new Date();
      for (let d = 0; d < 7; d++) {
        const date = new Date(today);
        date.setDate(date.getDate() - d);
        const dateStr = date.toISOString().slice(0, 10);
        for (const wbs of fallbackWbs) {
          for (const email of fallbackEmails) {
            await pool.request()
              .input('ProjectId', sql.Int, projectId)
              .input('WBSNumber', sql.NVarChar(20), wbs)
              .input('UserEmail', sql.NVarChar(255), email)
              .input('HoursDate', sql.Date, dateStr)
              .input('HoursSpent', sql.Float, 2 + Math.random() * 6)
              .input('CreatedBy', sql.NVarChar(100), 'system')
              .input('ModifiedBy', sql.NVarChar(100), 'system')
              .query(`
                INSERT INTO dbo.ActualHours (ProjectId, WBSNumber, UserEmail, HoursDate, HoursSpent, CreatedBy, ModifiedBy)
                VALUES (@ProjectId, @WBSNumber, @UserEmail, @HoursDate, @HoursSpent, @CreatedBy, @ModifiedBy)
              `);
          }
        }
      }
      console.log('ActualHours: seeded fallback sample data');
      return;
    }

    const projectsWithData = [...new Set(wbsRows.map(r => r.ProjectId).concat(memberRows.map(r => r.ProjectId)))];
    let insertCount = 0;
    const today = new Date();

    for (const projectId of projectsWithData.slice(0, 2)) {
      const projectWbs = wbsRows.filter(r => r.ProjectId === projectId).map(r => r.WBSNumber).slice(0, 5);
      const projectMembers = memberRows.filter(r => r.ProjectId === projectId).map(r => r.Email).slice(0, 4);
      if (projectWbs.length === 0 || projectMembers.length === 0) continue;
      for (let d = 0; d < 14; d++) {
        const date = new Date(today);
        date.setDate(date.getDate() - d);
        const dateStr = date.toISOString().slice(0, 10);
        for (const wbs of projectWbs) {
          for (const email of projectMembers) {
            if (Math.random() > 0.6) continue;
            await pool.request()
              .input('ProjectId', sql.Int, projectId)
              .input('WBSNumber', sql.NVarChar(20), wbs)
              .input('UserEmail', sql.NVarChar(255), email)
              .input('HoursDate', sql.Date, dateStr)
              .input('HoursSpent', sql.Float, 2 + Math.random() * 6)
              .input('CreatedBy', sql.NVarChar(100), 'system')
              .input('ModifiedBy', sql.NVarChar(100), 'system')
              .query(`
                INSERT INTO dbo.ActualHours (ProjectId, WBSNumber, UserEmail, HoursDate, HoursSpent, CreatedBy, ModifiedBy)
                VALUES (@ProjectId, @WBSNumber, @UserEmail, @HoursDate, @HoursSpent, @CreatedBy, @ModifiedBy)
              `);
            insertCount++;
          }
        }
      }
    }
    if (insertCount > 0) console.log(`ActualHours: seeded ${insertCount} sample rows`);
  } catch (err) {
    console.warn('ActualHours seed error:', err.message);
  }
}

// GET all actual hours (project-scoped)
router.get('/', requirePermission('capacity', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTableExists();
    const { projectId, fromDate, toDate } = req.query;

    let query = `
      SELECT Id, ProjectId, WBSNumber, UserEmail, HoursDate, HoursSpent,
             CreatedBy, ModifiedBy, CreatedDate, ModifiedDate
      FROM dbo.ActualHours
    `;
    const request = pool.request();
    const conditions = [];
    if (projectId) {
      conditions.push('ProjectId = @ProjectId');
      request.input('ProjectId', sql.Int, parseInt(projectId, 10));
    } else {
      addProjectScope(req, request, conditions, 'ProjectId');
    }
    if (fromDate) {
      conditions.push('HoursDate >= @FromDate');
      request.input('FromDate', sql.Date, fromDate);
    }
    if (toDate) {
      conditions.push('HoursDate <= @ToDate');
      request.input('ToDate', sql.Date, toDate);
    }
    if (conditions.length > 0) query += ' WHERE ' + conditions.join(' AND ');
    query += ' ORDER BY HoursDate DESC, WBSNumber, UserEmail';

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/actual-hours error:', err);
    res.status(500).json({ error: 'Failed to fetch actual hours' });
  }
});

// POST - add record
router.post('/', requirePermission('capacity', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTableExists();
    const { projectId, wbsNumber, userEmail, hoursDate, hoursSpent } = req.body || {};
    const username = getUsername(req);

    if (!projectId || !wbsNumber || !userEmail || hoursDate == null || hoursSpent == null) {
      return res.status(400).json({ error: 'projectId, wbsNumber, userEmail, hoursDate, and hoursSpent are required' });
    }

    const result = await pool.request()
      .input('ProjectId', sql.Int, parseInt(projectId, 10))
      .input('WBSNumber', sql.NVarChar(20), String(wbsNumber).trim())
      .input('UserEmail', sql.NVarChar(255), String(userEmail).trim())
      .input('HoursDate', sql.Date, hoursDate)
      .input('HoursSpent', sql.Float, parseFloat(hoursSpent) || 0)
      .input('CreatedBy', sql.NVarChar(100), username)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.ActualHours (ProjectId, WBSNumber, UserEmail, HoursDate, HoursSpent, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@ProjectId, @WBSNumber, @UserEmail, @HoursDate, @HoursSpent, @CreatedBy, @ModifiedBy)
      `);
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/actual-hours error:', err);
    res.status(500).json({ error: 'Failed to add actual hours' });
  }
});

// PATCH - update record
router.patch('/:id', requirePermission('capacity', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    const id = parseInt(req.params.id, 10);
    const { wbsNumber, userEmail, hoursDate, hoursSpent } = req.body || {};
    const username = getUsername(req);

    const updates = [];
    const request = pool.request().input('Id', sql.Int, id);

    if (wbsNumber !== undefined) {
      updates.push('WBSNumber = @WBSNumber');
      request.input('WBSNumber', sql.NVarChar(20), String(wbsNumber).trim());
    }
    if (userEmail !== undefined) {
      updates.push('UserEmail = @UserEmail');
      request.input('UserEmail', sql.NVarChar(255), String(userEmail).trim());
    }
    if (hoursDate !== undefined) {
      updates.push('HoursDate = @HoursDate');
      request.input('HoursDate', sql.Date, hoursDate);
    }
    if (hoursSpent !== undefined) {
      updates.push('HoursSpent = @HoursSpent');
      request.input('HoursSpent', sql.Float, parseFloat(hoursSpent) || 0);
    }
    if (updates.length === 0) {
      const existing = await pool.request().input('id', sql.Int, id)
        .query('SELECT * FROM dbo.ActualHours WHERE Id = @id');
      if (existing.recordset.length === 0) return res.status(404).json({ error: 'Not found' });
      return res.json(existing.recordset[0]);
    }

    updates.push('ModifiedBy = @ModifiedBy', 'ModifiedDate = GETDATE()');
    request.input('ModifiedBy', sql.NVarChar(100), username);

    const result = await request.query(`
      UPDATE dbo.ActualHours SET ${updates.join(', ')} OUTPUT INSERTED.* WHERE Id = @Id
    `);
    if (result.recordset.length === 0) return res.status(404).json({ error: 'Not found' });
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PATCH /api/actual-hours/:id error:', err);
    res.status(500).json({ error: 'Failed to update actual hours' });
  }
});

// DELETE - remove record
router.delete('/:id', requirePermission('capacity', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    const id = parseInt(req.params.id, 10);
    const result = await pool.request().input('id', sql.Int, id)
      .query('DELETE FROM dbo.ActualHours OUTPUT DELETED.Id WHERE Id = @id');
    if (result.recordset.length === 0) return res.status(404).json({ error: 'Not found' });
    res.status(204).send();
  } catch (err) {
    console.error('DELETE /api/actual-hours/:id error:', err);
    res.status(500).json({ error: 'Failed to delete actual hours' });
  }
});

module.exports = router;
