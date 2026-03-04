const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

const DEFAULT_REVIEW_TYPES = [
  { name: 'Kick-Off Meeting', description: 'Initial project kick-off design review' },
  { name: 'Technical Design Review', description: 'Technical design review for detailed engineering' },
  { name: 'Final Design Review', description: 'Final design review before release' },
];

async function ensureTableExists() {
  try {
    const pool = await getPool();
    const tableCheck = await pool.request().query(`
      SELECT COUNT(*) as cnt FROM sys.tables WHERE name = 'DesignReviewTypes'
    `);

    if (tableCheck.recordset[0].cnt === 0) {
      await pool.request().query(`
        CREATE TABLE dbo.DesignReviewTypes (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          ProjectId INT NOT NULL,
          TypeName NVARCHAR(150) NOT NULL,
          Description NVARCHAR(500),
          DisplayOrder INT DEFAULT 0,
          State NVARCHAR(50) DEFAULT 'Active',
          CreatedBy NVARCHAR(100),
          ModifiedBy NVARCHAR(100),
          CreatedDate DATETIME DEFAULT GETDATE(),
          ModifiedDate DATETIME DEFAULT GETDATE()
        )
      `);
      console.log('DesignReviewTypes table created');
    }
  } catch (err) {
    console.error('Failed to ensure DesignReviewTypes table exists:', err);
  }
}

ensureTableExists();

router.get('/', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const projectId = req.query.projectId;

    let query = 'SELECT Id, ProjectId, TypeName, Description, DisplayOrder, State, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.DesignReviewTypes';
    if (projectId) {
      query += ' WHERE ProjectId = @projectId';
    }
    query += ' ORDER BY DisplayOrder, Id';

    const request = pool.request();
    if (projectId) {
      request.input('projectId', sql.Int, projectId);
    }

    const result = await request.query(query);

    // Auto-seed any missing defaults for this project
    if (projectId) {
      const existingNames = new Set(result.recordset.map(r => r.TypeName));
      const missing = DEFAULT_REVIEW_TYPES.filter(t => !existingNames.has(t.name));
      if (missing.length > 0) {
        const username = getUsername(req);
        const maxOrder = result.recordset.reduce((m, r) => Math.max(m, r.DisplayOrder || 0), 0);
        for (let i = 0; i < missing.length; i++) {
          const t = missing[i];
          const ins = await pool.request()
            .input('pid', sql.Int, projectId)
            .input('name', sql.NVarChar(150), t.name)
            .input('desc', sql.NVarChar(500), t.description)
            .input('order', sql.Int, maxOrder + i + 1)
            .input('user', sql.NVarChar(100), username)
            .query(`INSERT INTO dbo.DesignReviewTypes (ProjectId, TypeName, Description, DisplayOrder, CreatedBy, ModifiedBy)
                    OUTPUT INSERTED.* VALUES (@pid, @name, @desc, @order, @user, @user)`);
          result.recordset.push(ins.recordset[0]);
        }
      }
    }

    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/design-review-types error:', err);
    res.status(500).json({ error: 'Failed to fetch design review types' });
  }
});

router.get('/:id', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM dbo.DesignReviewTypes WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review type not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/design-review-types/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch design review type' });
  }
});

router.post('/', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { ProjectId, TypeName, Description, DisplayOrder, State } = req.body;
    const username = getUsername(req);

    if (!TypeName) {
      return res.status(400).json({ error: 'TypeName is required' });
    }

    const pool = await getPool();

    const dupCheck = await pool.request()
      .input('TypeName', sql.NVarChar(150), TypeName)
      .input('ProjectId', sql.Int, ProjectId || 1)
      .query('SELECT Id FROM dbo.DesignReviewTypes WHERE TypeName = @TypeName AND ProjectId = @ProjectId');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Design review type '${TypeName}' already exists for this project` });
    }

    const result = await pool.request()
      .input('ProjectId', sql.Int, ProjectId || 1)
      .input('TypeName', sql.NVarChar(150), TypeName)
      .input('Description', sql.NVarChar(500), Description || '')
      .input('DisplayOrder', sql.Int, DisplayOrder || 0)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.DesignReviewTypes (ProjectId, TypeName, Description, DisplayOrder, State, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@ProjectId, @TypeName, @Description, @DisplayOrder, @State, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/design-review-types error:', err);
    res.status(500).json({ error: 'Failed to create design review type' });
  }
});

router.put('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { ProjectId, TypeName, Description, DisplayOrder, State } = req.body;
    const username = getUsername(req);

    if (!TypeName) {
      return res.status(400).json({ error: 'TypeName is required' });
    }

    const pool = await getPool();

    const dupCheck = await pool.request()
      .input('TypeName', sql.NVarChar(150), TypeName)
      .input('ProjectId', sql.Int, ProjectId || 1)
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id FROM dbo.DesignReviewTypes WHERE TypeName = @TypeName AND ProjectId = @ProjectId AND Id != @id');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Design review type '${TypeName}' already exists for this project` });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ProjectId', sql.Int, ProjectId || 1)
      .input('TypeName', sql.NVarChar(150), TypeName)
      .input('Description', sql.NVarChar(500), Description || '')
      .input('DisplayOrder', sql.Int, DisplayOrder || 0)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.DesignReviewTypes
        SET ProjectId = @ProjectId, TypeName = @TypeName, Description = @Description,
            DisplayOrder = @DisplayOrder, State = @State,
            ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review type not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/design-review-types/:id error:', err);
    res.status(500).json({ error: 'Failed to update design review type' });
  }
});

