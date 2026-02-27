const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// USACE Standard Submittal Types (ENG FORM 4025)
const USACE_SUBMITTAL_TYPES = [
  { code: 'SD-01', name: 'Preconstruction', description: 'Preconstruction submittal documents' },
  { code: 'SD-02', name: 'Shop Drawings', description: 'Shop drawings and fabrication details' },
  { code: 'SD-03', name: 'Product Data', description: 'Product data sheets and specifications' },
  { code: 'SD-04', name: 'Samples', description: 'Physical samples of materials' },
  { code: 'SD-05', name: 'Design Data', description: 'Design calculations and data' },
  { code: 'SD-06', name: 'Test Reports', description: 'Test reports and certifications' },
  { code: 'SD-07', name: 'Certificates', description: 'Certificates of compliance' },
  { code: 'SD-08', name: 'Manufacturer\'s Instructions', description: 'Manufacturer installation and operation instructions' },
  { code: 'SD-09', name: 'Manufacturer\'s Field Reports', description: 'Manufacturer field service reports' },
  { code: 'SD-10', name: 'O&M Data', description: 'Operations and Maintenance data' },
  { code: 'SD-11', name: 'Closeout', description: 'Closeout documentation' }
];

// Ensure table exists and seed with USACE data for Project 1
async function ensureTableExists() {
  try {
    const pool = await getPool();
    
    // Check if table exists
    const tableCheck = await pool.request().query(`
      SELECT COUNT(*) as cnt FROM sys.tables WHERE name = 'SubmittalTypes'
    `);
    
    const tableExists = tableCheck.recordset[0].cnt > 0;
    
    if (!tableExists) {
      // Create the table
      await pool.request().query(`
        CREATE TABLE dbo.SubmittalTypes (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          ProjectId INT NOT NULL DEFAULT 1,
          SubmittalType NVARCHAR(150) NOT NULL,
          Description NVARCHAR(500),
          State NVARCHAR(50) DEFAULT 'Active',
          CreatedBy NVARCHAR(100),
          ModifiedBy NVARCHAR(100),
          CreatedDate DATETIME DEFAULT GETDATE(),
          ModifiedDate DATETIME DEFAULT GETDATE()
        )
      `);
      
      // Seed with USACE standard types for Project 1
      for (const type of USACE_SUBMITTAL_TYPES) {
        await pool.request()
          .input('ProjectId', sql.Int, 1)
          .input('SubmittalType', sql.NVarChar(150), `${type.code} - ${type.name}`)
          .input('Description', sql.NVarChar(500), type.description)
          .input('CreatedBy', sql.NVarChar(100), 'system')
          .query(`
            INSERT INTO dbo.SubmittalTypes (ProjectId, SubmittalType, Description, State, CreatedBy, ModifiedBy)
            VALUES (@ProjectId, @SubmittalType, @Description, 'Active', @CreatedBy, @CreatedBy)
          `);
      }
      console.log('SubmittalTypes table created and seeded with USACE standard types');
    }
  } catch (err) {
    console.error('Failed to ensure SubmittalTypes table exists:', err);
  }
}

// Initialize table on module load
ensureTableExists();

// GET all submittal types (optionally filtered by projectId)
router.get('/', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const projectId = req.query.projectId;
    
    let query = 'SELECT Id, ProjectId, SubmittalType, Description, State, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.SubmittalTypes';
    
    if (projectId) {
      query += ' WHERE ProjectId = @projectId';
    }
    query += ' ORDER BY Id';
    
    const request = pool.request();
    if (projectId) {
      request.input('projectId', sql.Int, projectId);
    }
    
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/submittal-types error:', err);
    res.status(500).json({ error: 'Failed to fetch submittal types' });
  }
});

// POST copy all submittal types from a source project to a target project
router.post('/copy-from-project', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { sourceProjectId, targetProjectId } = req.body;
    const username = getUsername(req);

    if (!sourceProjectId || !targetProjectId) {
      return res.status(400).json({ error: 'sourceProjectId and targetProjectId are required' });
    }
    if (sourceProjectId === targetProjectId) {
      return res.status(400).json({ error: 'Source and target projects must be different' });
    }

    const pool = await getPool();

    const sourceResult = await pool.request()
      .input('sourceProjectId', sql.Int, sourceProjectId)
      .query('SELECT SubmittalType, Description, State FROM dbo.SubmittalTypes WHERE ProjectId = @sourceProjectId ORDER BY Id');

    if (sourceResult.recordset.length === 0) {
      return res.status(400).json({ error: 'Source project has no submittal types to copy' });
    }

    const targetCount = await pool.request()
      .input('targetProjectId', sql.Int, targetProjectId)
      .query('SELECT COUNT(*) as cnt FROM dbo.SubmittalTypes WHERE ProjectId = @targetProjectId');

    if (targetCount.recordset[0].cnt > 0) {
      return res.status(400).json({ error: 'Target project already has submittal types. Delete them first before copying.' });
    }

    let copied = 0;
    for (const s of sourceResult.recordset) {
      await pool.request()
        .input('SubmittalType', sql.NVarChar(150), s.SubmittalType)
        .input('Description', sql.NVarChar(500), s.Description || '')
        .input('State', sql.NVarChar(50), s.State || 'Active')
        .input('ProjectId', sql.Int, targetProjectId)
        .input('CreatedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.SubmittalTypes (ProjectId, SubmittalType, Description, State, CreatedBy, ModifiedBy)
          VALUES (@ProjectId, @SubmittalType, @Description, @State, @CreatedBy, @CreatedBy)
        `);
      copied++;
    }

    res.json({ success: true, copiedCount: copied });
  } catch (err) {
    console.error('POST /api/submittal-types/copy-from-project error:', err);
    res.status(500).json({ error: 'Failed to copy submittal types' });
  }
});

// GET single submittal type by ID
router.get('/:id', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id, ProjectId, SubmittalType, Description, State, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.SubmittalTypes WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal type not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/submittal-types/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch submittal type' });
  }
});

// POST create new submittal type
router.post('/', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { ProjectId, SubmittalType, Description, State } = req.body;
    const username = getUsername(req);

    if (!SubmittalType) {
      return res.status(400).json({ error: 'SubmittalType is required' });
    }

    const pool = await getPool();

    // Check for duplicate SubmittalType within the same project
    const dupCheck = await pool.request()
      .input('SubmittalType', sql.NVarChar(150), SubmittalType)
      .input('ProjectId', sql.Int, ProjectId || 1)
      .query('SELECT Id FROM dbo.SubmittalTypes WHERE SubmittalType = @SubmittalType AND ProjectId = @ProjectId');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Submittal type '${SubmittalType}' already exists for this project` });
    }

    const result = await pool.request()
      .input('ProjectId', sql.Int, ProjectId || 1)
      .input('SubmittalType', sql.NVarChar(150), SubmittalType)
      .input('Description', sql.NVarChar(500), Description || '')
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.SubmittalTypes (ProjectId, SubmittalType, Description, State, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@ProjectId, @SubmittalType, @Description, @State, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/submittal-types error:', err);
    res.status(500).json({ error: 'Failed to create submittal type' });
  }
});

