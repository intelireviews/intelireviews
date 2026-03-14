const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// RFI Audit Log
let rfiAuditInitialized = false;
async function ensureRfiAuditTable(pool) {
  if (rfiAuditInitialized) return;
  try {
    const auditCheck = await pool.request().query(`SELECT OBJECT_ID('dbo.RFIAuditLog') AS tid`);
    if (!auditCheck.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.RFIAuditLog (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          RfiId INT NOT NULL,
          Action NVARCHAR(100) NOT NULL,
          PerformedBy NVARCHAR(200) NOT NULL,
          Details NVARCHAR(MAX) NULL,
          FieldChanges NVARCHAR(MAX) NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_RFIAudit_RFI FOREIGN KEY (RfiId) REFERENCES dbo.RFIs(Id) ON DELETE CASCADE
        )
      `);
      console.log('RFIAuditLog: created table');
    }
  } catch (err) {
    if (err.message && !/already exists|Object name.*already exists/i.test(err.message)) {
      throw err;
    }
  }
  rfiAuditInitialized = true;
}

async function logRfiAudit(pool, { rfiId, action, performedBy, details, fieldChanges }) {
  await pool.request()
    .input('rfiId', sql.Int, rfiId)
    .input('action', sql.NVarChar(100), action)
    .input('performedBy', sql.NVarChar(200), performedBy)
    .input('details', sql.NVarChar(sql.MAX), details || null)
    .input('fieldChanges', sql.NVarChar(sql.MAX), fieldChanges ? JSON.stringify(fieldChanges) : null)
    .query(`
      INSERT INTO dbo.RFIAuditLog (RfiId, Action, PerformedBy, Details, FieldChanges)
      VALUES (@rfiId, @action, @performedBy, @details, @fieldChanges)
    `);
}

const RFI_TRACKED_FIELDS = ['Title', 'Status', 'BallInCourt', 'RequestedDate', 'DueDate', 'OfficialResponse', 'LinkedLetterId', 'Question', 'SuggestedAnswer', 'ResponderComments'];

function diffRfiFields(oldRow, newBody) {
  const changes = [];
  for (const field of RFI_TRACKED_FIELDS) {
    const oldVal = oldRow[field] != null ? String(oldRow[field]).trim() : '';
    let newVal = newBody[field];
    if (newVal == null || newVal === undefined) newVal = '';
    newVal = String(newVal).trim();
    if (oldVal !== newVal) {
      const from = oldVal.length > 200 ? oldVal.slice(0, 200) + '...' : oldVal;
      const to = newVal.length > 200 ? newVal.slice(0, 200) + '...' : newVal;
      changes.push({ field, from: from || '(empty)', to: to || '(empty)' });
    }
  }
  return changes.length > 0 ? changes : null;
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
    const col3 = await pool.request().query("SELECT COL_LENGTH('dbo.RFIs', 'ResponderComments') AS col");
    if (col3.recordset[0].col == null) {
      await pool.request().query("ALTER TABLE dbo.RFIs ADD ResponderComments NVARCHAR(MAX) NULL");
      console.log('[RFIs] Added ResponderComments column');
    }
  } catch (err) {
    console.error('[RFIs] migration error:', err.message);
  }
})();

// GET all RFIs with co-reviewers and references (filtered by projectId)
// ?list=true returns lightweight payload (no CoReviewers, Attachments, workflow-derived Status) for faster grid load
router.get('/', requirePermission('rfis', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const projectId = req.query.projectId ? parseInt(req.query.projectId) : null;
    const listOnly = req.query.list === 'true';

    let rfisQuery = `
      SELECT r.Id, r.RFINumber, r.Title, r.Status, r.BallInCourt, r.RequestedDate, r.DueDate, r.CostImpact, r.ScheduleImpact, 
             r.Priority, r.ContractSectionId, r.Discipline, r.Location, r.Question, r.SuggestedAnswer, r.OfficialResponse, r.ResponderComments, r.ProjectId,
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

    if (listOnly) {
      return res.json(rfisResult.recordset.map(rfi => ({
        ...rfi,
        CoReviewers: [],
        Attachments: [],
        _lightweight: true
      })));
    }

    const rfiIds = rfisResult.recordset.map(r => r.Id);

    // Fetch CoReviewers and Attachments only for project RFIs (not all rows in DB)
    let coReviewersByRFI = {};
    let attachmentsByRFI = {};
    if (rfiIds.length > 0) {
      const crReq = pool.request();
      const crPlaceholders = rfiIds.map((_, i) => `@id${i}`).join(',');
      rfiIds.forEach((id, i) => crReq.input(`id${i}`, sql.Int, id));
      const coReviewersResult = await crReq.query(
        `SELECT Id, RFIId, ReviewerName, ReviewerCompany FROM dbo.RFICoReviewers WHERE RFIId IN (${crPlaceholders})`
      );
      for (const cr of coReviewersResult.recordset) {
        if (!coReviewersByRFI[cr.RFIId]) coReviewersByRFI[cr.RFIId] = [];
        coReviewersByRFI[cr.RFIId].push(cr);
      }

      const attReq = pool.request();
      const attPlaceholders = rfiIds.map((_, i) => `@id${i}`).join(',');
      rfiIds.forEach((id, i) => attReq.input(`id${i}`, sql.Int, id));
      const attachmentsResult = await attReq.query(
        `SELECT Id, RFIId, AttachmentType, FileName, FileUrl, UploadedBy, UploadedDate FROM dbo.RFIAttachments WHERE RFIId IN (${attPlaceholders}) ORDER BY AttachmentType, Id`
      );
      for (const att of attachmentsResult.recordset) {
        if (!attachmentsByRFI[att.RFIId]) attachmentsByRFI[att.RFIId] = [];
        attachmentsByRFI[att.RFIId].push(att);
      }
    }

    // Derive Status from workflow: if workflow is Closed (or legacy Approved), RFI is Closed
    let closedRfiIds = new Set();
    if (rfiIds.length > 0) {
      const wfReq = pool.request();
      const placeholders = rfiIds.map((_, i) => `@id${i}`).join(',');
      rfiIds.forEach((id, i) => wfReq.input(`id${i}`, sql.Int, id));
      const wfResult = await wfReq.query(`
        SELECT EntityId FROM dbo.ApprovalWorkflows
        WHERE EntityType = 'RFI' AND EntityId IN (${placeholders}) AND Status IN ('Closed', 'Approved')
      `);
      closedRfiIds = new Set((wfResult.recordset || []).map(r => r.EntityId));
    }

    const rfis = rfisResult.recordset.map(rfi => ({
      ...rfi,
      Status: closedRfiIds.has(rfi.Id) ? 'Closed' : rfi.Status,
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

// GET RFI audit trail (must be before GET /:id)
router.get('/:id/audit', requirePermission('rfis', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureRfiAuditTable(pool);
    const rfiId = parseInt(req.params.id, 10);
    if (!Number.isInteger(rfiId) || rfiId < 1) {
      return res.status(400).json({ error: 'Invalid RFI id' });
    }

    const rfiAudit = await pool.request()
      .input('rfiId', sql.Int, rfiId)
      .query('SELECT * FROM dbo.RFIAuditLog WHERE RfiId = @rfiId ORDER BY CreatedDate DESC');
    const rfiEntries = rfiAudit.recordset.map(row => ({
      Id: row.Id,
      Source: 'RFI',
      Action: row.Action,
      PerformedBy: row.PerformedBy,
      Details: row.Details,
      FieldChanges: row.FieldChanges ? JSON.parse(row.FieldChanges) : null,
      CreatedDate: row.CreatedDate,
    }));

    let wfEntries = [];
    try {
      const wfCheck = await pool.request().query(`SELECT OBJECT_ID('dbo.WorkflowAuditLog') AS tid`);
      if (wfCheck.recordset[0].tid) {
        const wfAudit = await pool.request()
          .input('entityType', sql.NVarChar(50), 'RFI')
          .input('entityId', sql.Int, rfiId)
          .query(`
            SELECT wal.*, aw.EntityType, aw.EntityId
            FROM dbo.WorkflowAuditLog wal
            INNER JOIN dbo.ApprovalWorkflows aw ON wal.WorkflowId = aw.Id
            WHERE aw.EntityType = @entityType AND aw.EntityId = @entityId
          `);
        wfEntries = wfAudit.recordset.map(row => ({
          Id: row.Id + 1000000,
          Source: 'Workflow',
          Action: row.Action,
          PerformedBy: row.PerformedBy,
          Details: row.Details,
          FieldChanges: null,
          CreatedDate: row.CreatedDate,
        }));
      }
    } catch (_) { /* WorkflowAuditLog may not exist */ }

    const combined = [...rfiEntries, ...wfEntries]
      .sort((a, b) => new Date(b.CreatedDate) - new Date(a.CreatedDate));

    res.json(combined);
  } catch (err) {
    console.error('GET /api/rfis/:id/audit error:', err);
    res.status(500).json({ error: 'Failed to fetch RFI audit trail' });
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
               r.Priority, r.ContractSectionId, r.Discipline, r.Location, r.Question, r.SuggestedAnswer, r.OfficialResponse, r.ResponderComments, r.ProjectId,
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

    // Derive Status from workflow: if workflow is Closed (or legacy Approved), RFI is Closed (match list endpoint)
    const wfCheck = await pool.request()
      .input('entityId', sql.Int, req.params.id)
      .query(`
        SELECT EntityId FROM dbo.ApprovalWorkflows
        WHERE EntityType = 'RFI' AND EntityId = @entityId AND Status IN ('Closed', 'Approved')
      `);
    if (wfCheck.recordset.length > 0) {
      rfi.Status = 'Closed';
    }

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
            Priority, ContractSectionId, Question, SuggestedAnswer, OfficialResponse, ResponderComments, ProjectId,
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
      .input('ResponderComments', sql.NVarChar(sql.MAX), ResponderComments ?? null)
      .input('ProjectId', sql.Int, ProjectId)
      .input('CreatedBy', sql.NVarChar(100), username)
      .input('AnsweredBy', sql.NVarChar(200), AnsweredBy || null)
      .input('DateAnswered', sql.DateTime, DateAnswered || null)
      .input('PreviousRFIId', sql.Int, PreviousRFIId || null)
      .input('LinkedLetterId', sql.Int, LinkedLetterId || null)
      .query(`
        INSERT INTO dbo.RFIs (RFINumber, Title, Status, BallInCourt, RequestedDate, DueDate, CostImpact, ScheduleImpact, 
                              Priority, ContractSectionId, Question, SuggestedAnswer, OfficialResponse, ResponderComments, ProjectId, CreatedBy, ModifiedBy,
                              AnsweredBy, DateAnswered, PreviousRFIId, LinkedLetterId)
        OUTPUT INSERTED.*
        VALUES (@RFINumber, @Title, @Status, @BallInCourt, @RequestedDate, @DueDate, @CostImpact, @ScheduleImpact,
                @Priority, @ContractSectionId, @Question, @SuggestedAnswer, @OfficialResponse, @ResponderComments, @ProjectId, @CreatedBy, @CreatedBy,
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
    await ensureRfiAuditTable(pool);
    await logRfiAudit(pool, {
      rfiId: created.Id,
      action: 'Created',
      performedBy: username,
      details: `RFI-${String(rfiNum).padStart(3, '0')} created. Status: ${Status || 'Draft'}.`
    });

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
            Priority, ContractSectionId, Question, SuggestedAnswer, OfficialResponse, ResponderComments,
            AnsweredBy, DateAnswered, PreviousRFIId, LinkedLetterId } = req.body;
    const username = getUsername(req);

    const pool = await getPool();
    await ensureRfiAuditTable(pool);

    const oldResult = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Title, Status, BallInCourt, RequestedDate, DueDate, CostImpact, ScheduleImpact, Priority, OfficialResponse, LinkedLetterId, Question, SuggestedAnswer, ResponderComments FROM dbo.RFIs WHERE Id = @id');
    const oldRow = oldResult.recordset[0];
    if (!oldRow) {
      return res.status(404).json({ error: 'RFI not found' });
    }
    if (oldRow.Status === 'Closed') {
      return res.status(403).json({ error: 'RFI with Closed status cannot be modified.' });
    }

    const Title_val = Title ?? oldRow.Title;
    const Status_val = Status ?? oldRow.Status;
    const CostImpact_val = CostImpact ?? oldRow.CostImpact ?? 'Unknown';
    const ScheduleImpact_val = ScheduleImpact ?? oldRow.ScheduleImpact ?? 'Unknown';
    const Priority_val = Priority ?? oldRow.Priority ?? 'Normal';

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('Title', sql.NVarChar(500), Title_val)
      .input('Status', sql.NVarChar(50), Status_val)
      .input('BallInCourt', sql.NVarChar(200), BallInCourt || null)
      .input('RequestedDate', sql.Date, RequestedDate || null)
      .input('DueDate', sql.Date, DueDate || null)
      .input('CostImpact', sql.NVarChar(50), CostImpact_val)
      .input('ScheduleImpact', sql.NVarChar(50), ScheduleImpact_val)
      .input('Priority', sql.NVarChar(50), Priority_val)
      .input('ContractSectionId', sql.Int, ContractSectionId || null)
      .input('Question', sql.NVarChar(sql.MAX), Question || null)
      .input('SuggestedAnswer', sql.NVarChar(sql.MAX), SuggestedAnswer || null)
      .input('OfficialResponse', sql.NVarChar(sql.MAX), OfficialResponse || null)
      .input('ResponderComments', sql.NVarChar(sql.MAX), ResponderComments ?? null)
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
            ResponderComments = @ResponderComments,
            ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE(),
            AnsweredBy = @AnsweredBy, DateAnswered = @DateAnswered,
            PreviousRFIId = @PreviousRFIId, LinkedLetterId = @LinkedLetterId
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'RFI not found' });
    }
    const updated = result.recordset[0];
    const fieldChanges = diffRfiFields(oldRow, req.body);
    const changeSummary = fieldChanges
      ? fieldChanges.map(c => `${c.field}: "${c.from}" → "${c.to}"`).join('; ')
      : 'No field changes detected';
    await logRfiAudit(pool, {
      rfiId: parseInt(req.params.id, 10),
      action: 'Updated',
      performedBy: username,
      details: changeSummary,
      fieldChanges
    });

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
    const result = await pool.request()
      .input('rfiId', sql.Int, req.params.id)
      .input('reviewerId', sql.Int, req.params.reviewerId)
      .query(`
        DELETE FROM dbo.RFICoReviewers 
        WHERE Id = @reviewerId AND RFIId = @rfiId
      `);
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Co-reviewer not found or does not belong to this RFI' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE co-reviewer error:', err);
    res.status(500).json({ error: 'Failed to delete co-reviewer' });
  }
});

module.exports = router;
