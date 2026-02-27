const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// Auto-migration: add LinkedLetterId and PreviousRFIId columns
(async () => {
  try {
    const pool = await getPool();
    const col = await pool.request().query("SELECT COL_LENGTH('dbo.RFIs', 'LinkedLetterId') AS col");
    if (col.recordset[0].col == null) {
      await pool.request().query("ALTER TABLE dbo.RFIs ADD LinkedLetterId INT NULL");
      console.log('[RFIs] Added LinkedLetterId column');
    }
    const col2 = await pool.request().query("SELECT COL_LENGTH('dbo.RFIs', 'PreviousRFIId') AS col");
    if (col2.recordset[0].col == null) {
      await pool.request().query("ALTER TABLE dbo.RFIs ADD PreviousRFIId INT NULL");
      console.log('[RFIs] Added PreviousRFIId column');
      // Migrate existing string references to IDs
      await pool.request().query(`
        UPDATE r SET r.PreviousRFIId = prev.Id
        FROM dbo.RFIs r
        INNER JOIN dbo.RFIs prev ON r.PreviousRFIReference = 'RFI-' + RIGHT('000' + CAST(prev.RFINumber AS VARCHAR), 3)
          AND r.ProjectId = prev.ProjectId
        WHERE r.PreviousRFIReference IS NOT NULL AND r.PreviousRFIId IS NULL
      `);
      console.log('[RFIs] Migrated PreviousRFIReference strings to PreviousRFIId');
    }
  } catch (err) {
    console.error('[RFIs] migration error:', err.message);
  }
})();

// GET all RFIs with co-reviewers and references (filtered by projectId)
router.get('/', requirePermission('rfis', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const projectId = req.query.projectId ? parseInt(req.query.projectId) : null;
    
    let rfisQuery = `
      SELECT r.Id, r.RFINumber, r.Title, r.Status, r.BallInCourt, r.RequestedDate, r.DueDate, r.CostImpact, r.ScheduleImpact, 
             r.Priority, r.ContractSectionId, r.Discipline, r.Location, r.Question, r.SuggestedAnswer, r.OfficialResponse, r.ProjectId,
             r.CreatedBy, r.ModifiedBy, r.CreatedDate, r.ModifiedDate,
             r.AnsweredBy, r.DateAnswered, r.PdfUrl, r.PreviousRFIId,
             prevRfi.RFINumber AS PreviousRFINumber,
             r.LinkedLetterId, lt.LetterNumber AS LinkedLetterNumber,
             cs.SectionName AS ContractSectionName, cs.ParagraphName AS ContractParagraphName,
             p.ContractNumber AS ProjectContractNumber, p.Plant AS ProjectPlant, p.Customer AS ProjectCustomer, p.ProjectNumber AS ProjectNumber
      FROM dbo.RFIs r
      LEFT JOIN dbo.ContractSections cs ON r.ContractSectionId = cs.Id
      LEFT JOIN dbo.Projects p ON r.ProjectId = p.Id
      LEFT JOIN dbo.Letters lt ON r.LinkedLetterId = lt.Id
      LEFT JOIN dbo.RFIs prevRfi ON r.PreviousRFIId = prevRfi.Id`;
    
    const request = pool.request();
    if (projectId) {
      rfisQuery += ' WHERE r.ProjectId = @projectId';
      request.input('projectId', sql.Int, projectId);
    }
    rfisQuery += ' ORDER BY r.RFINumber';
    
    const rfisResult = await request.query(rfisQuery);

    const coReviewersResult = await pool.request().query(
      'SELECT Id, RFIId, ReviewerName, ReviewerCompany FROM dbo.RFICoReviewers'
    );

    const attachmentsResult = await pool.request().query(
      'SELECT Id, RFIId, AttachmentType, FileName, FileUrl, UploadedBy, UploadedDate FROM dbo.RFIAttachments ORDER BY AttachmentType, Id'
    );

    // Group co-reviewers and attachments by RFI
    const coReviewersByRFI = {};
    for (const cr of coReviewersResult.recordset) {
      if (!coReviewersByRFI[cr.RFIId]) coReviewersByRFI[cr.RFIId] = [];
      coReviewersByRFI[cr.RFIId].push(cr);
    }

    const attachmentsByRFI = {};
    for (const att of attachmentsResult.recordset) {
      if (!attachmentsByRFI[att.RFIId]) attachmentsByRFI[att.RFIId] = [];
      attachmentsByRFI[att.RFIId].push(att);
    }

    const rfis = rfisResult.recordset.map(rfi => ({
      ...rfi,
      CoReviewers: coReviewersByRFI[rfi.Id] || [],
      Attachments: attachmentsByRFI[rfi.Id] || []
    }));

    res.json(rfis);
  } catch (err) {
    console.error('GET /api/rfis error:', err);
    res.status(500).json({ error: 'Failed to fetch RFIs' });
  }
});

