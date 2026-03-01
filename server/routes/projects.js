const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// ===================== PROJECTS =====================

// Ensure all projects have a State value
(async function ensureProjectStates() {
  try {
    const pool = await getPool();
    await pool.request().query(`UPDATE dbo.Projects SET State = 'Active' WHERE State IS NULL OR State = ''`);
  } catch (err) {
    console.error('ensureProjectStates migration error:', err);
  }
})();

// Add schedule display color columns to Projects if missing
(async function ensureScheduleColorColumns() {
  try {
    const pool = await getPool();
    const check = await pool.request().query(`
      SELECT c.name FROM sys.columns c
      INNER JOIN sys.tables t ON c.object_id = t.object_id
      WHERE t.name = 'Projects' AND c.name = 'ScheduleReplannedColor'
    `);
    if (check.recordset.length === 0) {
      await pool.request().query(`
        ALTER TABLE dbo.Projects ADD ScheduleReplannedColor NVARCHAR(50) NULL, ScheduleBaselineColor NVARCHAR(50) NULL
      `);
      console.log('Projects: added ScheduleReplannedColor and ScheduleBaselineColor columns');
    }
  } catch (err) {
    console.error('ensureScheduleColorColumns error:', err);
  }
})();

// GET all projects (each includes its Outage array)
router.get('/', requirePermission('projects', 'view'), async (req, res) => {
  try {
    const pool = await getPool();

    const baseQuery = `SELECT p.Id, p.ProjectNumber, p.Plant, p.Engineer, p.Customer, p.State, p.Manager, p.ContractNumber, p.ResubmittalTime, p.ReviewTime, p.DocumentNumberPrefix, p.ProjectTypeId, p.CompanyId, p.ScheduleReplannedColor, p.ScheduleBaselineColor, pt.Name AS ProjectType, c.CompanyName AS Company, p.CreatedBy, p.ModifiedBy, p.CreatedDate, p.ModifiedDate
       FROM dbo.Projects p
       LEFT JOIN dbo.ProjectTypes pt ON p.ProjectTypeId = pt.Id
       LEFT JOIN dbo.Companies c ON p.CompanyId = c.Id`;

    let projectsResult = { recordset: [] };

    if (req.isAdmin) {
      projectsResult = await pool.request().query(baseQuery + ' ORDER BY p.Id');
    } else {
      const seen = new Set();
      projectsResult.recordset = [];

      if (req.companyId) {
        const r = await pool.request()
          .input('companyId', sql.Int, req.companyId)
          .query(baseQuery + ' WHERE p.CompanyId = @companyId ORDER BY p.Id');
        for (const p of r.recordset || []) {
          if (!seen.has(p.Id)) { seen.add(p.Id); projectsResult.recordset.push(p); }
        }
      }

      const accessIds = req.accessibleProjectIds || req.guestProjectIds || [];
      if (accessIds.length > 0) {
        const placeholders = accessIds.map((_, i) => `@gid${i}`).join(',');
        const req2 = pool.request();
        accessIds.forEach((id, i) => { req2.input(`gid${i}`, sql.Int, id); });
        const r = await req2.query(baseQuery + ` WHERE p.Id IN (${placeholders}) ORDER BY p.Id`);
        for (const p of r.recordset || []) {
          if (!seen.has(p.Id)) { seen.add(p.Id); projectsResult.recordset.push(p); }
        }
      }

      projectsResult.recordset.sort((a, b) => a.Id - b.Id);
    }

    const projectIds = projectsResult.recordset.map(p => p.Id);
    let outagesResult = { recordset: [] };
    if (projectIds.length > 0) {
      const placeholders = projectIds.map((_, i) => `@pid${i}`).join(',');
      const outagesRequest = pool.request();
      projectIds.forEach((id, i) => { outagesRequest.input(`pid${i}`, sql.Int, id); });
      outagesResult = await outagesRequest.query(
        `SELECT o.Id, o.ProjectId, o.OutageNumber, o.UnitNumber, o.BaselineStartDate, o.BaselineFinishDate, o.CurrentStartDate, o.CurrentFinishDate, o.Description, o.CreatedBy, o.ModifiedBy, o.CreatedDate, o.ModifiedDate
         FROM dbo.Outages o
         WHERE o.ProjectId IN (${placeholders})
         ORDER BY o.OutageNumber`
      );
    }

    const outagesByProject = {};
    for (const outage of outagesResult.recordset) {
      if (!outagesByProject[outage.ProjectId]) {
        outagesByProject[outage.ProjectId] = [];
      }
      outagesByProject[outage.ProjectId].push(outage);
    }

    const projects = projectsResult.recordset.map(project => ({
      ...project,
      Outage: outagesByProject[project.Id] || []
    }));

    res.json(projects);
  } catch (err) {
    console.error('GET /api/projects error:', err);
    res.status(500).json({ error: 'Failed to fetch projects' });
  }
});

