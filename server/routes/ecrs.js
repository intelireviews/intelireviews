const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

function getOid(req) {
  return req.user && req.user.oid;
}

async function sendNotification(pool, { recipientMemberId, recipientOid, projectId, type, entityType, entityId, title, message }) {
  try {
    const check = await pool.request().query(`SELECT OBJECT_ID('dbo.Notifications') AS tid`);
    if (!check.recordset[0].tid) return;
    await pool.request()
      .input('recipientMemberId', sql.Int, recipientMemberId)
      .input('recipientOid', sql.NVarChar(100), recipientOid || null)
      .input('projectId', sql.Int, projectId || null)
      .input('type', sql.NVarChar(50), type)
      .input('entityType', sql.NVarChar(50), entityType || null)
      .input('entityId', sql.Int, entityId || null)
      .input('title', sql.NVarChar(500), title)
      .input('message', sql.NVarChar(sql.MAX), message || null)
      .query(`
        INSERT INTO dbo.Notifications
          (RecipientMemberId, RecipientOid, ProjectId, NotificationType, EntityType, EntityId, Title, Message)
        VALUES
          (@recipientMemberId, @recipientOid, @projectId, @type, @entityType, @entityId, @title, @message)
      `);
  } catch (err) {
    console.error('sendNotification (ecrs) error:', err.message);
  }
}

async function sendActionItem(pool, { assigneeMemberId, assigneeOid, projectId, entityType, entityId, actionType, title, description, dueDate, priority }) {
  try {
    const check = await pool.request().query(`SELECT OBJECT_ID('dbo.UserActionItems') AS tid`);
    if (!check.recordset[0].tid) return;
    await pool.request()
      .input('assigneeMemberId', sql.Int, assigneeMemberId)
      .input('assigneeOid', sql.NVarChar(100), assigneeOid || null)
      .input('projectId', sql.Int, projectId || null)
      .input('entityType', sql.NVarChar(50), entityType)
      .input('entityId', sql.Int, entityId)
      .input('actionType', sql.NVarChar(50), actionType)
      .input('title', sql.NVarChar(500), title)
      .input('description', sql.NVarChar(sql.MAX), description || null)
      .input('dueDate', sql.Date, dueDate || null)
      .input('priority', sql.NVarChar(20), priority || 'Normal')
      .query(`
        INSERT INTO dbo.UserActionItems
          (AssigneeMemberId, AssigneeOid, ProjectId, EntityType, EntityId, ActionType, Title, Description, DueDate, Priority)
        VALUES
          (@assigneeMemberId, @assigneeOid, @projectId, @entityType, @entityId, @actionType, @title, @description, @dueDate, @priority)
      `);
  } catch (err) {
    console.error('sendActionItem (ecrs) error:', err.message);
  }
}

async function getCurrentMemberByOid(pool, oid) {
  if (!oid) return null;
  const r = await pool.request()
    .input('oid', sql.NVarChar(100), oid)
    .query('SELECT Id, DisplayName, Email, AzureAdOid FROM dbo.Members WHERE AzureAdOid = @oid');
  return r.recordset.length > 0 ? r.recordset[0] : null;
}

