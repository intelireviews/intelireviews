const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// Default document statuses with colors
const DEFAULT_STATUSES = [
  { name: 'In Progress', description: 'Document is being worked on', color: '#FFFF00' },
  { name: 'Released', description: 'Document has been released', color: '#00FF00' },
  { name: 'In Revision', description: 'Document is in revision', color: '#FF8000' },
  { name: 'Cancelled', description: 'Document has been cancelled', color: '#9E9E9E' },
];

// Ensure table exists and seed
async function ensureTableExists() {
  try {
    const pool = await getPool();

    const tableCheck = await pool.request().query(`
      SELECT COUNT(*) as cnt FROM sys.tables WHERE name = 'DocumentStatus'
    `);

    if (tableCheck.recordset[0].cnt === 0) {
      await pool.request().query(`
        CREATE TABLE dbo.DocumentStatus (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          StatusName NVARCHAR(150) NOT NULL UNIQUE,
          Description NVARCHAR(500),
          Color NVARCHAR(20),
          CreatedBy NVARCHAR(100),
          ModifiedBy NVARCHAR(100),
          CreatedDate DATETIME DEFAULT GETDATE(),
          ModifiedDate DATETIME DEFAULT GETDATE()
        )
      `);

      for (const status of DEFAULT_STATUSES) {
        await pool.request()
          .input('StatusName', sql.NVarChar(150), status.name)
          .input('Description', sql.NVarChar(500), status.description)
          .input('Color', sql.NVarChar(20), status.color)
          .input('CreatedBy', sql.NVarChar(100), 'system')
          .query(`
            INSERT INTO dbo.DocumentStatus (StatusName, Description, Color, CreatedBy, ModifiedBy)
            VALUES (@StatusName, @Description, @Color, @CreatedBy, @CreatedBy)
          `);
      }
      console.log('DocumentStatus table created and seeded');
    } else {
      // Ensure 'Obsolete' status exists (required by system for revision workflow)
      const obsoleteCheck = await pool.request()
        .input('StatusName', sql.NVarChar(150), 'Obsolete')
        .query('SELECT COUNT(*) as cnt FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
      if (obsoleteCheck.recordset[0].cnt === 0) {
        await pool.request()
          .input('StatusName', sql.NVarChar(150), 'Obsolete')
          .input('Description', sql.NVarChar(500), 'Superseded by a newer revision')
          .input('Color', sql.NVarChar(20), '#808080')
          .input('CreatedBy', sql.NVarChar(100), 'system')
          .query(`
            INSERT INTO dbo.DocumentStatus (StatusName, Description, Color, CreatedBy, ModifiedBy)
            VALUES (@StatusName, @Description, @Color, @CreatedBy, @CreatedBy)
          `);
        console.log('Seeded Obsolete document status');
      }
      // Check if State column exists, add if missing
      const stateCheck = await pool.request().query(`
        SELECT COUNT(*) as cnt FROM sys.columns 
        WHERE object_id = OBJECT_ID('dbo.DocumentStatus') AND name = 'State'
      `);
      if (stateCheck.recordset[0].cnt === 0) {
        await pool.request().query(`
          ALTER TABLE dbo.DocumentStatus ADD State NVARCHAR(50) NOT NULL DEFAULT('Active')
        `);
        console.log('Added State column to DocumentStatus table');
      }

      // Check if Icon column exists, add if missing
      const iconCheck = await pool.request().query(`
        SELECT COUNT(*) as cnt FROM sys.columns
        WHERE object_id = OBJECT_ID('dbo.DocumentStatus') AND name = 'Icon'
      `);
      if (iconCheck.recordset[0].cnt === 0) {
        await pool.request().query(`ALTER TABLE dbo.DocumentStatus ADD Icon NVARCHAR(50) NULL`);
        console.log('DocumentStatus: added Icon column');
      }

      console.log('DocumentStatus table already exists');
    }
  } catch (err) {
    console.error('Failed to ensure DocumentStatus table exists:', err);
  }
}

ensureTableExists();

// GET all
router.get('/', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(
      'SELECT Id, StatusName, Description, Color, Icon, State, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.DocumentStatus ORDER BY Id'
    );
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/document-status error:', err);
    res.status(500).json({ error: 'Failed to fetch document statuses' });
  }
});

