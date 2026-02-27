const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

let initialized = false;
async function ensureTable(pool) {
  if (initialized) return;
  try {
    const check = await pool.request().query(`SELECT OBJECT_ID('dbo.EngineeringChangeRequests') AS tid`);
    if (!check.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.EngineeringChangeRequests (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          ProjectId INT NOT NULL,
          EcrNumber INT NOT NULL DEFAULT 1,
          ChangeType NVARCHAR(200) NULL,
          RequesterType NVARCHAR(100) NULL,
          RequestedByPerson NVARCHAR(200) NULL,
          RequestDate DATE NULL,
          DueDate DATE NULL,
          Status NVARCHAR(50) NOT NULL DEFAULT 'Draft',
          ResubmittalRequired BIT NOT NULL DEFAULT 0,
          AsBuiltRequired BIT NOT NULL DEFAULT 0,
          Description NVARCHAR(MAX) NULL,
          ResponderComments NVARCHAR(MAX) NULL,
          CreatedBy NVARCHAR(100) NULL DEFAULT 'system',
          ModifiedBy NVARCHAR(100) NULL DEFAULT 'system',
          CreatedDate DATETIME2(7) NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2(7) NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_ECR_Projects FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id)
        )
      `);
      console.log('EngineeringChangeRequests: created table');
    }

    // Add EcrNumber column if missing (sequential per project: ECR 001, ECR 002, ...)
    const ecrNumCol = await pool.request().query(`
      SELECT COUNT(*) AS cnt FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.EngineeringChangeRequests') AND name = 'EcrNumber'
    `);
    if (ecrNumCol.recordset[0].cnt === 0) {
      await pool.request().query(`ALTER TABLE dbo.EngineeringChangeRequests ADD EcrNumber INT NULL`);
      await pool.request().query(`
        UPDATE e SET e.EcrNumber = x.rn
        FROM dbo.EngineeringChangeRequests e
        INNER JOIN (
          SELECT Id, ROW_NUMBER() OVER (PARTITION BY ProjectId ORDER BY Id) AS rn
          FROM dbo.EngineeringChangeRequests
        ) x ON e.Id = x.Id
      `);
      await pool.request().query(`
        ALTER TABLE dbo.EngineeringChangeRequests ALTER COLUMN EcrNumber INT NOT NULL
      `);
      await pool.request().query(`
        ALTER TABLE dbo.EngineeringChangeRequests ADD CONSTRAINT DF_ECR_EcrNumber DEFAULT 1 FOR EcrNumber
      `);
      console.log('EngineeringChangeRequests: added EcrNumber column and backfilled');
    } else {
      // Backfill any rows that still have NULL EcrNumber (e.g. column existed but backfill was skipped)
      const nullCount = await pool.request().query(`
        SELECT COUNT(*) AS cnt FROM dbo.EngineeringChangeRequests WHERE EcrNumber IS NULL
      `);
      if (nullCount.recordset[0].cnt > 0) {
        await pool.request().query(`
          UPDATE e SET e.EcrNumber = x.rn
          FROM dbo.EngineeringChangeRequests e
          INNER JOIN (
            SELECT Id, ROW_NUMBER() OVER (PARTITION BY ProjectId ORDER BY Id) AS rn
            FROM dbo.EngineeringChangeRequests
          ) x ON e.Id = x.Id
          WHERE e.EcrNumber IS NULL
        `);
        console.log('EngineeringChangeRequests: backfilled NULL EcrNumber for', nullCount.recordset[0].cnt, 'row(s)');
      }
    }

    // Create ECRDocuments link table (one ECR can link to multiple documents)
    const linkCheck = await pool.request().query(`SELECT OBJECT_ID('dbo.ECRDocuments') AS tid`);
    if (!linkCheck.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.ECRDocuments (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          EcrId INT NOT NULL,
          DocumentId INT NOT NULL,
          AddedDate DATETIME2(7) NOT NULL DEFAULT GETDATE(),
          AddedBy NVARCHAR(100) NULL,
          CONSTRAINT FK_ECRDocuments_ECR FOREIGN KEY (EcrId) REFERENCES dbo.EngineeringChangeRequests(Id) ON DELETE CASCADE,
          CONSTRAINT FK_ECRDocuments_Documents FOREIGN KEY (DocumentId) REFERENCES dbo.Documents(Id)
        )
      `);
      console.log('ECRDocuments: created link table');
    } else {
      // Migration: drop unique constraint so one ECR can have multiple documents
      try {
        await pool.request().query(`
          IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'UQ_ECRDocuments_EcrId' AND parent_object_id = OBJECT_ID('dbo.ECRDocuments'))
            ALTER TABLE dbo.ECRDocuments DROP CONSTRAINT UQ_ECRDocuments_EcrId
        `);
      } catch (e) { /* ignore */ }
    }

    // Migration: move DocumentId from ECR table into ECRDocuments if legacy columns exist
    const colCheck = await pool.request().query(`
      SELECT COUNT(*) AS cnt FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.EngineeringChangeRequests') AND name = 'DocumentId'
    `);
    if (colCheck.recordset[0].cnt > 0) {
      // Copy existing links that aren't already migrated
      await pool.request().query(`
        INSERT INTO dbo.ECRDocuments (EcrId, DocumentId, AddedBy)
        SELECT e.Id, e.DocumentId, e.CreatedBy
        FROM dbo.EngineeringChangeRequests e
        WHERE NOT EXISTS (SELECT 1 FROM dbo.ECRDocuments ed WHERE ed.EcrId = e.Id)
          AND e.DocumentId IS NOT NULL
      `);

      // Drop the legacy columns
      const legacyCols = ['DocumentId', 'DocNumber', 'DocTitle', 'DocType', 'GroupNumber', 'Revision'];
      for (const colName of legacyCols) {
        const exists = await pool.request().query(`
          SELECT COUNT(*) AS cnt FROM sys.columns
          WHERE object_id = OBJECT_ID('dbo.EngineeringChangeRequests') AND name = '${colName}'
        `);
        if (exists.recordset[0].cnt > 0) {
          // Drop default constraints first
          const constraints = await pool.request().query(`
            SELECT dc.name AS constraint_name FROM sys.default_constraints dc
            JOIN sys.columns c ON dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id
            WHERE c.object_id = OBJECT_ID('dbo.EngineeringChangeRequests') AND c.name = '${colName}'
          `);
          for (const row of constraints.recordset) {
            await pool.request().query(`ALTER TABLE dbo.EngineeringChangeRequests DROP CONSTRAINT [${row.constraint_name}]`);
          }
          await pool.request().query(`ALTER TABLE dbo.EngineeringChangeRequests DROP COLUMN [${colName}]`);
        }
      }
      console.log('EngineeringChangeRequests: migrated DocumentId to ECRDocuments, dropped legacy columns');
    }

    // Add DueDate column if missing (existing databases)
    const dueDateCol = await pool.request().query(`
      SELECT COUNT(*) AS cnt FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.EngineeringChangeRequests') AND name = 'DueDate'
    `);
    if (dueDateCol.recordset[0].cnt === 0) {
      await pool.request().query(`ALTER TABLE dbo.EngineeringChangeRequests ADD DueDate DATE NULL`);
      console.log('EngineeringChangeRequests: added DueDate column');
    }

    // Add ResubmittalRequired and AsBuiltRequired if missing
    for (const col of ['ResubmittalRequired', 'AsBuiltRequired']) {
      const colCheck = await pool.request().query(`
        SELECT COUNT(*) AS cnt FROM sys.columns
        WHERE object_id = OBJECT_ID('dbo.EngineeringChangeRequests') AND name = '${col}'
      `);
      if (colCheck.recordset[0].cnt === 0) {
        await pool.request().query(`ALTER TABLE dbo.EngineeringChangeRequests ADD ${col} BIT NOT NULL DEFAULT 0`);
        console.log('EngineeringChangeRequests: added', col, 'column');
      }
    }

    // Add ApproverEmail if missing (person to approve/reject when status is Requested)
    const approverCol = await pool.request().query(`
      SELECT COUNT(*) AS cnt FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.EngineeringChangeRequests') AND name = 'ApproverEmail'
    `);
    if (approverCol.recordset[0].cnt === 0) {
      await pool.request().query(`ALTER TABLE dbo.EngineeringChangeRequests ADD ApproverEmail NVARCHAR(256) NULL`);
      console.log('EngineeringChangeRequests: added ApproverEmail column');
    }
  } catch (err) {
    if (err.message && !/already exists|Object name.*already exists/i.test(err.message)) {
      throw err;
    }
  }
  initialized = true;
}