// PUT update submittal type
router.put('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { ProjectId, SubmittalType, Description, State } = req.body;
    const username = getUsername(req);

    if (!SubmittalType) {
      return res.status(400).json({ error: 'SubmittalType is required' });
    }

    const pool = await getPool();

    // Check for duplicate SubmittalType within the same project (excluding current)
    const dupCheck = await pool.request()
      .input('SubmittalType', sql.NVarChar(150), SubmittalType)
      .input('ProjectId', sql.Int, ProjectId || 1)
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id FROM dbo.SubmittalTypes WHERE SubmittalType = @SubmittalType AND ProjectId = @ProjectId AND Id != @id');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Submittal type '${SubmittalType}' already exists for this project` });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ProjectId', sql.Int, ProjectId || 1)
      .input('SubmittalType', sql.NVarChar(150), SubmittalType)
      .input('Description', sql.NVarChar(500), Description || '')
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.SubmittalTypes 
        SET ProjectId = @ProjectId,
            SubmittalType = @SubmittalType, 
            Description = @Description, 
            State = @State,
            ModifiedBy = @ModifiedBy,
            ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal type not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/submittal-types/:id error:', err);
    res.status(500).json({ error: 'Failed to update submittal type' });
  }
});

// DELETE submittal type
router.delete('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();

    // Look up the type to check usage
    const typeResult = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT SubmittalType, ProjectId FROM dbo.SubmittalTypes WHERE Id = @id');

    if (typeResult.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal type not found' });
    }

    const { SubmittalType: typeName, ProjectId: pid } = typeResult.recordset[0];

    // Check if any submittals reference this type
    const usageCheck = await pool.request()
      .input('typeName', sql.NVarChar(200), typeName)
      .input('pid', sql.Int, pid)
      .query('SELECT COUNT(*) as cnt FROM dbo.SubmittalItems WHERE SubmittalType = @typeName AND ProjectId = @pid');

    if (usageCheck.recordset[0].cnt > 0) {
      return res.status(409).json({ error: `Cannot delete submittal type "${typeName}" — it is used by ${usageCheck.recordset[0].cnt} submittal(s) in this project. Set its State to 'Inactive' instead.` });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.SubmittalTypes WHERE Id = @id');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Submittal type not found' });
    }
    res.json({ message: 'Submittal type deleted successfully', deletedBy: username });
  } catch (err) {
    console.error('DELETE /api/submittal-types/:id error:', err);
    res.status(500).json({ error: 'Failed to delete submittal type' });
  }
});

// POST seed USACE submittal types for a project
router.post('/seed-usace/:projectId', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const projectId = parseInt(req.params.projectId);
    const username = getUsername(req);
    const pool = await getPool();
    
    // Check if any types exist for this project
    const existingCheck = await pool.request()
      .input('ProjectId', sql.Int, projectId)
      .query('SELECT COUNT(*) as cnt FROM dbo.SubmittalTypes WHERE ProjectId = @ProjectId');
    
    if (existingCheck.recordset[0].cnt > 0) {
      return res.status(400).json({ 
        error: 'Submittal types already exist for this project. Delete existing types first or use a different project.' 
      });
    }
    
    // Insert USACE standard types
    const inserted = [];
    for (const type of USACE_SUBMITTAL_TYPES) {
      const result = await pool.request()
        .input('ProjectId', sql.Int, projectId)
        .input('SubmittalType', sql.NVarChar(150), `${type.code} - ${type.name}`)
        .input('Description', sql.NVarChar(500), type.description)
        .input('CreatedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.SubmittalTypes (ProjectId, SubmittalType, Description, State, CreatedBy, ModifiedBy)
          OUTPUT INSERTED.*
          VALUES (@ProjectId, @SubmittalType, @Description, 'Active', @CreatedBy, @CreatedBy)
        `);
      inserted.push(result.recordset[0]);
    }
    
    res.status(201).json({ 
      message: `Successfully seeded ${inserted.length} USACE submittal types for Project ${projectId}`,
      types: inserted
    });
  } catch (err) {
    console.error('POST /api/submittal-types/seed-usace error:', err);
    res.status(500).json({ error: 'Failed to seed USACE submittal types' });
  }
});

module.exports = router;
