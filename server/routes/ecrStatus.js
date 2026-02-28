const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

const DEFAULT_STATUSES = [
  { name: 'Draft', description: 'ECR is in draft', color: '#757575', icon: 'draft' },
  { name: 'Pending Response', description: 'ECR is pending response', color: '#1976d2', icon: 'waiting' },
  { name: 'Approved', description: 'ECR has been approved', color: '#388e3c', icon: 'check' },
  { name: 'Rejected', description: 'ECR has been rejected', color: '#c62828', icon: 'rejected' },
];

async function ensureTableExists() {
  try {
    const pool = await getPool();
    const tableCheck = await pool.request().query(`
      SELECT COUNT(*) AS cnt FROM sys.tables WHERE name = 'EcrStatus'
    `);
    if (tableCheck.recordset[0].cnt === 0) {
      await pool.request().query(`
        CREATE TABLE dbo.EcrStatus (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          StatusName NVARCHAR(150) NOT NULL UNIQUE,
          Description NVARCHAR(500) NULL,
          Color NVARCHAR(20) NULL,
          Icon NVARCHAR(50) NULL,
          State NVARCHAR(50) NOT NULL DEFAULT 'Active',
          CreatedBy NVARCHAR(100) NULL,
          ModifiedBy NVARCHAR(100) NULL,
          CreatedDate DATETIME2(7) NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2(7) NOT NULL DEFAULT GETDATE()
        )
      `);
      for (const s of DEFAULT_STATUSES) {
        await pool.request()
          .input('StatusName', sql.NVarChar(150), s.name)
          .input('Description', sql.NVarChar(500), s.description)
          .input('Color', sql.NVarChar(20), s.color)
          .input('Icon', sql.NVarChar(50), s.icon)
          .input('CreatedBy', sql.NVarChar(100), 'system')
          .query(`
            INSERT INTO dbo.EcrStatus (StatusName, Description, Color, Icon, State, CreatedBy, ModifiedBy)
            VALUES (@StatusName, @Description, @Color, @Icon, 'Active', @CreatedBy, @CreatedBy)
          `);
      }
      console.log('EcrStatus table created and seeded');
    } else {
      const iconCheck = await pool.request().query(`
        SELECT COUNT(*) AS cnt FROM sys.columns
        WHERE object_id = OBJECT_ID('dbo.EcrStatus') AND name = 'Icon'
      `);
      if (iconCheck.recordset[0].cnt === 0) {
        await pool.request().query(`ALTER TABLE dbo.EcrStatus ADD Icon NVARCHAR(50) NULL`);
        console.log('EcrStatus: added Icon column');
      }
      const stateCheck = await pool.request().query(`
        SELECT COUNT(*) AS cnt FROM sys.columns
        WHERE object_id = OBJECT_ID('dbo.EcrStatus') AND name = 'State'
      `);
      if (stateCheck.recordset[0].cnt === 0) {
        await pool.request().query(`ALTER TABLE dbo.EcrStatus ADD State NVARCHAR(50) NOT NULL DEFAULT 'Active'`);
        console.log('EcrStatus: added State column');
      }
    }
  } catch (err) {
    if (err.message && !/already exists|Object name.*already exists/i.test(err.message)) {
      throw err;
    }
  }
}

ensureTableExists();

router.get('/', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTableExists();
    const result = await pool.request().query(`
      SELECT Id, StatusName, Description, Color, Icon, State, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate
      FROM dbo.EcrStatus ORDER BY Id
    `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/ecr-status error:', err);
    res.status(500).json({ error: 'Failed to fetch ECR statuses' });
  }
});

router.post('/', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    const { StatusName, Description, Color, Icon, State } = req.body;
    const nameCheck = await pool.request()
      .input('StatusName', sql.NVarChar(150), StatusName)
      .query('SELECT COUNT(*) AS cnt FROM dbo.EcrStatus WHERE StatusName = @StatusName');
    if (nameCheck.recordset[0].cnt > 0) {
      return res.status(400).json({ error: `Status "${StatusName}" already exists.` });
    }
    const result = await pool.request()
      .input('StatusName', sql.NVarChar(150), StatusName)
      .input('Description', sql.NVarChar(500), Description || null)
      .input('Color', sql.NVarChar(20), Color || null)
      .input('Icon', sql.NVarChar(50), Icon || null)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.EcrStatus (StatusName, Description, Color, Icon, State, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@StatusName, @Description, @Color, @Icon, @State, @CreatedBy, @CreatedBy)
      `);
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/ecr-status error:', err);
    res.status(500).json({ error: 'Failed to create ECR status' });
  }
});

router.put('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    const { StatusName, Description, Color, Icon, State } = req.body;
    const nameCheck = await pool.request()
      .input('Id', sql.Int, req.params.id)
      .input('StatusName', sql.NVarChar(150), StatusName)
      .query('SELECT COUNT(*) AS cnt FROM dbo.EcrStatus WHERE StatusName = @StatusName AND Id != @Id');
    if (nameCheck.recordset[0].cnt > 0) {
      return res.status(400).json({ error: `Status "${StatusName}" already exists.` });
    }
    const result = await pool.request()
      .input('Id', sql.Int, req.params.id)
      .input('StatusName', sql.NVarChar(150), StatusName)
      .input('Description', sql.NVarChar(500), Description || null)
      .input('Color', sql.NVarChar(20), Color || null)
      .input('Icon', sql.NVarChar(50), Icon || null)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.EcrStatus SET
          StatusName = @StatusName, Description = @Description, Color = @Color,
          Icon = @Icon, State = @State, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @Id
      `);
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'ECR status not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/ecr-status/:id error:', err);
    res.status(500).json({ error: 'Failed to update ECR status' });
  }
});

router.delete('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    const statusRow = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT StatusName FROM dbo.EcrStatus WHERE Id = @id');
    if (statusRow.recordset.length === 0) {
      return res.status(404).json({ error: 'ECR status not found' });
    }
    const statusName = statusRow.recordset[0].StatusName;
    const usageCheck = await pool.request()
      .input('statusName', sql.NVarChar(150), statusName)
      .query('SELECT COUNT(*) AS cnt FROM dbo.EngineeringChangeRequests WHERE Status = @statusName');
    if (usageCheck.recordset[0].cnt > 0) {
      return res.status(409).json({
        error: `Cannot delete — status is used by ${usageCheck.recordset[0].cnt} ECR(s). Set State to 'Inactive' instead.`
      });
    }
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.EcrStatus WHERE Id = @id');
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/ecr-status/:id error:', err);
    res.status(500).json({ error: 'Failed to delete ECR status' });
  }
});

module.exports = router;