// GET RFI chain (linked RFIs via PreviousRFIId)
router.get('/chain/:id', requirePermission('rfis', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const rfi = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT ProjectId FROM dbo.RFIs WHERE Id = @id');
    if (rfi.recordset.length === 0) return res.status(404).json({ error: 'RFI not found' });

    const all = await pool.request()
      .input('pid', sql.Int, rfi.recordset[0].ProjectId)
      .query(`
        SELECT r.Id, r.RFINumber, r.Title, r.Status, r.RequestedDate, r.DueDate,
               r.DateAnswered, r.PreviousRFIId, r.PdfUrl, r.CreatedDate,
               r.LinkedLetterId, lt.LetterNumber AS LinkedLetterNumber,
               c.CompanyName AS ProjectCompanyName
        FROM dbo.RFIs r
        LEFT JOIN dbo.Letters lt ON r.LinkedLetterId = lt.Id
        LEFT JOIN dbo.Projects p ON r.ProjectId = p.Id
        LEFT JOIN dbo.Companies c ON p.CompanyId = c.Id
        WHERE r.ProjectId = @pid
      `);

    const byId = {};
    all.recordset.forEach(r => { byId[r.Id] = r; });

    const connected = new Set();
    const chain = [];
    function collect(id) {
      if (!id || connected.has(id) || !byId[id]) return;
      connected.add(id);
      chain.push(byId[id]);
      const r = byId[id];
      if (r.PreviousRFIId) collect(r.PreviousRFIId);
      all.recordset.filter(o => o.PreviousRFIId === id).forEach(o => collect(o.Id));
    }
    collect(parseInt(req.params.id));
    chain.sort((a, b) => new Date(a.RequestedDate || a.CreatedDate) - new Date(b.RequestedDate || b.CreatedDate));

    res.json(chain);
  } catch (err) {
    console.error('GET /api/rfis/chain/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch RFI chain' });
  }
});