// Shared SELECT with JOIN through ECRDocuments → Documents → Groups (one row per ECR-document pair)
const ECR_SELECT = `
  SELECT e.Id, e.ProjectId, e.EcrNumber,
         ed.DocumentId,
         d.DocNumber, d.DocTitle, d.DocTypeId AS DocType, d.RevInternal AS Revision,
         g.GroupNumber,
         e.ChangeType, e.RequesterType, e.RequestedByPerson,
         e.RequestDate, e.DueDate, e.Status, e.ApproverEmail, e.ResubmittalRequired, e.AsBuiltRequired,
         e.Description, e.ResponderComments,
         e.CreatedBy, e.ModifiedBy, e.CreatedDate, e.ModifiedDate
  FROM dbo.EngineeringChangeRequests e
  LEFT JOIN dbo.ECRDocuments ed ON ed.EcrId = e.Id
  LEFT JOIN dbo.Documents d ON ed.DocumentId = d.Id
  LEFT JOIN dbo.Groups g ON d.GroupId = g.Id
`;

// Aggregate flat rows (one per ECR-document) into one object per ECR with Documents array
function aggregateEcrRows(rows) {
  const byId = new Map();
  for (const row of rows) {
    let ecr = byId.get(row.Id);
    if (!ecr) {
      ecr = {
        Id: row.Id,
        ProjectId: row.ProjectId,
        EcrNumber: row.EcrNumber,
        Documents: [],
        ChangeType: row.ChangeType != null && String(row.ChangeType).trim() !== '' ? String(row.ChangeType).trim() : '',
        RequesterType: row.RequesterType,
        RequestedByPerson: row.RequestedByPerson,
        RequestDate: row.RequestDate,
        DueDate: row.DueDate,
        Status: row.Status,
        ApproverEmail: row.ApproverEmail,
        ResubmittalRequired: !!(row.ResubmittalRequired),
        AsBuiltRequired: !!(row.AsBuiltRequired),
        Description: row.Description,
        ResponderComments: row.ResponderComments,
        CreatedBy: row.CreatedBy,
        ModifiedBy: row.ModifiedBy,
        CreatedDate: row.CreatedDate,
        ModifiedDate: row.ModifiedDate
      };
      byId.set(row.Id, ecr);
    }
    if (row.DocumentId != null) {
      ecr.Documents.push({
        DocumentId: row.DocumentId,
        DocNumber: row.DocNumber,
        DocTitle: row.DocTitle,
        DocType: row.DocType,
        Revision: row.Revision,
        GroupNumber: row.GroupNumber
      });
    }
  }
  return Array.from(byId.values());
}