router.delete('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();

    const typeResult = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT TypeName, ProjectId FROM dbo.DesignReviewTypes WHERE Id = @id');

    if (typeResult.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review type not found' });
    }

    const { TypeName: typeName, ProjectId: pid } = typeResult.recordset[0];

    const tableExists = await pool.request().query("SELECT OBJECT_ID('dbo.DesignReviews') AS tid");
    if (tableExists.recordset[0].tid) {
      const usageCheck = await pool.request()
        .input('typeId', sql.Int, req.params.id)
        .input('pid', sql.Int, pid)
        .query('SELECT COUNT(*) as cnt FROM dbo.DesignReviews WHERE ReviewTypeId = @typeId AND ProjectId = @pid');

      if (usageCheck.recordset[0].cnt > 0) {
        return res.status(409).json({ error: `Cannot delete "${typeName}" — it is used by ${usageCheck.recordset[0].cnt} design review(s). Set its State to 'Inactive' instead.` });
      }
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.DesignReviewTypes WHERE Id = @id');

    res.json({ message: 'Design review type deleted successfully' });
  } catch (err) {
    console.error('DELETE /api/design-review-types/:id error:', err);
    res.status(500).json({ error: 'Failed to delete design review type' });
  }
});

router.post('/seed/:projectId', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const projectId = parseInt(req.params.projectId);
    const username = getUsername(req);
    const pool = await getPool();

    const existingCheck = await pool.request()
      .input('ProjectId', sql.Int, projectId)
      .query('SELECT COUNT(*) as cnt FROM dbo.DesignReviewTypes WHERE ProjectId = @ProjectId');

    if (existingCheck.recordset[0].cnt > 0) {
      return res.status(400).json({ error: 'Design review types already exist for this project.' });
    }

    const inserted = [];
    for (let i = 0; i < DEFAULT_REVIEW_TYPES.length; i++) {
      const type = DEFAULT_REVIEW_TYPES[i];
      const result = await pool.request()
        .input('ProjectId', sql.Int, projectId)
        .input('TypeName', sql.NVarChar(150), type.name)
        .input('Description', sql.NVarChar(500), type.description)
        .input('DisplayOrder', sql.Int, i + 1)
        .input('CreatedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.DesignReviewTypes (ProjectId, TypeName, Description, DisplayOrder, State, CreatedBy, ModifiedBy)
          OUTPUT INSERTED.*
          VALUES (@ProjectId, @TypeName, @Description, @DisplayOrder, 'Active', @CreatedBy, @CreatedBy)
        `);
      inserted.push(result.recordset[0]);
    }

    res.status(201).json({
      message: `Seeded ${inserted.length} design review types for Project ${projectId}`,
      types: inserted,
    });
  } catch (err) {
    console.error('POST /api/design-review-types/seed error:', err);
    res.status(500).json({ error: 'Failed to seed design review types' });
  }
});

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
      .query('SELECT TypeName, Description, DisplayOrder, State FROM dbo.DesignReviewTypes WHERE ProjectId = @sourceProjectId ORDER BY DisplayOrder, Id');

    if (sourceResult.recordset.length === 0) {
      return res.status(400).json({ error: 'Source project has no design review types to copy' });
    }

    const targetCount = await pool.request()
      .input('targetProjectId', sql.Int, targetProjectId)
      .query('SELECT COUNT(*) as cnt FROM dbo.DesignReviewTypes WHERE ProjectId = @targetProjectId');

    if (targetCount.recordset[0].cnt > 0) {
      return res.status(400).json({ error: 'Target project already has design review types.' });
    }

    let copied = 0;
    for (const s of sourceResult.recordset) {
      await pool.request()
        .input('TypeName', sql.NVarChar(150), s.TypeName)
        .input('Description', sql.NVarChar(500), s.Description || '')
        .input('DisplayOrder', sql.Int, s.DisplayOrder || 0)
        .input('State', sql.NVarChar(50), s.State || 'Active')
        .input('ProjectId', sql.Int, targetProjectId)
        .input('CreatedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.DesignReviewTypes (ProjectId, TypeName, Description, DisplayOrder, State, CreatedBy, ModifiedBy)
          VALUES (@ProjectId, @TypeName, @Description, @DisplayOrder, @State, @CreatedBy, @CreatedBy)
        `);
      copied++;
    }

    res.json({ success: true, copiedCount: copied });
  } catch (err) {
    console.error('POST /api/design-review-types/copy-from-project error:', err);
    res.status(500).json({ error: 'Failed to copy design review types' });
  }
});

module.exports = router;
