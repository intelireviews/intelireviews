const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// Default submittal statuses with colors
const DEFAULT_STATUSES = [
  { name: 'Released', description: 'Submittal has been released', color: '#4CAF50' },
  { name: 'Submitted', description: 'Submittal has been submitted for review', color: '#2196F3' },
  { name: 'Transmitted', description: 'Submittal has been transmitted', color: '#0080C0' },
  { name: 'Pending', description: 'Submittal is pending action', color: '#FFC107' },
  { name: 'Obsolete', description: 'Submittal is no longer applicable', color: '#9E9E9E' }
];

// Ensure table exists and seed
async function ensureTableExists() {
  try {
    const pool = await getPool();

    const tableCheck = await pool.request().query(`
      SELECT COUNT(*) as cnt FROM sys.tables WHERE name = 'SubmittalStatus'
    `);

    if (tableCheck.recordset[0].cnt === 0) {
      await pool.request().query(`
        CREATE TABLE dbo.SubmittalStatus (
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
            INSERT INTO dbo.SubmittalStatus (StatusName, Description, Color, CreatedBy, ModifiedBy)
            VALUES (@StatusName, @Description, @Color, @CreatedBy, @CreatedBy)
          `);
      }
      console.log('SubmittalStatus table created and seeded');
    } else {
      // Check if Color column exists, add if missing
      const colCheck = await pool.request().query(`
        SELECT COUNT(*) as cnt FROM sys.columns 
        WHERE object_id = OBJECT_ID('dbo.SubmittalStatus') AND name = 'Color'
      `);
      if (colCheck.recordset[0].cnt === 0) {
        await pool.request().query(`
          ALTER TABLE dbo.SubmittalStatus ADD Color NVARCHAR(20)
        `);
        // Seed colors to existing rows
        for (const status of DEFAULT_STATUSES) {
          await pool.request()
            .input('StatusName', sql.NVarChar(150), status.name)
            .input('Color', sql.NVarChar(20), status.color)
            .query(`UPDATE dbo.SubmittalStatus SET Color = @Color WHERE StatusName = @StatusName`);
        }
        console.log('Added Color column to SubmittalStatus table and seeded colors');
      }

      // Check if State column exists, add if missing
      const stateCheck = await pool.request().query(`
        SELECT COUNT(*) as cnt FROM sys.columns 
        WHERE object_id = OBJECT_ID('dbo.SubmittalStatus') AND name = 'State'
      `);
      if (stateCheck.recordset[0].cnt === 0) {
        await pool.request().query(`
          ALTER TABLE dbo.SubmittalStatus ADD State NVARCHAR(50) NOT NULL DEFAULT('Active')
        `);
        console.log('Added State column to SubmittalStatus table');
      }

      // Check if Icon column exists, add if missing
      const iconCheck = await pool.request().query(`
        SELECT COUNT(*) as cnt FROM sys.columns
        WHERE object_id = OBJECT_ID('dbo.SubmittalStatus') AND name = 'Icon'
      `);
      if (iconCheck.recordset[0].cnt === 0) {
        await pool.request().query(`ALTER TABLE dbo.SubmittalStatus ADD Icon NVARCHAR(50) NULL`);
        console.log('SubmittalStatus: added Icon column');
      }

      // Ensure all default statuses exist (e.g. Transmitted added later)
      for (const status of DEFAULT_STATUSES) {
        const exists = await pool.request()
          .input('StatusName', sql.NVarChar(150), status.name)
          .query(`SELECT COUNT(*) as cnt FROM dbo.SubmittalStatus WHERE StatusName = @StatusName`);
        if (exists.recordset[0].cnt === 0) {
          await pool.request()
            .input('StatusName', sql.NVarChar(150), status.name)
            .input('Description', sql.NVarChar(500), status.description)
            .input('Color', sql.NVarChar(20), status.color)
            .input('CreatedBy', sql.NVarChar(100), 'system')
            .query(`
              INSERT INTO dbo.SubmittalStatus (StatusName, Description, Color, CreatedBy, ModifiedBy)
              VALUES (@StatusName, @Description, @Color, @CreatedBy, @CreatedBy)
            `);
          console.log(`Seeded missing status: ${status.name}`);
        }
      }
    }
  } catch (err) {
    console.error('Failed to ensure SubmittalStatus table exists:', err);
  }
}

ensureTableExists();

