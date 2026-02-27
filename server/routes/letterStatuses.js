const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

async function ensureTable() {
  try {
    const pool = await getPool();
    const check = await pool.request().query(
      "SELECT OBJECT_ID('dbo.LetterStatuses') AS tid"
    );
    if (check.recordset[0].tid == null) {
      await pool.request().query(`
        CREATE TABLE [dbo].[LetterStatuses] (
          [Id] INT NOT NULL IDENTITY(1,1) PRIMARY KEY,
          [StatusName] NVARCHAR(100) NOT NULL,
          [Color] NVARCHAR(20) NULL,
          [Icon] NVARCHAR(50) NULL,
          [SortOrder] INT NOT NULL DEFAULT 0,
          [IsActive] BIT NOT NULL DEFAULT 1,
          [CreatedBy] NVARCHAR(100) NULL,
          [ModifiedBy] NVARCHAR(100) NULL,
          [CreatedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
          [ModifiedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE())
        )
      `);
      await pool.request().query(`
        INSERT INTO dbo.LetterStatuses (StatusName, Color, Icon, SortOrder, CreatedBy, ModifiedBy)
        VALUES
          ('Draft',     '#9E9E9E', 'clock', 1, 'system', 'system'),
          ('Submitted', '#4CAF50', 'check', 2, 'system', 'system'),
          ('Received',  '#2196F3', 'check', 3, 'system', 'system')
      `);
      console.log('[LetterStatuses] Created table and seeded data');
    }
  } catch (err) {
    console.error('[LetterStatuses] ensureTable error:', err.message);
  }
}
ensureTable();

(async function migrateStatuses() {
  try {
    const pool = await getPool();
    const check = await pool.request().query("SELECT OBJECT_ID('dbo.LetterStatuses') AS tid");
    if (check.recordset[0].tid == null) return;

    const needed = ['Draft', 'Submitted', 'Received'];
    for (const name of needed) {
      const exists = await pool.request()
        .input('name', sql.NVarChar(100), name)
        .query('SELECT Id FROM dbo.LetterStatuses WHERE StatusName = @name');
      if (exists.recordset.length === 0) {
        const colors = { Draft: '#9E9E9E', Submitted: '#4CAF50', Received: '#2196F3' };
        const sorts = { Draft: 1, Submitted: 2, Received: 3 };
        await pool.request()
          .input('StatusName', sql.NVarChar(100), name)
          .input('Color', sql.NVarChar(20), colors[name])
          .input('SortOrder', sql.Int, sorts[name])
          .query(`INSERT INTO dbo.LetterStatuses (StatusName, Color, Icon, SortOrder, CreatedBy, ModifiedBy)
                  VALUES (@StatusName, @Color, 'check', @SortOrder, 'system', 'system')`);
        console.log(`[LetterStatuses] Added missing status: ${name}`);
      }
    }

    const old = ['In Review', 'Changes Requested', 'Pending Approval', 'Approved', 'Rejected', 'Sent'];
    for (const name of old) {
      const usage = await pool.request()
        .input('name', sql.NVarChar(100), name)
        .query(`SELECT COUNT(*) AS cnt FROM dbo.Letters l
                JOIN dbo.LetterStatuses ls ON l.LetterStatusId = ls.Id
                WHERE ls.StatusName = @name`);
      if (usage.recordset[0].cnt === 0) {
        await pool.request()
          .input('name', sql.NVarChar(100), name)
          .query('DELETE FROM dbo.LetterStatuses WHERE StatusName = @name');
      }
    }
  } catch { /* table may not exist yet */ }
})();

router.get('/', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT Id, StatusName, Color, Icon, SortOrder, IsActive,
             CreatedBy, ModifiedBy, CreatedDate, ModifiedDate
      FROM dbo.LetterStatuses
      ORDER BY SortOrder, StatusName
    `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/letter-statuses error:', err);
    res.status(500).json({ error: 'Failed to fetch letter statuses' });
  }
});

router.get('/:id', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM dbo.LetterStatuses WHERE Id = @id');
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Letter status not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/letter-statuses/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch letter status' });
  }
});

router.post('/', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { StatusName, Color, Icon, SortOrder, IsActive } = req.body;
    const username = getUsername(req);
    if (!StatusName) {
      return res.status(400).json({ error: 'StatusName is required' });
    }
    const pool = await getPool();

    const dup = await pool.request()
      .input('StatusName', sql.NVarChar(100), StatusName)
      .query('SELECT Id FROM dbo.LetterStatuses WHERE StatusName = @StatusName');
    if (dup.recordset.length > 0) {
      return res.status(400).json({ error: `Letter status "${StatusName}" already exists.` });
    }

    const result = await pool.request()
      .input('StatusName', sql.NVarChar(100), StatusName)
      .input('Color', sql.NVarChar(20), Color || null)
      .input('Icon', sql.NVarChar(50), Icon || null)
      .input('SortOrder', sql.Int, SortOrder || 0)
      .input('IsActive', sql.Bit, IsActive !== undefined ? IsActive : 1)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.LetterStatuses (StatusName, Color, Icon, SortOrder, IsActive, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@StatusName, @Color, @Icon, @SortOrder, @IsActive, @CreatedBy, @CreatedBy)
      `);
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/letter-statuses error:', err);
    res.status(500).json({ error: 'Failed to create letter status' });
  }
});

router.put('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { StatusName, Color, Icon, SortOrder, IsActive } = req.body;
    const username = getUsername(req);

    const pool = await getPool();

    const dup = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('StatusName', sql.NVarChar(100), StatusName)
      .query('SELECT Id FROM dbo.LetterStatuses WHERE StatusName = @StatusName AND Id != @id');
    if (dup.recordset.length > 0) {
      return res.status(400).json({ error: `Letter status "${StatusName}" already exists.` });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('StatusName', sql.NVarChar(100), StatusName)
      .input('Color', sql.NVarChar(20), Color || null)
      .input('Icon', sql.NVarChar(50), Icon || null)
      .input('SortOrder', sql.Int, SortOrder || 0)
      .input('IsActive', sql.Bit, IsActive !== undefined ? IsActive : 1)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.LetterStatuses
        SET StatusName = @StatusName, Color = @Color, Icon = @Icon, SortOrder = @SortOrder,
            IsActive = @IsActive, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Letter status not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/letter-statuses/:id error:', err);
    res.status(500).json({ error: 'Failed to update letter status' });
  }
});

router.delete('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    const usage = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT COUNT(*) AS cnt FROM dbo.Letters WHERE LetterStatusId = @id');
    if (usage.recordset[0].cnt > 0) {
      return res.status(409).json({
        error: `Cannot delete — status is assigned to ${usage.recordset[0].cnt} letter(s). Set IsActive to false instead.`
      });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.LetterStatuses WHERE Id = @id');
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Letter status not found' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/letter-statuses/:id error:', err);
    res.status(500).json({ error: 'Failed to delete letter status' });
  }
});

module.exports = router;