// GET single project by ID (with outages)
router.get('/:id', requirePermission('projects', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const projectResult = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`SELECT p.Id, p.ProjectNumber, p.Plant, p.Engineer, p.Customer, p.State, p.Manager, p.ContractNumber, p.ResubmittalTime, p.ReviewTime, p.DocumentNumberPrefix, p.ProjectTypeId, p.CompanyId, p.ScheduleReplannedColor, p.ScheduleBaselineColor, pt.Name AS ProjectType, c.CompanyName AS Company, p.CreatedBy, p.ModifiedBy, p.CreatedDate, p.ModifiedDate 
              FROM dbo.Projects p 
              LEFT JOIN dbo.ProjectTypes pt ON p.ProjectTypeId = pt.Id 
              LEFT JOIN dbo.Companies c ON p.CompanyId = c.Id 
              WHERE p.Id = @id`);

    if (projectResult.recordset.length === 0) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const outagesResult = await pool.request()
      .input('projectId', sql.Int, req.params.id)
      .query('SELECT Id, ProjectId, OutageNumber, UnitNumber, BaselineStartDate, BaselineFinishDate, CurrentStartDate, CurrentFinishDate, Description, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.Outages WHERE ProjectId = @projectId ORDER BY OutageNumber');

    const project = {
      ...projectResult.recordset[0],
      Outage: outagesResult.recordset
    };

    res.json(project);
  } catch (err) {
    console.error('GET /api/projects/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch project' });
  }
});

// POST create new project
router.post('/', requirePermission('projects', 'admin'), async (req, res) => {
  try {
    const { ProjectNumber, Plant, Engineer, Customer, State, Manager, ContractNumber, ResubmittalTime, ReviewTime, DocumentNumberPrefix, ProjectTypeId, CompanyId, ScheduleReplannedColor, ScheduleBaselineColor } = req.body;
    const username = getUsername(req);

    if (!ProjectNumber) {
      return res.status(400).json({ error: 'ProjectNumber is required' });
    }
    if (!DocumentNumberPrefix) {
      return res.status(400).json({ error: 'DocumentNumberPrefix is required' });
    }
    if (!CompanyId) {
      return res.status(400).json({ error: 'CompanyId is required' });
    }

    const pool = await getPool();

    // Check for duplicate project number
    const dupCheck = await pool.request()
      .input('ProjectNumber', sql.NVarChar(50), ProjectNumber)
      .query('SELECT Id FROM dbo.Projects WHERE ProjectNumber = @ProjectNumber');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Project number '${ProjectNumber}' already exists` });
    }

    const result = await pool.request()
      .input('ProjectNumber', sql.NVarChar(50), ProjectNumber)
      .input('Plant', sql.NVarChar(100), Plant || '')
      .input('Engineer', sql.NVarChar(100), Engineer || null)
      .input('Customer', sql.NVarChar(200), Customer || null)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('Manager', sql.NVarChar(100), Manager || null)
      .input('ContractNumber', sql.NVarChar(50), ContractNumber || null)
      .input('ResubmittalTime', sql.Int, ResubmittalTime || null)
      .input('ReviewTime', sql.Int, ReviewTime || null)
      .input('DocumentNumberPrefix', sql.NVarChar(50), DocumentNumberPrefix || null)
      .input('ProjectTypeId', sql.Int, ProjectTypeId || null)
      .input('CompanyId', sql.Int, CompanyId)
      .input('ScheduleReplannedColor', sql.NVarChar(50), ScheduleReplannedColor || null)
      .input('ScheduleBaselineColor', sql.NVarChar(50), ScheduleBaselineColor || null)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.Projects (ProjectNumber, Plant, Engineer, Customer, State, Manager, ContractNumber, ResubmittalTime, ReviewTime, DocumentNumberPrefix, ProjectTypeId, CompanyId, ScheduleReplannedColor, ScheduleBaselineColor, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@ProjectNumber, @Plant, @Engineer, @Customer, @State, @Manager, @ContractNumber, @ResubmittalTime, @ReviewTime, @DocumentNumberPrefix, @ProjectTypeId, @CompanyId, @ScheduleReplannedColor, @ScheduleBaselineColor, @CreatedBy, @CreatedBy)
      `);

    const newProject = { ...result.recordset[0], Outage: [] };
    res.status(201).json(newProject);
  } catch (err) {
    console.error('POST /api/projects error:', err);
    res.status(500).json({ error: 'Failed to create project' });
  }
});

