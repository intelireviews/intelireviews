const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// GET all contract sections with project info (filtered by projectId)
router.get('/', requirePermission('project_config', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const projectId = req.query.projectId ? parseInt(req.query.projectId) : null;

    let query = `
      SELECT cs.Id, cs.Division, cs.SectionName, cs.SectionDescription, cs.ParagraphName, cs.ParagraphDescription,
             cs.ProjectId, p.ProjectNumber, cs.PdfUrl, cs.State, cs.CreatedBy, cs.ModifiedBy, cs.CreatedDate, cs.ModifiedDate
      FROM dbo.ContractSections cs
      LEFT JOIN dbo.Projects p ON cs.ProjectId = p.Id`;
    
    const request = pool.request();
    if (projectId) {
      query += ' WHERE cs.ProjectId = @projectId';
      request.input('projectId', sql.Int, projectId);
    }
    query += ' ORDER BY cs.Division, cs.SectionName, cs.ParagraphName';
    
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/contract-sections error:', err);
    res.status(500).json({ error: 'Failed to fetch contract sections' });
  }
});

// GET single contract section
router.get('/:id', requirePermission('project_config', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT cs.Id, cs.Division, cs.SectionName, cs.SectionDescription, cs.ParagraphName, cs.ParagraphDescription,
               cs.ProjectId, p.ProjectNumber, cs.PdfUrl, cs.State, cs.CreatedBy, cs.ModifiedBy, cs.CreatedDate, cs.ModifiedDate
        FROM dbo.ContractSections cs
        LEFT JOIN dbo.Projects p ON cs.ProjectId = p.Id
        WHERE cs.Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Contract section not found' });
    }
    const section = result.recordset[0];
    const projectId = section.ProjectId;

    // Project-ownership check: user may only access sections in projects they can access
    if (!req.isAdmin && projectId != null) {
      const proj = await pool.request()
        .input('pid', sql.Int, projectId)
        .query('SELECT CompanyId FROM dbo.Projects WHERE Id = @pid');
      const projectCompanyId = proj.recordset.length > 0 ? proj.recordset[0].CompanyId : null;
      const companyMatch = req.companyId != null && projectCompanyId === req.companyId;
      const projectInList = req.accessibleProjectIds && req.accessibleProjectIds.includes(projectId);
      if (!companyMatch && !projectInList) {
        return res.status(403).json({ error: 'Access denied to this resource' });
      }
    }

    res.json(section);
  } catch (err) {
    console.error('GET /api/contract-sections/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch contract section' });
  }
});

// POST create contract section
router.post('/', requirePermission('project_config', 'edit'), async (req, res) => {
  try {
    const { Division, SectionName, SectionDescription, ParagraphName, ParagraphDescription, ProjectId, State, PdfUrl } = req.body;
    const username = getUsername(req);

    const pool = await getPool();

    if (!ProjectId) {
      return res.status(400).json({ error: 'ProjectId is required.' });
    }

    // Check if Section + Paragraph already exists for this project
    const duplicateCheck = await pool.request()
      .input('ProjectId', sql.Int, ProjectId)
      .input('SectionName', sql.NVarChar(200), SectionName)
      .input('ParagraphName', sql.NVarChar(50), ParagraphName || null)
      .query(`
        SELECT Id FROM dbo.ContractSections 
        WHERE ProjectId = @ProjectId
          AND SectionName = @SectionName 
          AND (ParagraphName = @ParagraphName OR (ParagraphName IS NULL AND @ParagraphName IS NULL))
      `);

    if (duplicateCheck.recordset.length > 0) {
      return res.status(400).json({ 
        error: `Paragraph "${ParagraphName || '(empty)'}" already exists for Section "${SectionName}" in this project. Please use a different paragraph number.`
      });
    }

    const result = await pool.request()
      .input('Division', sql.NVarChar(100), Division || null)
      .input('SectionName', sql.NVarChar(200), SectionName)
      .input('SectionDescription', sql.NVarChar(500), SectionDescription || null)
      .input('ParagraphName', sql.NVarChar(50), ParagraphName || null)
      .input('ParagraphDescription', sql.NVarChar(500), ParagraphDescription || null)
      .input('ProjectId', sql.Int, ProjectId)
      .input('PdfUrl', sql.NVarChar(500), PdfUrl || null)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.ContractSections (Division, SectionName, SectionDescription, ParagraphName, ParagraphDescription, ProjectId, PdfUrl, State, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@Division, @SectionName, @SectionDescription, @ParagraphName, @ParagraphDescription, @ProjectId, @PdfUrl, @State, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/contract-sections error:', err);
    res.status(500).json({ error: 'Failed to create contract section' });
  }
});

// PUT update contract section
router.put('/:id', requirePermission('project_config', 'edit'), async (req, res) => {
  try {
    const { Division, SectionName, SectionDescription, ParagraphName, ParagraphDescription, ProjectId, State, PdfUrl } = req.body;
    const username = getUsername(req);

    const pool = await getPool();

    if (!ProjectId) {
      return res.status(400).json({ error: 'ProjectId is required.' });
    }

    // Check if Section + Paragraph already exists for this project (excluding current record)
    const duplicateCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ProjectId', sql.Int, ProjectId)
      .input('SectionName', sql.NVarChar(200), SectionName)
      .input('ParagraphName', sql.NVarChar(50), ParagraphName || null)
      .query(`
        SELECT Id FROM dbo.ContractSections 
        WHERE ProjectId = @ProjectId
          AND SectionName = @SectionName 
          AND (ParagraphName = @ParagraphName OR (ParagraphName IS NULL AND @ParagraphName IS NULL))
          AND Id != @id
      `);

    if (duplicateCheck.recordset.length > 0) {
      return res.status(400).json({ 
        error: `Paragraph "${ParagraphName || '(empty)'}" already exists for Section "${SectionName}" in this project. Please use a different paragraph number.`
      });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('Division', sql.NVarChar(100), Division || null)
      .input('SectionName', sql.NVarChar(200), SectionName)
      .input('SectionDescription', sql.NVarChar(500), SectionDescription || null)
      .input('ParagraphName', sql.NVarChar(50), ParagraphName || null)
      .input('ParagraphDescription', sql.NVarChar(500), ParagraphDescription || null)
      .input('ProjectId', sql.Int, ProjectId || null)
      .input('PdfUrl', sql.NVarChar(500), PdfUrl || null)
      .input('State', sql.NVarChar(50), State)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.ContractSections
        SET Division = @Division, SectionName = @SectionName, SectionDescription = @SectionDescription, 
            ParagraphName = @ParagraphName, ParagraphDescription = @ParagraphDescription,
            ProjectId = @ProjectId, PdfUrl = @PdfUrl, State = @State, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Contract section not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/contract-sections/:id error:', err);
    res.status(500).json({ error: 'Failed to update contract section' });
  }
});

// DELETE contract section
router.delete('/:id', requirePermission('project_config', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();

    // Check if any RFIs reference this contract section
    const usageCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT COUNT(*) AS cnt FROM dbo.RFIs WHERE ContractSectionId = @id');
    const usageCount = usageCheck.recordset[0].cnt;
    if (usageCount > 0) {
      return res.status(409).json({
        error: `Cannot delete contract section — it is assigned to ${usageCount} RFI(s). Set its State to 'Inactive' instead.`
      });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.ContractSections WHERE Id = @id');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Contract section not found' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/contract-sections/:id error:', err);
    res.status(500).json({ error: 'Failed to delete contract section' });
  }
});

module.exports = router;