router.get('/', requirePermission('ecrs', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTable(pool);
    const projectId = req.query.projectId != null ? parseInt(req.query.projectId, 10) : null;
    const documentId = req.query.documentId != null ? parseInt(req.query.documentId, 10) : null;

    const request = pool.request();
    const conditions = [];

    if (Number.isInteger(projectId) && projectId > 0) {
      conditions.push('e.ProjectId = @projectId');
      request.input('projectId', sql.Int, projectId);
    }
    if (Number.isInteger(documentId) && documentId > 0) {
      conditions.push('ed.DocumentId = @documentId');
      request.input('documentId', sql.Int, documentId);
    }

    let query = ECR_SELECT;
    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }
    query += ' ORDER BY e.Id DESC';

    const result = await request.query(query);
    res.json(aggregateEcrRows(result.recordset));
  } catch (err) {
    console.error('GET /api/ecrs error:', err);
    res.status(500).json({ error: 'Failed to fetch engineering change requests' });
  }
});

// Workflow handlers (shared for PATCH and POST so both methods work)
async function handleSubmit(req, res) {
  try {
    const { ApproverEmail } = req.body || {};
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid ECR id' });
    const pool = await getPool();
    await ensureTable(pool);
    const current = await pool.request()
      .input('id', sql.Int, id)
      .query('SELECT Id, Status FROM dbo.EngineeringChangeRequests WHERE Id = @id');
    if (!current.recordset.length) return res.status(404).json({ error: 'ECR not found' });
    if ((current.recordset[0].Status || '').trim() !== 'Draft') {
      return res.status(400).json({ error: 'ECR can only be submitted when status is Draft' });
    }
    const username = getUsername(req);
    await pool.request()
      .input('id', sql.Int, id)
      .input('ApproverEmail', sql.NVarChar(256), ApproverEmail && String(ApproverEmail).trim() ? String(ApproverEmail).trim() : null)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.EngineeringChangeRequests
        SET Status = 'Requested', ApproverEmail = @ApproverEmail, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        WHERE Id = @id
      `);
    const updated = await pool.request().input('id', sql.Int, id).query(ECR_SELECT + ' WHERE e.Id = @id');
    res.json(aggregateEcrRows(updated.recordset)[0]);
  } catch (err) {
    console.error('POST/PATCH /api/ecrs/:id/submit error:', err);
    res.status(500).json({ error: 'Failed to submit ECR' });
  }
}

async function handleApprove(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid ECR id' });
    const pool = await getPool();
    await ensureTable(pool);
    const current = await pool.request()
      .input('id', sql.Int, id)
      .query('SELECT Id, Status FROM dbo.EngineeringChangeRequests WHERE Id = @id');
    if (!current.recordset.length) return res.status(404).json({ error: 'ECR not found' });
    if ((current.recordset[0].Status || '').trim() !== 'Requested') {
      return res.status(400).json({ error: 'ECR can only be approved when status is Requested' });
    }
    const username = getUsername(req);
    await pool.request()
      .input('id', sql.Int, id)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.EngineeringChangeRequests
        SET Status = 'Approved', ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        WHERE Id = @id
      `);
    const updated = await pool.request().input('id', sql.Int, id).query(ECR_SELECT + ' WHERE e.Id = @id');
    res.json(aggregateEcrRows(updated.recordset)[0]);
  } catch (err) {
    console.error('POST/PATCH /api/ecrs/:id/approve error:', err);
    res.status(500).json({ error: 'Failed to approve ECR' });
  }
}