// GET single RFI
router.get('/:id', requirePermission('rfis', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const rfiResult = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT r.Id, r.RFINumber, r.Title, r.Status, r.BallInCourt, r.RequestedDate, r.DueDate, r.CostImpact, r.ScheduleImpact, 
               r.Priority, r.ContractSectionId, r.Discipline, r.Location, r.Question, r.SuggestedAnswer, r.OfficialResponse, r.ProjectId,
               r.CreatedBy, r.ModifiedBy, r.CreatedDate, r.ModifiedDate,
               r.AnsweredBy, r.DateAnswered, r.PreviousRFIId,
               prevRfi.RFINumber AS PreviousRFINumber,
               r.LinkedLetterId, lt.LetterNumber AS LinkedLetterNumber,
               cs.SectionName AS ContractSectionName, cs.ParagraphName AS ContractParagraphName,
               p.ContractNumber AS ProjectContractNumber, p.Plant AS ProjectPlant, p.Customer AS ProjectCustomer, p.ProjectNumber AS ProjectNumber
        FROM dbo.RFIs r
        LEFT JOIN dbo.ContractSections cs ON r.ContractSectionId = cs.Id
        LEFT JOIN dbo.Projects p ON r.ProjectId = p.Id
        LEFT JOIN dbo.Letters lt ON r.LinkedLetterId = lt.Id
        LEFT JOIN dbo.RFIs prevRfi ON r.PreviousRFIId = prevRfi.Id
        WHERE r.Id = @id
      `);

    if (rfiResult.recordset.length === 0) {
      return res.status(404).json({ error: 'RFI not found' });
    }

    const coReviewersResult = await pool.request()
      .input('rfiId', sql.Int, req.params.id)
      .query('SELECT Id, RFIId, ReviewerName, ReviewerCompany FROM dbo.RFICoReviewers WHERE RFIId = @rfiId');

    const attachmentsResult = await pool.request()
      .input('rfiId', sql.Int, req.params.id)
      .query('SELECT Id, RFIId, AttachmentType, FileName, FileUrl, UploadedBy, UploadedDate FROM dbo.RFIAttachments WHERE RFIId = @rfiId ORDER BY AttachmentType, Id');

    const rfi = {
      ...rfiResult.recordset[0],
      CoReviewers: coReviewersResult.recordset,
      Attachments: attachmentsResult.recordset
    };

    res.json(rfi);
  } catch (err) {
    console.error('GET /api/rfis/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch RFI' });
  }
});

// POST create RFI
router.post('/', requirePermission('rfis', 'create'), async (req, res) => {
  try {
    const { RFINumber, Title, Status, BallInCourt, RequestedDate, DueDate, CostImpact, ScheduleImpact, 
            Priority, ContractSectionId, Question, SuggestedAnswer, OfficialResponse, ProjectId,
            AnsweredBy, DateAnswered, PreviousRFIId, LinkedLetterId } = req.body;
    const username = getUsername(req);

    if (!ProjectId) {
      return res.status(400).json({ error: 'ProjectId is required to create an RFI.' });
    }

    const pool = await getPool();

    // Always auto-assign the next RFI number per project (ignore any client-provided value)
    const maxReq = pool.request();
    maxReq.input('projId', sql.Int, ProjectId);
    const maxResult = await maxReq.query('SELECT ISNULL(MAX(RFINumber), 0) as MaxNum FROM dbo.RFIs WHERE ProjectId = @projId');
    const rfiNum = maxResult.recordset[0].MaxNum + 1;

    // Double-check no duplicate exists within this project
    const dupReq = pool.request()
      .input('checkNum', sql.Int, rfiNum)
      .input('projId2', sql.Int, ProjectId);
    const dupCheck = await dupReq.query('SELECT Id FROM dbo.RFIs WHERE RFINumber = @checkNum AND ProjectId = @projId2');
    if (dupCheck.recordset.length > 0) {
      return res.status(400).json({ error: `RFI number ${rfiNum} already exists for this project. Please try again.` });
    }

    const result = await pool.request()
      .input('RFINumber', sql.Int, rfiNum)
      .input('Title', sql.NVarChar(500), Title)
      .input('Status', sql.NVarChar(50), Status || 'Draft')
      .input('BallInCourt', sql.NVarChar(200), BallInCourt || null)
      .input('RequestedDate', sql.Date, RequestedDate || null)
      .input('DueDate', sql.Date, DueDate || null)
      .input('CostImpact', sql.NVarChar(50), CostImpact || 'Unknown')
      .input('ScheduleImpact', sql.NVarChar(50), ScheduleImpact || 'No')
      .input('Priority', sql.NVarChar(50), Priority || 'Normal')
      .input('ContractSectionId', sql.Int, ContractSectionId || null)
      .input('Question', sql.NVarChar(sql.MAX), Question || null)
      .input('SuggestedAnswer', sql.NVarChar(sql.MAX), SuggestedAnswer || null)
      .input('OfficialResponse', sql.NVarChar(sql.MAX), OfficialResponse || null)
      .input('ProjectId', sql.Int, ProjectId)
      .input('CreatedBy', sql.NVarChar(100), username)
      .input('AnsweredBy', sql.NVarChar(200), AnsweredBy || null)
      .input('DateAnswered', sql.DateTime, DateAnswered || null)
      .input('PreviousRFIId', sql.Int, PreviousRFIId || null)
      .input('LinkedLetterId', sql.Int, LinkedLetterId || null)
      .query(`
        INSERT INTO dbo.RFIs (RFINumber, Title, Status, BallInCourt, RequestedDate, DueDate, CostImpact, ScheduleImpact, 
                              Priority, ContractSectionId, Question, SuggestedAnswer, OfficialResponse, ProjectId, CreatedBy, ModifiedBy,
                              AnsweredBy, DateAnswered, PreviousRFIId, LinkedLetterId)
        OUTPUT INSERTED.*
        VALUES (@RFINumber, @Title, @Status, @BallInCourt, @RequestedDate, @DueDate, @CostImpact, @ScheduleImpact,
                @Priority, @ContractSectionId, @Question, @SuggestedAnswer, @OfficialResponse, @ProjectId, @CreatedBy, @CreatedBy,
                @AnsweredBy, @DateAnswered, @PreviousRFIId, @LinkedLetterId)
      `);

    // Re-fetch with JOIN to include ContractSection names
    const created = result.recordset[0];
    const fullResult = await pool.request()
      .input('newId', sql.Int, created.Id)
      .query(`
        SELECT r.*, cs.SectionName AS ContractSectionName, cs.ParagraphName AS ContractParagraphName,
               lt.LetterNumber AS LinkedLetterNumber, prevRfi.RFINumber AS PreviousRFINumber
        FROM dbo.RFIs r
        LEFT JOIN dbo.ContractSections cs ON r.ContractSectionId = cs.Id
        LEFT JOIN dbo.Letters lt ON r.LinkedLetterId = lt.Id
        LEFT JOIN dbo.RFIs prevRfi ON r.PreviousRFIId = prevRfi.Id
        WHERE r.Id = @newId
      `);
    res.status(201).json({ ...fullResult.recordset[0], CoReviewers: [], Attachments: [] });
  } catch (err) {
    console.error('POST /api/rfis error:', err);
    res.status(500).json({ error: 'Failed to create RFI' });
  }
});

// PUT update RFI
router.put('/:id', requirePermission('rfis', 'edit'), async (req, res) => {
  try {
    const { Title, Status, BallInCourt, RequestedDate, DueDate, CostImpact, ScheduleImpact, 
            Priority, ContractSectionId, Question, SuggestedAnswer, OfficialResponse,
            AnsweredBy, DateAnswered, PreviousRFIId, LinkedLetterId } = req.body;
    const username = getUsername(req);

    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('Title', sql.NVarChar(500), Title)
      .input('Status', sql.NVarChar(50), Status)
      .input('BallInCourt', sql.NVarChar(200), BallInCourt || null)
      .input('RequestedDate', sql.Date, RequestedDate || null)
      .input('DueDate', sql.Date, DueDate || null)
      .input('CostImpact', sql.NVarChar(50), CostImpact)
      .input('ScheduleImpact', sql.NVarChar(50), ScheduleImpact)
      .input('Priority', sql.NVarChar(50), Priority)
      .input('ContractSectionId', sql.Int, ContractSectionId || null)
      .input('Question', sql.NVarChar(sql.MAX), Question || null)
      .input('SuggestedAnswer', sql.NVarChar(sql.MAX), SuggestedAnswer || null)
      .input('OfficialResponse', sql.NVarChar(sql.MAX), OfficialResponse || null)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .input('AnsweredBy', sql.NVarChar(200), AnsweredBy || null)
      .input('DateAnswered', sql.DateTime, DateAnswered || null)
      .input('PreviousRFIId', sql.Int, PreviousRFIId || null)
      .input('LinkedLetterId', sql.Int, LinkedLetterId || null)
      .query(`
        UPDATE dbo.RFIs
        SET Title = @Title, Status = @Status, BallInCourt = @BallInCourt, 
            RequestedDate = @RequestedDate, DueDate = @DueDate,
            CostImpact = @CostImpact, ScheduleImpact = @ScheduleImpact, Priority = @Priority,
            ContractSectionId = @ContractSectionId, Question = @Question,
            SuggestedAnswer = @SuggestedAnswer, OfficialResponse = @OfficialResponse,
            ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE(),
            AnsweredBy = @AnsweredBy, DateAnswered = @DateAnswered,
            PreviousRFIId = @PreviousRFIId, LinkedLetterId = @LinkedLetterId
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'RFI not found' });
    }
    // Re-fetch with JOIN to include ContractSection names
    const updated = result.recordset[0];
    const fullResult = await pool.request()
      .input('updatedId', sql.Int, updated.Id)
      .query(`
        SELECT r.*, cs.SectionName AS ContractSectionName, cs.ParagraphName AS ContractParagraphName,
               lt.LetterNumber AS LinkedLetterNumber, prevRfi.RFINumber AS PreviousRFINumber
        FROM dbo.RFIs r
        LEFT JOIN dbo.ContractSections cs ON r.ContractSectionId = cs.Id
        LEFT JOIN dbo.Letters lt ON r.LinkedLetterId = lt.Id
        LEFT JOIN dbo.RFIs prevRfi ON r.PreviousRFIId = prevRfi.Id
        WHERE r.Id = @updatedId
      `);
    res.json(fullResult.recordset[0]);
  } catch (err) {
    console.error('PUT /api/rfis/:id error:', err);
    res.status(500).json({ error: 'Failed to update RFI' });
  }
});