// POST
router.post('/', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    const { StatusName, Description, Color, Icon, State } = req.body;

    // Check unique name
    const nameCheck = await pool.request()
      .input('StatusName', sql.NVarChar(150), StatusName)
      .query('SELECT COUNT(*) as cnt FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
    if (nameCheck.recordset[0].cnt > 0) {
      return res.status(400).json({ error: `Status "${StatusName}" already exists.` });
    }

    // Check unique color
    if (Color) {
      const colorCheck = await pool.request()
        .input('Color', sql.NVarChar(20), Color)
        .query('SELECT COUNT(*) as cnt FROM dbo.DocumentStatus WHERE Color = @Color');
      if (colorCheck.recordset[0].cnt > 0) {
        return res.status(400).json({ error: `Color "${Color}" is already used by another status.` });
      }
    }

    const result = await pool.request()
      .input('StatusName', sql.NVarChar(150), StatusName)
      .input('Description', sql.NVarChar(500), Description)
      .input('Color', sql.NVarChar(20), Color)
      .input('Icon', sql.NVarChar(50), Icon || null)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.DocumentStatus (StatusName, Description, Color, Icon, State, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@StatusName, @Description, @Color, @Icon, @State, @CreatedBy, @CreatedBy)
      `);
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/document-status error:', err);
    res.status(500).json({ error: 'Failed to create document status' });
  }
});

// PUT
router.put('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    const { StatusName, Description, Color, Icon, State } = req.body;

    // Check unique name (exclude self)
    const nameCheck = await pool.request()
      .input('Id', sql.Int, req.params.id)
      .input('StatusName', sql.NVarChar(150), StatusName)
      .query('SELECT COUNT(*) as cnt FROM dbo.DocumentStatus WHERE StatusName = @StatusName AND Id != @Id');
    if (nameCheck.recordset[0].cnt > 0) {
      return res.status(400).json({ error: `Status "${StatusName}" already exists.` });
    }

    // Check unique color (exclude self)
    if (Color) {
      const colorCheck = await pool.request()
        .input('Id', sql.Int, req.params.id)
        .input('Color', sql.NVarChar(20), Color)
        .query('SELECT COUNT(*) as cnt FROM dbo.DocumentStatus WHERE Color = @Color AND Id != @Id');
      if (colorCheck.recordset[0].cnt > 0) {
        return res.status(400).json({ error: `Color "${Color}" is already used by another status.` });
      }
    }

    const result = await pool.request()
      .input('Id', sql.Int, req.params.id)
      .input('StatusName', sql.NVarChar(150), StatusName)
      .input('Description', sql.NVarChar(500), Description)
      .input('Color', sql.NVarChar(20), Color)
      .input('Icon', sql.NVarChar(50), Icon || null)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.DocumentStatus SET
          StatusName = @StatusName, Description = @Description, Color = @Color,
          Icon = @Icon, State = @State, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @Id
      `);
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Document status not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/document-status/:id error:', err);
    res.status(500).json({ error: 'Failed to update document status' });
  }
});

// DELETE
router.delete('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();

    // Check if any documents reference this status
    const usageCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT COUNT(*) AS cnt FROM dbo.Documents WHERE DocumentStatusId = @id');
    const usageCount = usageCheck.recordset[0].cnt;
    if (usageCount > 0) {
      return res.status(409).json({
        error: `Cannot delete document status — it is assigned to ${usageCount} document(s). Set its State to 'Inactive' instead.`
      });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.DocumentStatus WHERE Id = @id');
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Document status not found' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/document-status/:id error:', err);
    res.status(500).json({ error: 'Failed to delete document status' });
  }
});

module.exports = router;