async function getMemberByEmail(pool, email) {
  if (!email) return null;
  const r = await pool.request()
    .input('email', sql.NVarChar(256), email)
    .query('SELECT Id, DisplayName, Email, AzureAdOid FROM dbo.Members WHERE Email = @email');
  return r.recordset.length > 0 ? r.recordset[0] : null;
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

    // Add ApproverEmail if missing (person to approve/reject when status is Pending Response)
    const approverCol = await pool.request().query(`
      SELECT COUNT(*) AS cnt FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.EngineeringChangeRequests') AND name = 'ApproverEmail'
    `);
    if (approverCol.recordset[0].cnt === 0) {
      await pool.request().query(`ALTER TABLE dbo.EngineeringChangeRequests ADD ApproverEmail NVARCHAR(256) NULL`);
      console.log('EngineeringChangeRequests: added ApproverEmail column');
    }

    // ECR Audit Log table
    const auditCheck = await pool.request().query(`SELECT OBJECT_ID('dbo.ECRAuditLog') AS tid`);
    if (!auditCheck.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.ECRAuditLog (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          EcrId INT NOT NULL,
          Action NVARCHAR(100) NOT NULL,
          PerformedBy NVARCHAR(200) NOT NULL,
          Details NVARCHAR(MAX) NULL,
          FieldChanges NVARCHAR(MAX) NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_ECRAudit_ECR FOREIGN KEY (EcrId) REFERENCES dbo.EngineeringChangeRequests(Id) ON DELETE CASCADE
        )
      `);
      console.log('ECRAuditLog: created table');
    }
  } catch (err) {
    if (err.message && !/already exists|Object name.*already exists/i.test(err.message)) {
      throw err;
    }
  }
  initialized = true;
}

async function logEcrAudit(pool, { ecrId, action, performedBy, details, fieldChanges }) {
  await pool.request()
    .input('ecrId', sql.Int, ecrId)
    .input('action', sql.NVarChar(100), action)
    .input('performedBy', sql.NVarChar(200), performedBy)
    .input('details', sql.NVarChar(sql.MAX), details || null)
    .input('fieldChanges', sql.NVarChar(sql.MAX), fieldChanges ? JSON.stringify(fieldChanges) : null)
    .query(`
      INSERT INTO dbo.ECRAuditLog (EcrId, Action, PerformedBy, Details, FieldChanges)
      VALUES (@ecrId, @action, @performedBy, @details, @fieldChanges)
    `);
}

/** Complete any active ECR workflow when approve/reject is done via Section II. Keeps workflow in sync. */
async function completeEcrWorkflow(pool, ecrId, decision, username, details) {
  try {
    const wfCheck = await pool.request().query(`SELECT OBJECT_ID('dbo.ApprovalWorkflows') AS tid`);
    if (!wfCheck.recordset[0]?.tid) return;

    const wfResult = await pool.request()
      .input('entityId', sql.Int, ecrId)
      .query(`
        SELECT * FROM dbo.ApprovalWorkflows
        WHERE EntityType = 'ECR' AND EntityId = @entityId AND Status IN ('Pending', 'InProgress')
      `);
    if (!wfResult.recordset.length) return;

    const workflow = wfResult.recordset[0];
    const wfStatus = decision === 'Approved' ? 'Approved' : 'Rejected';
    const auditAction = decision === 'Approved' ? 'WorkflowApproved' : 'WorkflowRejected';

    await pool.request()
      .input('id', sql.Int, workflow.Id)
      .input('username', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.ApprovalWorkflows
        SET Status = @wfStatus, CompletedDate = GETDATE(), ModifiedBy = @username, ModifiedDate = GETDATE()
        WHERE Id = @id
      `);

    const activeStep = await pool.request()
      .input('workflowId', sql.Int, workflow.Id)
      .query(`SELECT Id FROM dbo.ApprovalWorkflowSteps WHERE WorkflowId = @workflowId AND Status = 'InProgress'`);

    if (activeStep.recordset.length > 0) {
      await pool.request()
        .input('stepId', sql.Int, activeStep.recordset[0].Id)
        .input('decision', sql.NVarChar(50), decision)
        .input('comments', sql.NVarChar(sql.MAX), details || null)
        .query(`
          UPDATE dbo.ApprovalWorkflowSteps
          SET Status = @decision, Decision = @decision, DecisionDate = GETDATE(), DecisionComments = @comments, ModifiedDate = GETDATE()
          WHERE Id = @stepId
        `);
    }

    await pool.request()
      .input('workflowId', sql.Int, workflow.Id)
      .query(`
        UPDATE dbo.ApprovalWorkflowSteps
        SET Status = 'Skipped', ModifiedDate = GETDATE()
        WHERE WorkflowId = @workflowId AND Status = 'Pending'
      `);

    const walCheck = await pool.request().query(`SELECT OBJECT_ID('dbo.WorkflowAuditLog') AS tid`);
    if (walCheck.recordset[0]?.tid) {
      await pool.request()
        .input('workflowId', sql.Int, workflow.Id)
        .input('action', sql.NVarChar(100), auditAction)
        .input('performedBy', sql.NVarChar(200), username)
        .input('details', sql.NVarChar(sql.MAX), details || (decision === 'Approved' ? 'Approved via Section II - Responder.' : 'Rejected via Section II - Responder.'))
        .query(`
          INSERT INTO dbo.WorkflowAuditLog (WorkflowId, WorkflowStepId, Action, PerformedBy, Details)
          VALUES (@workflowId, NULL, @action, @performedBy, @details)
        `);
    }
  } catch (err) {
    console.error('completeEcrWorkflow error (non-fatal):', err.message);
  }
}