// DELETE RFI
router.delete('/:id', requirePermission('rfis', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();

    // Check the RFI exists and its status is Draft
    const rfiCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id, RFINumber, Status FROM dbo.RFIs WHERE Id = @id');

    if (rfiCheck.recordset.length === 0) {
      return res.status(404).json({ error: 'RFI not found' });
    }

    const rfi = rfiCheck.recordset[0];
    if (rfi.Status !== 'Draft') {
      return res.status(400).json({ error: `Cannot delete RFI #${rfi.RFINumber} - only RFIs with "Draft" status can be deleted. Current status: "${rfi.Status}"` });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.RFIs WHERE Id = @id');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'RFI not found' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/rfis/:id error:', err);
    res.status(500).json({ error: 'Failed to delete RFI' });
  }
});

// POST add co-reviewer
router.post('/:id/co-reviewers', requirePermission('rfis', 'edit'), async (req, res) => {
  try {
    const { ReviewerName, ReviewerCompany } = req.body;
    const pool = await getPool();
    const result = await pool.request()
      .input('RFIId', sql.Int, req.params.id)
      .input('ReviewerName', sql.NVarChar(200), ReviewerName)
      .input('ReviewerCompany', sql.NVarChar(200), ReviewerCompany || null)
      .query(`
        INSERT INTO dbo.RFICoReviewers (RFIId, ReviewerName, ReviewerCompany)
        OUTPUT INSERTED.*
        VALUES (@RFIId, @ReviewerName, @ReviewerCompany)
      `);
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/rfis/:id/co-reviewers error:', err);
    res.status(500).json({ error: 'Failed to add co-reviewer' });
  }
});

// DELETE co-reviewer
router.delete('/:id/co-reviewers/:reviewerId', requirePermission('rfis', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request()
      .input('id', sql.Int, req.params.reviewerId)
      .query('DELETE FROM dbo.RFICoReviewers WHERE Id = @id');
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE co-reviewer error:', err);
    res.status(500).json({ error: 'Failed to delete co-reviewer' });
  }
});

module.exports = router;