// PUT update project
router.put('/:id', requirePermission('projects', 'admin'), async (req, res) => {
  try {
    const { ProjectNumber, Plant, Engineer, Customer, State, Manager, ContractNumber, ResubmittalTime, ReviewTime, DocumentNumberPrefix, ProjectTypeId, CompanyId, ScheduleReplannedColor, ScheduleBaselineColor } = req.body;
    const username = getUsername(req);

    if (!ProjectNumber) {
      return res.status(400).json({ error: 'ProjectNumber is required' });
    }
    if (!DocumentNumberPrefix) {
      return res.status(400).json({ error: 'DocumentNumberPrefix is required' });
    }
    if (!CompanyId) {
      return res.status(400).json({ error: 'CompanyId is required' });
    }

    const pool = await getPool();

    // Check for duplicate project number (excluding current project)
    const dupCheck = await pool.request()
      .input('ProjectNumber', sql.NVarChar(50), ProjectNumber)
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id FROM dbo.Projects WHERE ProjectNumber = @ProjectNumber AND Id != @id');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Project number '${ProjectNumber}' already exists` });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ProjectNumber', sql.NVarChar(50), ProjectNumber)
      .input('Plant', sql.NVarChar(100), Plant || '')
      .input('Engineer', sql.NVarChar(100), Engineer || null)
      .input('Customer', sql.NVarChar(200), Customer || null)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('Manager', sql.NVarChar(100), Manager || null)
      .input('ContractNumber', sql.NVarChar(50), ContractNumber || null)
      .input('ResubmittalTime', sql.Int, ResubmittalTime || null)
      .input('ReviewTime', sql.Int, ReviewTime || null)
      .input('DocumentNumberPrefix', sql.NVarChar(50), DocumentNumberPrefix || null)
      .input('ProjectTypeId', sql.Int, ProjectTypeId || null)
      .input('CompanyId', sql.Int, CompanyId)
      .input('ScheduleReplannedColor', sql.NVarChar(50), ScheduleReplannedColor || null)
      .input('ScheduleBaselineColor', sql.NVarChar(50), ScheduleBaselineColor || null)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.Projects
        SET ProjectNumber = @ProjectNumber,
            Plant = @Plant,
            Engineer = @Engineer,
            Customer = @Customer,
            State = @State,
            Manager = @Manager,
            ContractNumber = @ContractNumber,
            ResubmittalTime = @ResubmittalTime,
            ReviewTime = @ReviewTime,
            DocumentNumberPrefix = @DocumentNumberPrefix,
            ProjectTypeId = @ProjectTypeId,
            CompanyId = @CompanyId,
            ScheduleReplannedColor = @ScheduleReplannedColor,
            ScheduleBaselineColor = @ScheduleBaselineColor,
            ModifiedBy = @ModifiedBy,
            ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Project not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/projects/:id error:', err);
    res.status(500).json({ error: 'Failed to update project' });
  }
});

// DELETE project (soft-delete: sets State to 'Inactive')
router.delete('/:id', requirePermission('projects', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.Projects
        SET State = 'Inactive',
            ModifiedBy = @ModifiedBy,
            ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Project not found' });
    }
    res.json({ message: 'Project deactivated successfully', project: result.recordset[0] });
  } catch (err) {
    console.error('DELETE /api/projects/:id error:', err);
    res.status(500).json({ error: 'Failed to deactivate project' });
  }
});

// ===================== OUTAGES =====================

// GET outages for a project
router.get('/:projectId/outages', requirePermission('projects', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('projectId', sql.Int, req.params.projectId)
      .query('SELECT Id, ProjectId, OutageNumber, UnitNumber, BaselineStartDate, BaselineFinishDate, CurrentStartDate, CurrentFinishDate, Description, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.Outages WHERE ProjectId = @projectId ORDER BY OutageNumber');
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/projects/:id/outages error:', err);
    res.status(500).json({ error: 'Failed to fetch outages' });
  }
});