async function handleReject(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid ECR id' });
    const pool = await getPool();
    await ensureTable(pool);
    const current = await pool.request()
      .input('id', sql.Int, id)
      .query('SELECT Id, Status FROM dbo.EngineeringChangeRequests WHERE Id = @id');
    if (!current.recordset.length) return res.status(404).json({ error: 'ECR not found' });
    if ((current.recordset[0].Status || '').trim() !== 'Requested') {
      return res.status(400).json({ error: 'ECR can only be rejected when status is Requested' });
    }
    const username = getUsername(req);
    await pool.request()
      .input('id', sql.Int, id)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.EngineeringChangeRequests
        SET Status = 'Rejected', ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        WHERE Id = @id
      `);
    const updated = await pool.request().input('id', sql.Int, id).query(ECR_SELECT + ' WHERE e.Id = @id');
    res.json(aggregateEcrRows(updated.recordset)[0]);
  } catch (err) {
    console.error('POST/PATCH /api/ecrs/:id/reject error:', err);
    res.status(500).json({ error: 'Failed to reject ECR' });
  }
}

// Workflow routes (must be before /:id). Support both PATCH and POST for compatibility.
router.patch('/:id/submit', requirePermission('ecrs', 'edit'), handleSubmit);
router.post('/:id/submit', requirePermission('ecrs', 'edit'), handleSubmit);
router.patch('/:id/approve', requirePermission('ecrs', 'edit'), handleApprove);
router.post('/:id/approve', requirePermission('ecrs', 'edit'), handleApprove);
router.patch('/:id/reject', requirePermission('ecrs', 'edit'), handleReject);
router.post('/:id/reject', requirePermission('ecrs', 'edit'), handleReject);

router.get('/:id', requirePermission('ecrs', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTable(pool);
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(ECR_SELECT + ' WHERE e.Id = @id');
    const aggregated = aggregateEcrRows(result.recordset);
    if (aggregated.length === 0) {
      return res.status(404).json({ error: 'ECR not found' });
    }
    res.json(aggregated[0]);
  } catch (err) {
    console.error('GET /api/ecrs/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch ECR' });
  }
});

router.post('/', requirePermission('ecrs', 'create'), async (req, res) => {
  try {
    const {
      ProjectId, DocumentId, DocumentIds,
      ChangeType, RequesterType, RequestedByPerson,
      RequestDate, DueDate, Status, ApproverEmail, Description, ResponderComments
    } = req.body;
    const username = getUsername(req);

    const projectId = ProjectId != null ? parseInt(ProjectId, 10) : NaN;
    const rawIds = DocumentIds != null
      ? (Array.isArray(DocumentIds) ? DocumentIds : [DocumentIds]).map(id => parseInt(id, 10)).filter(n => Number.isInteger(n) && n > 0)
      : (DocumentId != null && Number.isInteger(parseInt(DocumentId, 10)) ? [parseInt(DocumentId, 10)] : []);
    if (!Number.isInteger(projectId) || projectId < 1) return res.status(400).json({ error: 'ProjectId is required and must be a positive integer' });
    const hadDocumentPayload = (DocumentIds != null && (Array.isArray(DocumentIds) ? DocumentIds.length : 1)) || (DocumentId != null && DocumentId !== '');
    if (rawIds.length === 0) {
      return res.status(400).json({
        error: hadDocumentPayload
          ? 'DocumentId is required and must be a positive integer'
          : 'At least one document is required. Send DocumentId or DocumentIds (array).'
      });
    }

    const pool = await getPool();
    await ensureTable(pool);

    const ecrResult = await pool.request()
      .input('ProjectId', sql.Int, projectId)
      .input('ChangeType', sql.NVarChar(200), ChangeType || null)
      .input('RequesterType', sql.NVarChar(100), RequesterType || null)
      .input('RequestedByPerson', sql.NVarChar(200), RequestedByPerson || null)
      .input('RequestDate', sql.Date, RequestDate || null)
      .input('DueDate', sql.Date, DueDate || null)
      .input('Status', sql.NVarChar(50), Status || 'Draft')
      .input('ApproverEmail', sql.NVarChar(256), ApproverEmail && String(ApproverEmail).trim() ? String(ApproverEmail).trim() : null)
      .input('Description', sql.NVarChar(sql.MAX), Description || null)
      .input('ResponderComments', sql.NVarChar(sql.MAX), ResponderComments || null)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.EngineeringChangeRequests
        (ProjectId, EcrNumber, ChangeType, RequesterType, RequestedByPerson,
         RequestDate, DueDate, Status, ApproverEmail, Description, ResponderComments, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        SELECT @ProjectId,
               ISNULL((SELECT MAX(EcrNumber) FROM dbo.EngineeringChangeRequests WHERE ProjectId = @ProjectId), 0) + 1,
               @ChangeType, @RequesterType, @RequestedByPerson,
               @RequestDate, @DueDate, @Status, @ApproverEmail, @Description, @ResponderComments, @CreatedBy, @CreatedBy
      `);

    const newEcr = ecrResult.recordset[0];

    for (const docId of rawIds) {
      await pool.request()
        .input('EcrId', sql.Int, newEcr.Id)
        .input('DocumentId', sql.Int, docId)
        .input('AddedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.ECRDocuments (EcrId, DocumentId, AddedBy)
          VALUES (@EcrId, @DocumentId, @AddedBy)
        `);
    }

    const fullResult = await pool.request()
      .input('id', sql.Int, newEcr.Id)
      .query(ECR_SELECT + ' WHERE e.Id = @id');

    res.status(201).json(aggregateEcrRows(fullResult.recordset)[0]);
  } catch (err) {
    console.error('POST /api/ecrs error:', err);
    res.status(500).json({ error: 'Failed to create ECR' });
  }
});

router.put('/:id', requirePermission('ecrs', 'edit'), async (req, res) => {
  try {
    const {
      ChangeType, RequesterType, RequestedByPerson,
      RequestDate, DueDate, Status, ApproverEmail, ResubmittalRequired, AsBuiltRequired,
      Description, ResponderComments
    } = req.body;
    const username = getUsername(req);

    const pool = await getPool();
    await ensureTable(pool);

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ChangeType', sql.NVarChar(200), ChangeType || null)
      .input('RequesterType', sql.NVarChar(100), RequesterType || null)
      .input('RequestedByPerson', sql.NVarChar(200), RequestedByPerson || null)
      .input('RequestDate', sql.Date, RequestDate || null)
      .input('DueDate', sql.Date, DueDate || null)
      .input('Status', sql.NVarChar(50), Status || 'Draft')
      .input('ApproverEmail', sql.NVarChar(256), ApproverEmail !== undefined && ApproverEmail !== null && String(ApproverEmail).trim() ? String(ApproverEmail).trim() : null)
      .input('ResubmittalRequired', sql.Bit, ResubmittalRequired === true || ResubmittalRequired === 1 ? 1 : 0)
      .input('AsBuiltRequired', sql.Bit, AsBuiltRequired === true || AsBuiltRequired === 1 ? 1 : 0)
      .input('Description', sql.NVarChar(sql.MAX), Description || null)
      .input('ResponderComments', sql.NVarChar(sql.MAX), ResponderComments || null)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.EngineeringChangeRequests
        SET ChangeType = @ChangeType, RequesterType = @RequesterType,
            RequestedByPerson = @RequestedByPerson, RequestDate = @RequestDate,
            DueDate = @DueDate,
            Status = @Status, ApproverEmail = @ApproverEmail, ResubmittalRequired = @ResubmittalRequired, AsBuiltRequired = @AsBuiltRequired,
            Description = @Description,
            ResponderComments = @ResponderComments,
            ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        WHERE Id = @id
      `);

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'ECR not found' });
    }

    const updated = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(ECR_SELECT + ' WHERE e.Id = @id');
    res.json(aggregateEcrRows(updated.recordset)[0]);
  } catch (err) {
    console.error('PUT /api/ecrs/:id error:', err);
    res.status(500).json({ error: 'Failed to update ECR' });
  }
});

router.delete('/:id', requirePermission('ecrs', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTable(pool);

    // ECRDocuments cascade-deletes via FK, but be explicit for safety
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.ECRDocuments WHERE EcrId = @id');

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.EngineeringChangeRequests WHERE Id = @id');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'ECR not found' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/ecrs/:id error:', err);
    res.status(500).json({ error: 'Failed to delete ECR' });
  }
});

module.exports = router;