// GET all submittal statuses
router.get('/', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(
      'SELECT Id, StatusName, Description, Color, Icon, State, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.SubmittalStatus ORDER BY Id'
    );
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/submittal-workflow-status error:', err);
    res.status(500).json({ error: 'Failed to fetch submittal statuses' });
  }
});

// GET single
router.get('/:id', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM dbo.SubmittalStatus WHERE Id = @id');
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal status not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/submittal-workflow-status/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch submittal status' });
  }
});

// POST create
router.post('/', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { StatusName, Description, Color, Icon, State } = req.body;
    const username = getUsername(req);

    if (!StatusName) {
      return res.status(400).json({ error: 'StatusName is required' });
    }

    const pool = await getPool();

    // Check duplicate status name
    const dupNameCheck = await pool.request()
      .input('StatusName', sql.NVarChar(150), StatusName)
      .query('SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = @StatusName');
    if (dupNameCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Submittal status '${StatusName}' already exists` });
    }

    // Check duplicate color
    if (Color) {
      const dupColorCheck = await pool.request()
        .input('Color', sql.NVarChar(20), Color)
        .query('SELECT Id, StatusName FROM dbo.SubmittalStatus WHERE Color = @Color');
      if (dupColorCheck.recordset.length > 0) {
        return res.status(409).json({ error: `Color '${Color}' is already used by status '${dupColorCheck.recordset[0].StatusName}'` });
      }
    }

    const result = await pool.request()
      .input('StatusName', sql.NVarChar(150), StatusName)
      .input('Description', sql.NVarChar(500), Description || '')
      .input('Color', sql.NVarChar(20), Color || '')
      .input('Icon', sql.NVarChar(50), Icon || null)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.SubmittalStatus (StatusName, Description, Color, Icon, State, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@StatusName, @Description, @Color, @Icon, @State, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/submittal-workflow-status error:', err);
    res.status(500).json({ error: 'Failed to create submittal status' });
  }
});

// PUT update
router.put('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { StatusName, Description, Color, Icon, State } = req.body;
    const username = getUsername(req);

    if (!StatusName) {
      return res.status(400).json({ error: 'StatusName is required' });
    }

    const pool = await getPool();

    // Check duplicate status name (excluding current record)
    const dupNameCheck = await pool.request()
      .input('StatusName', sql.NVarChar(150), StatusName)
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = @StatusName AND Id != @id');
    if (dupNameCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Submittal status '${StatusName}' already exists` });
    }

    // Check duplicate color (excluding current record)
    if (Color) {
      const dupColorCheck = await pool.request()
        .input('Color', sql.NVarChar(20), Color)
        .input('id', sql.Int, req.params.id)
        .query('SELECT Id, StatusName FROM dbo.SubmittalStatus WHERE Color = @Color AND Id != @id');
      if (dupColorCheck.recordset.length > 0) {
        return res.status(409).json({ error: `Color '${Color}' is already used by status '${dupColorCheck.recordset[0].StatusName}'` });
      }
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('StatusName', sql.NVarChar(150), StatusName)
      .input('Description', sql.NVarChar(500), Description || '')
      .input('Color', sql.NVarChar(20), Color || '')
      .input('Icon', sql.NVarChar(50), Icon || null)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.SubmittalStatus
        SET StatusName = @StatusName,
            Description = @Description,
            Color = @Color,
            Icon = @Icon,
            State = @State,
            ModifiedBy = @ModifiedBy,
            ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal status not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/submittal-workflow-status/:id error:', err);
    res.status(500).json({ error: 'Failed to update submittal status' });
  }
});

// DELETE
router.delete('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();

    // Check if any submittal items reference this status
    const usageCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT COUNT(*) AS cnt FROM dbo.SubmittalItems WHERE SubmittalStatusId = @id');
    const usageCount = usageCheck.recordset[0].cnt;
    if (usageCount > 0) {
      return res.status(409).json({
        error: `Cannot delete submittal status — it is assigned to ${usageCount} submittal(s). Set its State to 'Inactive' instead.`
      });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.SubmittalStatus WHERE Id = @id');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Submittal status not found' });
    }
    res.json({ message: 'Submittal status deleted successfully' });
  } catch (err) {
    console.error('DELETE /api/submittal-workflow-status/:id error:', err);
    res.status(500).json({ error: 'Failed to delete submittal status' });
  }
});

module.exports = router;