// POST create outage for a project
router.post('/:projectId/outages', requirePermission('projects', 'admin'), async (req, res) => {
  try {
    const { OutageNumber, UnitNumber, BaselineStartDate, BaselineFinishDate, CurrentStartDate, CurrentFinishDate, Description } = req.body;
    const username = getUsername(req);

    if (!OutageNumber || OutageNumber < 1) {
      return res.status(400).json({ error: 'OutageNumber is required and must be >= 1' });
    }

    const pool = await getPool();

    // Check for duplicate outage number within the same project
    const dupCheck = await pool.request()
      .input('ProjectId', sql.Int, req.params.projectId)
      .input('OutageNumber', sql.Int, OutageNumber)
      .query('SELECT Id FROM dbo.Outages WHERE ProjectId = @ProjectId AND OutageNumber = @OutageNumber');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Outage number ${OutageNumber} already exists in this project` });
    }

    const result = await pool.request()
      .input('ProjectId', sql.Int, req.params.projectId)
      .input('OutageNumber', sql.Int, OutageNumber)
      .input('UnitNumber', sql.NVarChar(50), UnitNumber || null)
      .input('BaselineStartDate', sql.Date, BaselineStartDate || null)
      .input('BaselineFinishDate', sql.Date, BaselineFinishDate || null)
      .input('CurrentStartDate', sql.Date, CurrentStartDate || null)
      .input('CurrentFinishDate', sql.Date, CurrentFinishDate || null)
      .input('Description', sql.NVarChar(500), Description || null)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.Outages (ProjectId, OutageNumber, UnitNumber, BaselineStartDate, BaselineFinishDate, CurrentStartDate, CurrentFinishDate, Description, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@ProjectId, @OutageNumber, @UnitNumber, @BaselineStartDate, @BaselineFinishDate, @CurrentStartDate, @CurrentFinishDate, @Description, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/projects/:id/outages error:', err);
    res.status(500).json({ error: 'Failed to create outage' });
  }
});

// PUT update outage
router.put('/:projectId/outages/:outageId', requirePermission('projects', 'admin'), async (req, res) => {
  try {
    const { OutageNumber, UnitNumber, BaselineStartDate, BaselineFinishDate, CurrentStartDate, CurrentFinishDate, Description } = req.body;
    const username = getUsername(req);

    if (!OutageNumber || OutageNumber < 1) {
      return res.status(400).json({ error: 'OutageNumber is required and must be >= 1' });
    }

    const pool = await getPool();

    // Check for duplicate outage number within the same project (excluding current outage)
    const dupCheck = await pool.request()
      .input('ProjectId', sql.Int, req.params.projectId)
      .input('OutageNumber', sql.Int, OutageNumber)
      .input('id', sql.Int, req.params.outageId)
      .query('SELECT Id FROM dbo.Outages WHERE ProjectId = @ProjectId AND OutageNumber = @OutageNumber AND Id != @id');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Outage number ${OutageNumber} already exists in this project` });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.outageId)
      .input('ProjectId', sql.Int, req.params.projectId)
      .input('OutageNumber', sql.Int, OutageNumber)
      .input('UnitNumber', sql.NVarChar(50), UnitNumber || null)
      .input('BaselineStartDate', sql.Date, BaselineStartDate || null)
      .input('BaselineFinishDate', sql.Date, BaselineFinishDate || null)
      .input('CurrentStartDate', sql.Date, CurrentStartDate || null)
      .input('CurrentFinishDate', sql.Date, CurrentFinishDate || null)
      .input('Description', sql.NVarChar(500), Description || null)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.Outages
        SET OutageNumber = @OutageNumber,
            UnitNumber = @UnitNumber,
            BaselineStartDate = @BaselineStartDate,
            BaselineFinishDate = @BaselineFinishDate,
            CurrentStartDate = @CurrentStartDate,
            CurrentFinishDate = @CurrentFinishDate,
            Description = @Description,
            ModifiedBy = @ModifiedBy,
            ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id AND ProjectId = @ProjectId
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Outage not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/projects/:id/outages/:outageId error:', err);
    res.status(500).json({ error: 'Failed to update outage' });
  }
});

// DELETE outage
router.delete('/:projectId/outages/:outageId', requirePermission('projects', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.outageId)
      .input('ProjectId', sql.Int, req.params.projectId)
      .query('DELETE FROM dbo.Outages WHERE Id = @id AND ProjectId = @ProjectId');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Outage not found' });
    }
    res.json({ message: 'Outage deleted successfully', deletedBy: username });
  } catch (err) {
    console.error('DELETE /api/projects/:id/outages/:outageId error:', err);
    res.status(500).json({ error: 'Failed to delete outage' });
  }
});

module.exports = router;