const TRACKED_FIELDS = ['ChangeType', 'RequesterType', 'RequestedByPerson', 'RequestDate',
  'DueDate', 'Status', 'ApproverEmail', 'ResubmittalRequired', 'AsBuiltRequired', 'Description', 'ResponderComments'];

function diffFields(oldRow, newBody) {
  const changes = [];
  for (const field of TRACKED_FIELDS) {
    const oldVal = oldRow[field] != null ? String(oldRow[field]).trim() : '';
    let newVal = newBody[field];
    if (newVal == null || newVal === undefined) newVal = '';
    newVal = String(newVal).trim();
    if (field === 'ResubmittalRequired' || field === 'AsBuiltRequired') {
      const oldBool = !!(oldRow[field]);
      const newBool = newBody[field] === true || newBody[field] === 1;
      if (oldBool !== newBool) changes.push({ field, from: oldBool, to: newBool });
    } else if (oldVal !== newVal) {
      const from = oldVal.length > 200 ? oldVal.slice(0, 200) + '...' : oldVal;
      const to = newVal.length > 200 ? newVal.slice(0, 200) + '...' : newVal;
      changes.push({ field, from: from || '(empty)', to: to || '(empty)' });
    }
  }
  return changes.length > 0 ? changes : null;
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
      .query('SELECT Id, Status, ProjectId, EcrNumber, DueDate FROM dbo.EngineeringChangeRequests WHERE Id = @id');
    if (!current.recordset.length) return res.status(404).json({ error: 'ECR not found' });
    if ((current.recordset[0].Status || '').trim() !== 'Draft') {
      return res.status(400).json({ error: 'ECR can only be submitted when status is Draft' });
    }
    const ecr = current.recordset[0];
    const username = getUsername(req);
    const oid = getOid(req);
    await pool.request()
      .input('id', sql.Int, id)
      .input('ApproverEmail', sql.NVarChar(256), ApproverEmail && String(ApproverEmail).trim() ? String(ApproverEmail).trim() : null)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.EngineeringChangeRequests
        SET Status = 'Pending Response', ApproverEmail = @ApproverEmail, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        WHERE Id = @id
      `);
    await logEcrAudit(pool, {
      ecrId: id,
      action: 'Submitted',
      performedBy: username,
      details: `Status changed from Draft to Pending Response.${ApproverEmail ? ' Approver: ' + ApproverEmail : ''}`
    });

    const currentMember = await getCurrentMemberByOid(pool, oid);
    const submitterName = currentMember ? currentMember.DisplayName : username;
    const ecrLabel = `ECR ${String(ecr.EcrNumber).padStart(3, '0')}`;

    if (ApproverEmail) {
      const approver = await getMemberByEmail(pool, ApproverEmail.trim());
      if (approver) {
        await sendNotification(pool, {
          recipientMemberId: approver.Id,
          recipientOid: approver.AzureAdOid,
          projectId: ecr.ProjectId,
          type: 'ApprovalRequest',
          entityType: 'ECR',
          entityId: id,
          title: `${ecrLabel} submitted for your approval`,
          message: `${submitterName} has submitted ${ecrLabel} and is awaiting your review.`
        });
        await sendActionItem(pool, {
          assigneeMemberId: approver.Id,
          assigneeOid: approver.AzureAdOid,
          projectId: ecr.ProjectId,
          entityType: 'ECR',
          entityId: id,
          actionType: 'PendingResponse',
          title: `Approve ${ecrLabel}`,
          description: `${submitterName} has submitted ${ecrLabel} for your approval.`,
          dueDate: ecr.DueDate || null,
          priority: 'Normal'
        });
      }
    }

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
    const comments = (req.body && (req.body.comments || req.body.Comments)) ? String(req.body.comments || req.body.Comments).trim() || null : null;
    const pool = await getPool();
    await ensureTable(pool);
    const current = await pool.request()
      .input('id', sql.Int, id)
      .query('SELECT Id, Status, ProjectId, EcrNumber, CreatedBy, DueDate FROM dbo.EngineeringChangeRequests WHERE Id = @id');
    if (!current.recordset.length) return res.status(404).json({ error: 'ECR not found' });
    if ((current.recordset[0].Status || '').trim() !== 'Pending Response') {
      return res.status(400).json({ error: 'ECR can only be approved when status is Pending Response' });
    }
    const ecr = current.recordset[0];
    const username = getUsername(req);
    const oid = getOid(req);
    const updateRequest = pool.request()
      .input('id', sql.Int, id)
      .input('ModifiedBy', sql.NVarChar(100), username);
    if (comments) {
      updateRequest.input('ResponderComments', sql.NVarChar(sql.MAX), comments);
    }
    await updateRequest.query(comments
      ? `
        UPDATE dbo.EngineeringChangeRequests
        SET Status = 'Approved', ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE(),
            ResponderComments = @ResponderComments
        WHERE Id = @id
      `
      : `
        UPDATE dbo.EngineeringChangeRequests
        SET Status = 'Approved', ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        WHERE Id = @id
      `
    );
    await logEcrAudit(pool, {
      ecrId: id,
      action: 'Approved',
      performedBy: username,
      details: 'Status changed from Pending Response to Approved.'
    });

    await completeEcrWorkflow(pool, id, 'Approved', username, 'Approved via Section II - Responder.');

    const approverMember = await getCurrentMemberByOid(pool, oid);
    const approverName = approverMember ? approverMember.DisplayName : username;
    const ecrLabel = `ECR ${String(ecr.EcrNumber).padStart(3, '0')}`;
    const creator = await getMemberByEmail(pool, ecr.CreatedBy);
    if (creator) {
      await sendNotification(pool, {
        recipientMemberId: creator.Id,
        recipientOid: creator.AzureAdOid,
        projectId: ecr.ProjectId,
        type: 'ApprovalDecision',
        entityType: 'ECR',
        entityId: id,
        title: `${ecrLabel} has been approved`,
        message: `${approverName} approved ${ecrLabel}.`
      });
    }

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
    const comments = (req.body && (req.body.comments || req.body.Comments)) ? String(req.body.comments || req.body.Comments).trim() : null;
    const pool = await getPool();
    await ensureTable(pool);
    const current = await pool.request()
      .input('id', sql.Int, id)
      .query('SELECT Id, Status, ProjectId, EcrNumber, CreatedBy FROM dbo.EngineeringChangeRequests WHERE Id = @id');
    if (!current.recordset.length) return res.status(404).json({ error: 'ECR not found' });
    if ((current.recordset[0].Status || '').trim() !== 'Pending Response') {
      return res.status(400).json({ error: 'ECR can only be rejected when status is Pending Response' });
    }
    const ecr = current.recordset[0];
    const username = getUsername(req);
    const oid = getOid(req);
    await pool.request()
      .input('id', sql.Int, id)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .input('ResponderComments', sql.NVarChar(sql.MAX), comments || null)
      .query(`
        UPDATE dbo.EngineeringChangeRequests
        SET Status = 'Rejected', ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE(),
            ResponderComments = @ResponderComments
        WHERE Id = @id
      `);
    const auditDetails = comments
      ? `ECR rejected. Status changed from Pending Response to Rejected. Comments: ${comments}`
      : 'ECR rejected. Status changed from Pending Response to Rejected.';
    await logEcrAudit(pool, {
      ecrId: id,
      action: 'Rejected',
      performedBy: username,
      details: auditDetails
    });

    await completeEcrWorkflow(pool, id, 'Rejected', username, comments || 'Rejected via Section II - Responder.');

    const rejectorMember = await getCurrentMemberByOid(pool, oid);
    const rejectorName = rejectorMember ? rejectorMember.DisplayName : username;
    const ecrLabel = `ECR ${String(ecr.EcrNumber).padStart(3, '0')}`;
    const creator = await getMemberByEmail(pool, ecr.CreatedBy);

    if (creator) {
      const rejectMsg = comments
        ? `${rejectorName} rejected ${ecrLabel}: ${comments}`
        : `${rejectorName} rejected ${ecrLabel}. Please review and revise.`;
      await sendNotification(pool, {
        recipientMemberId: creator.Id,
        recipientOid: creator.AzureAdOid,
        projectId: ecr.ProjectId,
        type: 'ApprovalDecision',
        entityType: 'ECR',
        entityId: id,
        title: `${ecrLabel} has been rejected`,
        message: rejectMsg
      });
    }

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

router.get('/:id/audit', requirePermission('ecrs', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTable(pool);
    const ecrId = parseInt(req.params.id, 10);

    // ECR-level audit entries
    const ecrAudit = await pool.request()
      .input('ecrId', sql.Int, ecrId)
      .query('SELECT * FROM dbo.ECRAuditLog WHERE EcrId = @ecrId');
    const ecrEntries = ecrAudit.recordset.map(row => ({
      Id: row.Id,
      Source: 'ECR',
      Action: row.Action,
      PerformedBy: row.PerformedBy,
      Details: row.Details,
      FieldChanges: row.FieldChanges ? JSON.parse(row.FieldChanges) : null,
      CreatedDate: row.CreatedDate,
    }));

    // Workflow audit entries linked to this ECR
    let wfEntries = [];
    try {
      const wfCheck = await pool.request().query(`SELECT OBJECT_ID('dbo.WorkflowAuditLog') AS tid`);
      if (wfCheck.recordset[0].tid) {
        const wfAudit = await pool.request()
          .input('entityType', sql.NVarChar(50), 'ECR')
          .input('entityId', sql.Int, ecrId)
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

    const combined = [...ecrEntries, ...wfEntries]
      .sort((a, b) => new Date(b.CreatedDate) - new Date(a.CreatedDate));

    res.json(combined);
  } catch (err) {
    console.error('GET /api/ecrs/:id/audit error:', err);
    res.status(500).json({ error: 'Failed to fetch audit trail' });
  }
});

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

    // Block ECR creation for non-linkable TASK documents
    if (rawIds.length > 0) {
      const placeholders = rawIds.map((_, i) => `@did${i}`).join(',');
      const taskDocReq = pool.request();
      rawIds.forEach((id, i) => taskDocReq.input(`did${i}`, sql.Int, id));
      const taskDocCheck = await taskDocReq.query(`SELECT Id, DocTypeId FROM dbo.Documents WHERE Id IN (${placeholders}) AND DocTypeId = 'TASK'`);
      if (taskDocCheck.recordset.length > 0) {
        return res.status(400).json({ error: 'Cannot create an Engineering Change Request for non-linkable task type documents.' });
      }
    }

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

    const created = aggregateEcrRows(fullResult.recordset)[0];
    await logEcrAudit(pool, {
      ecrId: newEcr.Id,
      action: 'Created',
      performedBy: username,
      details: `ECR ${String(newEcr.EcrNumber).padStart(3, '0')} created with ${rawIds.length} document(s). Status: ${Status || 'Draft'}.`
    });

    res.status(201).json(created);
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

    const oldResult = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM dbo.EngineeringChangeRequests WHERE Id = @id');
    const oldRow = oldResult.recordset[0];
    if (!oldRow) return res.status(404).json({ error: 'ECR not found' });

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

    const fieldChanges = diffFields(oldRow, req.body);
    const changeSummary = fieldChanges
      ? fieldChanges.map(c => `${c.field}: "${c.from}" → "${c.to}"`).join('; ')
      : 'No field changes detected';
    await logEcrAudit(pool, {
      ecrId: parseInt(req.params.id, 10),
      action: 'Updated',
      performedBy: username,
      details: changeSummary,
      fieldChanges
    });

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
    const username = getUsername(req);
    const ecrId = parseInt(req.params.id, 10);

    const existing = await pool.request()
      .input('id', sql.Int, ecrId)
      .query('SELECT EcrNumber, Status FROM dbo.EngineeringChangeRequests WHERE Id = @id');
    const ecrInfo = existing.recordset[0];

    // Log before delete (cascade will remove audit too, but we log for the session)
    if (ecrInfo) {
      await logEcrAudit(pool, {
        ecrId,
        action: 'Deleted',
        performedBy: username,
        details: `ECR ${String(ecrInfo.EcrNumber).padStart(3, '0')} (Status: ${ecrInfo.Status}) deleted.`
      });
    }

    await pool.request()
      .input('id', sql.Int, ecrId)
      .query('DELETE FROM dbo.ECRDocuments WHERE EcrId = @id');

    const result = await pool.request()
      .input('id', sql.Int, ecrId)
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
