const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { uploadFile, downloadFileBuffer, deleteFile, streamFileToResponse } = require('../services/blobStorage');
const graph = require('../graph');


function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

function getOid(req) {
  return req.user && req.user.oid;
}

async function getDocumentRollbackStatusId(pool, documentId) {
  const docResult = await pool.request()
    .input('docId', sql.Int, documentId)
    .query('SELECT RevInternal FROM dbo.Documents WHERE Id = @docId');
  const rev = (docResult.recordset[0]?.RevInternal || '').toUpperCase().trim();
  const isRevision = rev.length > 0 && rev !== 'A';
  const statusName = isRevision ? 'In Revision' : 'In Progress';
  const statusResult = await pool.request()
    .input('StatusName', sql.NVarChar(150), statusName)
    .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
  return statusResult.recordset.length > 0 ? statusResult.recordset[0].Id : null;
}

let initialized = false;
async function ensureTables(pool) {
  if (initialized) return;
  try {
    const check = (name) => pool.request().query(`SELECT OBJECT_ID('dbo.${name}') AS tid`);

    const [wf, ws, notif, ai, wal, wa] = await Promise.all([
      check('ApprovalWorkflows'),
      check('ApprovalWorkflowSteps'),
      check('Notifications'),
      check('UserActionItems'),
      check('WorkflowAuditLog'),
      check('WorkflowAnnotations')
    ]);

    if (!wf.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.ApprovalWorkflows (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          ProjectId INT NOT NULL,
          EntityType NVARCHAR(50) NOT NULL,
          EntityId INT NOT NULL,
          Status NVARCHAR(50) NOT NULL DEFAULT 'Pending',
          InitiatedByMemberId INT NULL,
          InitiatedByName NVARCHAR(200) NOT NULL,
          InitiatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CompletedDate DATETIME2 NULL,
          DueDate DATE NULL,
          Comments NVARCHAR(MAX) NULL,
          CreatedBy NVARCHAR(100) NOT NULL DEFAULT 'system',
          ModifiedBy NVARCHAR(100) NOT NULL DEFAULT 'system',
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_AW_Projects FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id)
        )
      `);
      console.log('ApprovalWorkflows: created table');
    } else {
      const wfColCheck = await pool.request().query(`
        SELECT name FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ApprovalWorkflows') AND name = 'PreviousDocumentStatusId'
      `);
      if ((wfColCheck.recordset || []).length === 0) {
        await pool.request().query(`ALTER TABLE dbo.ApprovalWorkflows ADD PreviousDocumentStatusId INT NULL`);
        console.log('ApprovalWorkflows: added PreviousDocumentStatusId column');
      }
      const snapColCheck = await pool.request().query(`
        SELECT name FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ApprovalWorkflows') AND name = 'SnapshotDocLink'
      `);
      if ((snapColCheck.recordset || []).length === 0) {
        await pool.request().query(`ALTER TABLE dbo.ApprovalWorkflows ADD SnapshotDocLink NVARCHAR(500) NULL, SnapshotDocVersionId NVARCHAR(200) NULL`);
        console.log('ApprovalWorkflows: added SnapshotDocLink, SnapshotDocVersionId columns');
      }
    }

    if (!ws.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.ApprovalWorkflowSteps (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          WorkflowId INT NOT NULL,
          StepOrder INT NOT NULL DEFAULT 1,
          ApproverMemberId INT NOT NULL,
          ApproverName NVARCHAR(200) NULL,
          StepType NVARCHAR(50) NOT NULL DEFAULT 'Approval',
          Status NVARCHAR(50) NOT NULL DEFAULT 'Pending',
          Decision NVARCHAR(50) NULL,
          DecisionDate DATETIME2 NULL,
          DecisionComments NVARCHAR(MAX) NULL,
          RejectionMarkupJson NVARCHAR(MAX) NULL,
          SignatureType NVARCHAR(50) NULL,
          SignatureData NVARCHAR(MAX) NULL,
          SignatureCertificate NVARCHAR(500) NULL,
          SignedAt DATETIME2 NULL,
          DueDate DATE NULL,
          ReminderSent BIT NOT NULL DEFAULT 0,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_AWS_Workflow FOREIGN KEY (WorkflowId) REFERENCES dbo.ApprovalWorkflows(Id) ON DELETE CASCADE
        )
      `);
      console.log('ApprovalWorkflowSteps: created table');
    } else {
      const colCheck = await pool.request().query(`
        SELECT name FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ApprovalWorkflowSteps') AND name IN ('RejectionMarkupJson','SignatureType','SignatureData','SignatureCertificate','SignedAt')
      `);
      const existing = (colCheck.recordset || []).map((r) => r.name);
      if (!existing.includes('RejectionMarkupJson')) {
        await pool.request().query(`ALTER TABLE dbo.ApprovalWorkflowSteps ADD RejectionMarkupJson NVARCHAR(MAX) NULL`);
        console.log('ApprovalWorkflowSteps: added RejectionMarkupJson column');
      }
      if (!existing.includes('SignatureType')) {
        await pool.request().query(`ALTER TABLE dbo.ApprovalWorkflowSteps ADD SignatureType NVARCHAR(50) NULL`);
        console.log('ApprovalWorkflowSteps: added SignatureType column');
      }
      if (!existing.includes('SignatureData')) {
        await pool.request().query(`ALTER TABLE dbo.ApprovalWorkflowSteps ADD SignatureData NVARCHAR(MAX) NULL`);
        console.log('ApprovalWorkflowSteps: added SignatureData column');
      }
      if (!existing.includes('SignatureCertificate')) {
        await pool.request().query(`ALTER TABLE dbo.ApprovalWorkflowSteps ADD SignatureCertificate NVARCHAR(500) NULL`);
        console.log('ApprovalWorkflowSteps: added SignatureCertificate column');
      }
      if (!existing.includes('SignedAt')) {
        await pool.request().query(`ALTER TABLE dbo.ApprovalWorkflowSteps ADD SignedAt DATETIME2 NULL`);
        console.log('ApprovalWorkflowSteps: added SignedAt column');
      }
    }

    if (!notif.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.Notifications (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          RecipientMemberId INT NOT NULL,
          RecipientOid NVARCHAR(100) NULL,
          ProjectId INT NULL,
          NotificationType NVARCHAR(50) NOT NULL,
          EntityType NVARCHAR(50) NULL,
          EntityId INT NULL,
          WorkflowId INT NULL,
          WorkflowStepId INT NULL,
          Title NVARCHAR(500) NOT NULL,
          Message NVARCHAR(MAX) NULL,
          IsRead BIT NOT NULL DEFAULT 0,
          ReadDate DATETIME2 NULL,
          ActionUrl NVARCHAR(500) NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE()
        )
      `);
      console.log('Notifications: created table');
    }

    if (!ai.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.UserActionItems (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          AssigneeMemberId INT NOT NULL,
          AssigneeOid NVARCHAR(100) NULL,
          ProjectId INT NULL,
          EntityType NVARCHAR(50) NOT NULL,
          EntityId INT NOT NULL,
          WorkflowId INT NULL,
          WorkflowStepId INT NULL,
          ActionType NVARCHAR(50) NOT NULL,
          Title NVARCHAR(500) NOT NULL,
          Description NVARCHAR(MAX) NULL,
          DueDate DATE NULL,
          Priority NVARCHAR(20) NULL DEFAULT 'Normal',
          Status NVARCHAR(50) NOT NULL DEFAULT 'Open',
          CompletedDate DATETIME2 NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE()
        )
      `);
      console.log('UserActionItems: created table');
    }

    if (!wal.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.WorkflowAuditLog (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          WorkflowId INT NOT NULL,
          WorkflowStepId INT NULL,
          Action NVARCHAR(100) NOT NULL,
          PerformedBy NVARCHAR(200) NOT NULL,
          Details NVARCHAR(MAX) NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_WAL_Workflow FOREIGN KEY (WorkflowId) REFERENCES dbo.ApprovalWorkflows(Id) ON DELETE CASCADE
        )
      `);
      console.log('WorkflowAuditLog: created table');
    }

    if (!wa.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.WorkflowAnnotations (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          WorkflowId INT NOT NULL,
          DocumentId INT NOT NULL,
          AnnotationBlobLink NVARCHAR(500) NOT NULL,
          AnnotationBlobVersionId NVARCHAR(100) NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_WA_Workflow FOREIGN KEY (WorkflowId) REFERENCES dbo.ApprovalWorkflows(Id) ON DELETE CASCADE,
          CONSTRAINT UQ_WA_WorkflowDoc UNIQUE (WorkflowId, DocumentId)
        )
      `);
      console.log('WorkflowAnnotations: created table');
    }

    initialized = true;
  } catch (err) {
    console.error('ensureTables (workflows) error:', err);
  }
}

async function getCurrentMember(pool, oid) {
  if (!oid) return null;
  const r = await pool.request()
    .input('oid', sql.NVarChar(100), oid)
    .query('SELECT Id, DisplayName, Email FROM dbo.Members WHERE AzureAdOid = @oid');
  return r.recordset.length > 0 ? r.recordset[0] : null;
}

async function checkAccountAdmin(pool, oid, email) {
  const adminParts = ["SELECT 1 FROM dbo.Members WHERE AzureAdOid = @oid AND AccountRole = 'account_admin'"];
  const appAdminExists = await pool.request().query("SELECT OBJECT_ID('dbo.AppAdmin', 'U') AS tid");
  if (appAdminExists.recordset[0]?.tid != null) {
    adminParts.push("SELECT 1 FROM dbo.AppAdmin WHERE AzureAdOid = @oid");
  }
  const adminCheck = await pool.request()
    .input('oid', sql.NVarChar(100), oid)
    .query(adminParts.join(' UNION ALL '));
  if (adminCheck.recordset.length > 0) return true;
  if (email) {
    const r = await pool.request()
      .input('email', sql.NVarChar(200), email)
      .query("SELECT 1 FROM dbo.Members WHERE Email = @email AND AccountRole = 'account_admin'");
    if (r.recordset.length > 0) return true;
  }
  return false;
}

async function hasRfisAdminForProject(pool, memberId, projectId) {
  const pmExists = await pool.request().query("SELECT OBJECT_ID('dbo.ProjectMembers', 'U') AS tid");
  const rtpExists = await pool.request().query("SELECT OBJECT_ID('dbo.RoleTemplatePermissions', 'U') AS tid");
  if (pmExists.recordset[0]?.tid == null || rtpExists.recordset[0]?.tid == null) return false;
  const r = await pool.request()
    .input('memberId', sql.Int, memberId)
    .input('projectId', sql.Int, projectId)
    .input('module', sql.NVarChar(50), 'rfis')
    .query(`
      SELECT rtp.AccessLevel
      FROM dbo.ProjectMembers pm
      JOIN dbo.RoleTemplatePermissions rtp ON rtp.RoleTemplateId = pm.RoleTemplateId
      WHERE pm.MemberId = @memberId AND pm.ProjectId = @projectId AND rtp.Module = @module
    `);
  const levels = { none: 0, view: 1, create: 2, edit: 3, admin: 4 };
  return r.recordset.some(row => (levels[row.AccessLevel] || 0) >= 4);
}

const APP_BASE_URL = process.env.MSAL_REDIRECT_URI || 'https://inteliplanning.azurewebsites.net';
const EMAIL_SENDER = process.env.INVITE_SENDER_EMAIL || 'admin@intelireviews.com';

async function createNotification(pool, { recipientMemberId, recipientOid, projectId, type, entityType, entityId, workflowId, stepId, title, message, actionUrl }) {
  try {
    await pool.request()
      .input('recipientMemberId', sql.Int, recipientMemberId)
      .input('recipientOid', sql.NVarChar(100), recipientOid || null)
      .input('projectId', sql.Int, projectId || null)
      .input('type', sql.NVarChar(50), type)
      .input('entityType', sql.NVarChar(50), entityType || null)
      .input('entityId', sql.Int, entityId || null)
      .input('workflowId', sql.Int, workflowId || null)
      .input('stepId', sql.Int, stepId || null)
      .input('title', sql.NVarChar(500), title)
      .input('message', sql.NVarChar(sql.MAX), message || null)
      .input('actionUrl', sql.NVarChar(500), actionUrl || null)
      .query(`
        INSERT INTO dbo.Notifications
          (RecipientMemberId, RecipientOid, ProjectId, NotificationType, EntityType, EntityId, WorkflowId, WorkflowStepId, Title, Message, ActionUrl)
        VALUES
          (@recipientMemberId, @recipientOid, @projectId, @type, @entityType, @entityId, @workflowId, @stepId, @title, @message, @actionUrl)
      `);

    // Fire-and-forget email if recipient has email notifications enabled
    if (graph.isGraphConfigured()) {
      (async () => {
        try {
          const settingsCheck = await pool.request().query("SELECT OBJECT_ID('dbo.MemberSettings') AS tid");
          let emailEnabled = true;
          let recipientEmail = null;

          if (settingsCheck.recordset[0].tid) {
            const r = await pool.request()
              .input('mid', sql.Int, recipientMemberId)
              .query(`SELECT m.Email, COALESCE(s.EmailNotificationsEnabled, 1) AS EmailEnabled
                      FROM dbo.Members m
                      LEFT JOIN dbo.MemberSettings s ON s.MemberId = m.Id
                      WHERE m.Id = @mid`);
            if (r.recordset.length > 0) {
              recipientEmail = r.recordset[0].Email;
              emailEnabled = r.recordset[0].EmailEnabled;
            }
          } else {
            const r = await pool.request()
              .input('mid', sql.Int, recipientMemberId)
              .query('SELECT Email FROM dbo.Members WHERE Id = @mid');
            if (r.recordset.length > 0) recipientEmail = r.recordset[0].Email;
          }

          if (!emailEnabled || !recipientEmail) return;

          const emailDocLabel = (entityType === 'Document' && entityId) ? await getDocumentLabel(pool, entityId) : null;
          let emailSubject = title;
          let projectLine = '';
          let docRefLine = '';
          if (emailDocLabel) {
            projectLine = [emailDocLabel.projectNumber, emailDocLabel.plant].filter(Boolean).join(' ');
            docRefLine = emailDocLabel.docRef + (emailDocLabel.docTitle ? ` - ${emailDocLabel.docTitle}` : '');
            emailSubject = projectLine
              ? `(${projectLine}) - ${title} - ${docRefLine}`
              : `${title} - ${docRefLine}`;
          }

          const fullUrl = actionUrl ? `${APP_BASE_URL}${actionUrl}` : APP_BASE_URL;
          const emailMessageLines = (message || '').split('\n').filter(Boolean);
          const htmlBody = `
            <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;">
              <h2 style="color:#1a73e8;margin-bottom:16px;">${title}</h2>
              ${projectLine ? `<p style="font-size:14px;font-weight:600;color:#555;margin-bottom:2px;">${projectLine}</p>` : ''}
              ${docRefLine ? `<p style="font-size:15px;font-weight:600;color:#333;margin-bottom:8px;">${docRefLine}</p>` : ''}
              ${emailMessageLines.map(line => `<p style="font-size:14px;color:#333;line-height:1.6;margin:4px 0;">${line}</p>`).join('')}
              ${actionUrl ? `
              <div style="margin:24px 0;">
                <a href="${fullUrl}" style="display:inline-block;padding:12px 24px;background:#1a73e8;color:#fff;text-decoration:none;border-radius:6px;font-weight:600;font-size:14px;">Open in InteliPlanning</a>
              </div>
              <p style="font-size:12px;color:#999;">Or copy this link: <a href="${fullUrl}" style="color:#1a73e8;">${fullUrl}</a></p>
              ` : ''}
              <hr style="border:none;border-top:1px solid #eee;margin:24px 0;" />
              <p style="font-size:11px;color:#999;">This is an automated notification from InteliPlanning. You can disable email notifications in your profile settings.</p>
            </div>`;

          await graph.sendMail(EMAIL_SENDER, recipientEmail, emailSubject, htmlBody);
          console.log(`Email notification sent to ${recipientEmail}: ${emailSubject}`);
        } catch (emailErr) {
          console.error('Email notification failed (non-blocking):', emailErr.message, { recipientMemberId, title });
        }
      })();
    }
  } catch (err) {
    console.error('createNotification error:', err, { recipientMemberId, projectId, type, entityType, entityId, title });
  }
}

async function createActionItem(pool, { assigneeMemberId, assigneeOid, projectId, entityType, entityId, workflowId, stepId, actionType, title, description, dueDate, priority }) {
  await pool.request()
    .input('assigneeMemberId', sql.Int, assigneeMemberId)
    .input('assigneeOid', sql.NVarChar(100), assigneeOid || null)
    .input('projectId', sql.Int, projectId || null)
    .input('entityType', sql.NVarChar(50), entityType)
    .input('entityId', sql.Int, entityId)
    .input('workflowId', sql.Int, workflowId || null)
    .input('stepId', sql.Int, stepId || null)
    .input('actionType', sql.NVarChar(50), actionType)
    .input('title', sql.NVarChar(500), title)
    .input('description', sql.NVarChar(sql.MAX), description || null)
    .input('dueDate', sql.Date, dueDate || null)
    .input('priority', sql.NVarChar(20), priority || 'Normal')
    .query(`
      INSERT INTO dbo.UserActionItems
        (AssigneeMemberId, AssigneeOid, ProjectId, EntityType, EntityId, WorkflowId, WorkflowStepId, ActionType, Title, Description, DueDate, Priority)
      VALUES
        (@assigneeMemberId, @assigneeOid, @projectId, @entityType, @entityId, @workflowId, @stepId, @actionType, @title, @description, @dueDate, @priority)
    `);
}

async function getDocumentLabel(pool, docId) {
  try {
    const r = await pool.request()
      .input('docId', sql.Int, docId)
      .query(`SELECT d.DocNumber, d.DocTitle, d.RevInternal, d.DocTypeId,
                     p.DocumentNumberPrefix, p.ProjectNumber, p.Plant,
                     g.GroupNumber
              FROM dbo.Documents d
              JOIN dbo.Projects p ON d.ProjectId = p.Id
              LEFT JOIN dbo.Groups g ON d.GroupId = g.Id
              WHERE d.Id = @docId`);
    if (r.recordset.length === 0) return null;
    const di = r.recordset[0];
    const docRef = [di.DocumentNumberPrefix, di.GroupNumber, di.DocNumber, di.DocTypeId, di.RevInternal].filter(Boolean).join('-');
    return {
      docRef,
      docTitle: di.DocTitle || '',
      projectNumber: di.ProjectNumber || '',
      plant: di.Plant || '',
    };
  } catch (_) { return null; }
}

function buildDocPrefix(label) {
  if (!label) return '';
  const projectLine = [label.projectNumber, label.plant].filter(Boolean).join(' ');
  const docLine = label.docRef + (label.docTitle ? ` - ${label.docTitle}` : '');
  return [projectLine, docLine].filter(Boolean).join('\n');
}

async function logAudit(pool, { workflowId, stepId, action, performedBy, details }) {
  await pool.request()
    .input('workflowId', sql.Int, workflowId)
    .input('stepId', sql.Int, stepId || null)
    .input('action', sql.NVarChar(100), action)
    .input('performedBy', sql.NVarChar(200), performedBy)
    .input('details', sql.NVarChar(sql.MAX), details || null)
    .query(`
      INSERT INTO dbo.WorkflowAuditLog (WorkflowId, WorkflowStepId, Action, PerformedBy, Details)
      VALUES (@workflowId, @stepId, @action, @performedBy, @details)
    `);
}

// ─── GET /api/workflows ───
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const { projectId, entityType, entityId } = req.query;

    let query = `
      SELECT w.*, 
        (SELECT COUNT(*) FROM dbo.ApprovalWorkflowSteps WHERE WorkflowId = w.Id) AS TotalSteps,
        (SELECT COUNT(*) FROM dbo.ApprovalWorkflowSteps WHERE WorkflowId = w.Id AND Status = 'Approved') AS CompletedSteps
      FROM dbo.ApprovalWorkflows w
      WHERE 1=1
    `;
    const request = pool.request();
    if (projectId) {
      query += ' AND w.ProjectId = @projectId';
      request.input('projectId', sql.Int, parseInt(projectId, 10));
    }
    if (entityType) {
      query += ' AND w.EntityType = @entityType';
      request.input('entityType', sql.NVarChar(50), entityType);
    }
    if (entityId) {
      query += ' AND w.EntityId = @entityId';
      request.input('entityId', sql.Int, parseInt(entityId, 10));
    }
    query += ' ORDER BY w.CreatedDate DESC';

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/workflows error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── Shared handler: remove approver step (used by DELETE and POST /remove) ───
async function handleRemoveStep(req, res) {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const username = getUsername(req);
    const oid = getOid(req);
    const { id, stepId } = req.params;

    const currentMember = await getCurrentMember(pool, oid);
    const performerName = currentMember ? currentMember.DisplayName : username;

    const stepResult = await pool.request()
      .input('stepId', sql.Int, parseInt(stepId, 10))
      .input('workflowId', sql.Int, parseInt(id, 10))
      .query('SELECT * FROM dbo.ApprovalWorkflowSteps WHERE Id = @stepId AND WorkflowId = @workflowId');
    if (stepResult.recordset.length === 0) return res.status(404).json({ error: 'Step not found' });
    const step = stepResult.recordset[0];

    if (!['Pending', 'InProgress'].includes(step.Status)) {
      return res.status(400).json({ error: 'Cannot remove: this approver has already closed/approved.' });
    }

    const countResult = await pool.request()
      .input('workflowId', sql.Int, parseInt(id, 10))
      .query('SELECT COUNT(*) AS cnt FROM dbo.ApprovalWorkflowSteps WHERE WorkflowId = @workflowId');
    const totalSteps = countResult.recordset[0]?.cnt || 0;
    if (totalSteps < 2) {
      return res.status(400).json({ error: 'Cannot remove: at least one approver must remain in the workflow.' });
    }

    await pool.request().input('workflowStepId', sql.Int, step.Id).query(`
      UPDATE dbo.UserActionItems SET Status = 'Dismissed', ModifiedDate = GETDATE() WHERE WorkflowStepId = @workflowStepId
    `);

    await pool.request()
      .input('stepId', sql.Int, step.Id)
      .input('workflowId', sql.Int, parseInt(id, 10))
      .query('DELETE FROM dbo.ApprovalWorkflowSteps WHERE Id = @stepId AND WorkflowId = @workflowId');

    if (step.Status === 'InProgress') {
      const nextResult = await pool.request()
        .input('workflowId', sql.Int, parseInt(id, 10))
        .query(`
          SELECT * FROM dbo.ApprovalWorkflowSteps
          WHERE WorkflowId = @workflowId AND Status = 'Pending'
          ORDER BY StepOrder, Id
        `);
      if (nextResult.recordset.length > 0) {
        const nextStep = nextResult.recordset[0];
        await pool.request()
          .input('nsId', sql.Int, nextStep.Id)
          .query("UPDATE dbo.ApprovalWorkflowSteps SET Status = 'InProgress', ModifiedDate = GETDATE() WHERE Id = @nsId");
        const wfResult = await pool.request().input('id', sql.Int, parseInt(id, 10)).query('SELECT * FROM dbo.ApprovalWorkflows WHERE Id = @id');
        const workflow = wfResult.recordset[0];
        const approverResult = await pool.request().input('memberId', sql.Int, nextStep.ApproverMemberId).query('SELECT AzureAdOid FROM dbo.Members WHERE Id = @memberId');
        const approverOid = approverResult.recordset[0]?.AzureAdOid;
        const nextStepActionUrl = workflow.EntityType === 'Document'
          ? `/projects/${workflow.ProjectId}/documents?approveDoc=${workflow.EntityId}&workflowId=${workflow.Id}&workflowStepId=${nextStep.Id}`
          : workflow.EntityType === 'RFI'
            ? `/projects/${workflow.ProjectId}?rfiId=${workflow.EntityId}&workflowId=${workflow.Id}&workflowStepId=${nextStep.Id}`
            : null;
        const nsBaseMsg = `${step.ApproverName} was removed. Your approval is now needed.`;
        const nsDocLabel = workflow.EntityType === 'Document' ? await getDocumentLabel(pool, workflow.EntityId) : null;
        const nsDocPrefix = buildDocPrefix(nsDocLabel);
        await createNotification(pool, {
          recipientMemberId: nextStep.ApproverMemberId,
          recipientOid: approverOid,
          projectId: workflow.ProjectId,
          type: 'ApprovalRequest',
          entityType: workflow.EntityType,
          entityId: workflow.EntityId,
          workflowId: workflow.Id,
          stepId: nextStep.Id,
          title: `Approval requested: ${workflow.EntityType} #${workflow.EntityId}`,
          message: nsDocPrefix ? `${nsDocPrefix}\n${nsBaseMsg}` : nsBaseMsg,
          actionUrl: nextStepActionUrl
        });
        await createActionItem(pool, {
          assigneeMemberId: nextStep.ApproverMemberId,
          assigneeOid: approverOid,
          projectId: workflow.ProjectId,
          entityType: workflow.EntityType,
          entityId: workflow.EntityId,
          workflowId: workflow.Id,
          stepId: nextStep.Id,
          actionType: 'PendingResponse',
          title: `Approve ${workflow.EntityType} #${workflow.EntityId}`,
          description: nsDocPrefix ? `${nsDocPrefix}\n${nsBaseMsg}` : nsBaseMsg,
          dueDate: workflow.DueDate,
          priority: 'Normal'
        });
      } else {
        // No next Pending step: if all remaining steps are Approved, mark workflow complete
        const remaining = await pool.request()
          .input('workflowId', sql.Int, parseInt(id, 10))
          .query('SELECT Status FROM dbo.ApprovalWorkflowSteps WHERE WorkflowId = @workflowId');
        const allApproved = remaining.recordset.length > 0 && remaining.recordset.every(r => r.Status === 'Approved');
        if (allApproved) {
          const wfRow = await pool.request().input('id', sql.Int, parseInt(id, 10)).query('SELECT EntityType, EntityId FROM dbo.ApprovalWorkflows WHERE Id = @id');
          const wf = wfRow.recordset[0];
          const wfCompleteStatus = wf?.EntityType === 'RFI' ? 'Closed' : 'Approved';
          await pool.request()
            .input('id', sql.Int, parseInt(id, 10))
            .input('username', sql.NVarChar(100), username)
            .input('status', sql.NVarChar(50), wfCompleteStatus)
            .query("UPDATE dbo.ApprovalWorkflows SET Status = @status, CompletedDate = GETDATE(), ModifiedBy = @username, ModifiedDate = GETDATE() WHERE Id = @id");
          if (wf && wf.EntityType === 'RFI' && wf.EntityId) {
            await pool.request()
              .input('entityId', sql.Int, wf.EntityId)
              .input('username', sql.NVarChar(100), username)
              .query("UPDATE dbo.RFIs SET Status = 'Closed', ModifiedBy = @username, ModifiedDate = GETDATE() WHERE Id = @entityId");
          }
        }
      }
    }

    await logAudit(pool, {
      workflowId: parseInt(id, 10),
      stepId: step.Id,
      action: 'StepRemoved',
      performedBy: performerName,
      details: `Removed approver: ${step.ApproverName}`
    });

    const fullResult = await pool.request()
      .input('id', sql.Int, parseInt(id, 10))
      .query(`SELECT s.*, m.Email AS ApproverEmail FROM dbo.ApprovalWorkflowSteps s
              LEFT JOIN dbo.Members m ON s.ApproverMemberId = m.Id
              WHERE s.WorkflowId = @id ORDER BY s.StepOrder, s.Id`);
    const wfRow = (await pool.request().input('id', sql.Int, parseInt(id, 10)).query('SELECT * FROM dbo.ApprovalWorkflows WHERE Id = @id')).recordset[0];
    wfRow.Steps = fullResult.recordset;
    res.json(wfRow);
  } catch (err) {
    console.error('Remove step error:', err);
    res.status(500).json({ error: err.message });
  }
}

// ─── DELETE /api/workflows/:id/steps/:stepId ─── Remove approver
router.delete('/:id/steps/:stepId', handleRemoveStep);

// ─── POST /api/workflows/:id/steps/:stepId/remove ─── Remove approver (fallback for environments that block DELETE)
router.post('/:id/steps/:stepId/remove', handleRemoveStep);

// ─── GET /api/workflows/:id ───
router.get('/:id', async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const { id } = req.params;

    const wfResult = await pool.request()
      .input('id', sql.Int, parseInt(id, 10))
      .query('SELECT * FROM dbo.ApprovalWorkflows WHERE Id = @id');
    if (wfResult.recordset.length === 0) return res.status(404).json({ error: 'Workflow not found' });

    const stepsResult = await pool.request()
      .input('id', sql.Int, parseInt(id, 10))
      .query(`SELECT s.*, m.Email AS ApproverEmail
              FROM dbo.ApprovalWorkflowSteps s
              LEFT JOIN dbo.Members m ON s.ApproverMemberId = m.Id
              WHERE s.WorkflowId = @id ORDER BY s.StepOrder, s.Id`);

    const auditResult = await pool.request()
      .input('id', sql.Int, parseInt(id, 10))
      .query('SELECT * FROM dbo.WorkflowAuditLog WHERE WorkflowId = @id ORDER BY CreatedDate');

    const workflow = wfResult.recordset[0];
    workflow.Steps = stepsResult.recordset;
    workflow.AuditLog = auditResult.recordset;

    res.json(workflow);
  } catch (err) {
    console.error('GET /api/workflows/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/workflows ─── Start a new approval workflow
router.post('/', async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const username = getUsername(req);
    const oid = getOid(req);
    const { projectId, entityType, entityId, dueDate, comments, steps } = req.body;

    if (!projectId || !entityType || !entityId) {
      return res.status(400).json({ error: 'projectId, entityType, and entityId are required' });
    }
    if (!steps || !Array.isArray(steps) || steps.length === 0) {
      return res.status(400).json({ error: 'At least one approval step is required' });
    }

    // Document workflow: require a pending PDF and capture rollback status based on RevInternal
    let previousDocumentStatusId = null;
    let snapshotDocLink = null;
    let snapshotDocVersionId = null;
    if (entityType === 'Document') {
      const docCheck = await pool.request()
        .input('entityId', sql.Int, parseInt(entityId, 10))
        .query('SELECT Id, PendingApprovalDocLink, PendingApprovalVersionId FROM dbo.Documents WHERE Id = @entityId');
      if (docCheck.recordset.length === 0) {
        return res.status(404).json({ error: 'Document not found' });
      }
      if (!docCheck.recordset[0].PendingApprovalDocLink) {
        return res.status(400).json({ error: 'Document must have a pending PDF (upload for approval first)' });
      }
      snapshotDocLink = docCheck.recordset[0].PendingApprovalDocLink;
      snapshotDocVersionId = docCheck.recordset[0].PendingApprovalVersionId || null;
      previousDocumentStatusId = await getDocumentRollbackStatusId(pool, parseInt(entityId, 10));
    }

    const currentMember = await getCurrentMember(pool, oid);
    const initiatorName = currentMember ? currentMember.DisplayName : username;
    const initiatorMemberId = currentMember ? currentMember.Id : null;

    // Block creation if an active workflow already exists (prevent redundant workflows)
    const prevActiveWfs = await pool.request()
      .input('entityType', sql.NVarChar(50), entityType)
      .input('entityId', sql.Int, entityId)
      .query(`
        SELECT Id, Status FROM dbo.ApprovalWorkflows
        WHERE EntityType = @entityType AND EntityId = @entityId AND Status IN ('Pending', 'InProgress')
      `);
    if (prevActiveWfs.recordset.length > 0) {
      return res.status(409).json({
        error: 'An approval workflow is already in progress for this item. Cancel the existing workflow before starting a new one.'
      });
    }

    // Create workflow
    const wfResult = await pool.request()
      .input('projectId', sql.Int, projectId)
      .input('entityType', sql.NVarChar(50), entityType)
      .input('entityId', sql.Int, entityId)
      .input('initiatorMemberId', sql.Int, initiatorMemberId)
      .input('initiatorName', sql.NVarChar(200), initiatorName)
      .input('dueDate', sql.Date, dueDate || null)
      .input('comments', sql.NVarChar(sql.MAX), comments || null)
      .input('username', sql.NVarChar(100), username)
      .input('previousDocumentStatusId', sql.Int, previousDocumentStatusId)
      .input('snapshotDocLink', sql.NVarChar(500), snapshotDocLink)
      .input('snapshotDocVersionId', sql.NVarChar(200), snapshotDocVersionId)
      .query(`
        INSERT INTO dbo.ApprovalWorkflows
          (ProjectId, EntityType, EntityId, Status, InitiatedByMemberId, InitiatedByName, DueDate, Comments, PreviousDocumentStatusId, SnapshotDocLink, SnapshotDocVersionId, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES
          (@projectId, @entityType, @entityId, 'InProgress', @initiatorMemberId, @initiatorName, @dueDate, @comments, @previousDocumentStatusId, @snapshotDocLink, @snapshotDocVersionId, @username, @username)
      `);
    const workflow = wfResult.recordset[0];

    // Create steps
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const stepOrder = step.stepOrder || (i + 1);
      const isFirst = stepOrder === 1;

      // Lookup approver member info
      const memberResult = await pool.request()
        .input('memberId', sql.Int, step.memberId)
        .query('SELECT Id, DisplayName, Email, AzureAdOid FROM dbo.Members WHERE Id = @memberId');
      const approver = memberResult.recordset[0];
      if (!approver) continue;

      const stepResult = await pool.request()
        .input('workflowId', sql.Int, workflow.Id)
        .input('stepOrder', sql.Int, stepOrder)
        .input('approverMemberId', sql.Int, approver.Id)
        .input('approverName', sql.NVarChar(200), approver.DisplayName)
        .input('stepType', sql.NVarChar(50), step.stepType || 'Approval')
        .input('status', sql.NVarChar(50), isFirst ? 'InProgress' : 'Pending')
        .input('dueDate', sql.Date, dueDate || null)
        .query(`
          INSERT INTO dbo.ApprovalWorkflowSteps
            (WorkflowId, StepOrder, ApproverMemberId, ApproverName, StepType, Status, DueDate)
          OUTPUT INSERTED.*
          VALUES
            (@workflowId, @stepOrder, @approverMemberId, @approverName, @stepType, @status, @dueDate)
        `);
      const createdStep = stepResult.recordset[0];

      if (isFirst) {
        const actionUrl = entityType === 'Document'
          ? `/projects/${projectId}/documents?approveDoc=${entityId}&workflowId=${workflow.Id}&workflowStepId=${createdStep.Id}`
          : entityType === 'RFI'
            ? `/projects/${projectId}?rfiId=${entityId}&workflowId=${workflow.Id}&workflowStepId=${createdStep.Id}`
            : null;
        const docLabel = entityType === 'Document' ? await getDocumentLabel(pool, entityId) : null;
        const docPrefix = buildDocPrefix(docLabel);
        const baseMsg = `${initiatorName} has requested your approval.`;
        await createNotification(pool, {
          recipientMemberId: approver.Id,
          recipientOid: approver.AzureAdOid,
          projectId,
          type: 'ApprovalRequest',
          entityType,
          entityId,
          workflowId: workflow.Id,
          stepId: createdStep.Id,
          title: entityType === 'Document' ? `Document approval requested: #${entityId}` : `Approval requested: ${entityType} #${entityId}`,
          message: docPrefix ? `${docPrefix}\n${baseMsg}` : baseMsg,
          actionUrl
        });

        await createActionItem(pool, {
          assigneeMemberId: approver.Id,
          assigneeOid: approver.AzureAdOid,
          projectId,
          entityType,
          entityId,
          workflowId: workflow.Id,
          stepId: createdStep.Id,
          actionType: 'PendingResponse',
          title: entityType === 'Document' ? `Approve document #${entityId}` : `Approve ${entityType} #${entityId}`,
          description: docPrefix ? `${docPrefix}\n${baseMsg}` : baseMsg,
          dueDate: dueDate || null,
          priority: 'Normal'
        });
      }
    }

    await logAudit(pool, {
      workflowId: workflow.Id,
      action: 'WorkflowStarted',
      performedBy: initiatorName,
      details: `Workflow started with ${steps.length} step(s).`
    });

    // Update the ECR status to 'Pending Response'
    if (entityType === 'ECR') {
      await pool.request()
        .input('entityId', sql.Int, entityId)
        .input('username', sql.NVarChar(100), username)
        .query(`
          UPDATE dbo.EngineeringChangeRequests
          SET Status = 'Pending Response', ModifiedBy = @username, ModifiedDate = GETDATE()
          WHERE Id = @entityId
        `);
    }

    // Update the RFI status to 'Under Review' when workflow starts
    if (entityType === 'RFI') {
      await pool.request()
        .input('entityId', sql.Int, entityId)
        .input('username', sql.NVarChar(100), username)
        .query(`
          UPDATE dbo.RFIs
          SET Status = 'Under Review', ModifiedBy = @username, ModifiedDate = GETDATE()
          WHERE Id = @entityId
        `);
    }

    // Document workflow: set document status to Pending Approval (already has pending PDF)
    if (entityType === 'Document') {
      const pendingStatusResult = await pool.request()
        .input('StatusName', sql.NVarChar(150), 'Pending Approval')
        .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
      const pendingStatusId = pendingStatusResult.recordset.length > 0 ? pendingStatusResult.recordset[0].Id : null;
      if (pendingStatusId != null) {
        await pool.request()
          .input('entityId', sql.Int, entityId)
          .input('DocumentStatusId', sql.Int, pendingStatusId)
          .query('UPDATE dbo.Documents SET DocumentStatusId = @DocumentStatusId, ModifiedDate = GETDATE() WHERE Id = @entityId');
      }
    }

    // Return full workflow with steps
    const fullResult = await pool.request()
      .input('id', sql.Int, workflow.Id)
      .query(`SELECT s.*, m.Email AS ApproverEmail
              FROM dbo.ApprovalWorkflowSteps s
              LEFT JOIN dbo.Members m ON s.ApproverMemberId = m.Id
              WHERE s.WorkflowId = @id ORDER BY s.StepOrder, s.Id`);
    workflow.Steps = fullResult.recordset;

    res.status(201).json(workflow);
  } catch (err) {
    console.error('POST /api/workflows error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/workflows/:id/steps/:stepId/decide ───
router.post('/:id/steps/:stepId/decide', async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const username = getUsername(req);
    const oid = getOid(req);
    const { id, stepId } = req.params;
    const { decision, comments, rejectionMarkup, signatureData, signatureType, signatureCertificate } = req.body;

    if (!decision || !['Approved', 'Rejected'].includes(decision)) {
      return res.status(400).json({ error: 'decision must be Approved or Rejected' });
    }

    const currentMember = await getCurrentMember(pool, oid);
    const deciderName = currentMember ? currentMember.DisplayName : username;

    // Get the step
    const stepResult = await pool.request()
      .input('stepId', sql.Int, parseInt(stepId, 10))
      .input('workflowId', sql.Int, parseInt(id, 10))
      .query('SELECT * FROM dbo.ApprovalWorkflowSteps WHERE Id = @stepId AND WorkflowId = @workflowId');
    if (stepResult.recordset.length === 0) return res.status(404).json({ error: 'Step not found' });
    const step = stepResult.recordset[0];

    if (step.Status !== 'InProgress') {
      return res.status(400).json({ error: 'This step is not currently active' });
    }

    // For RFI workflows, restrict who can close: only the current approver, project RFI admin, or system admin
    const wfPreResult = await pool.request()
      .input('workflowId', sql.Int, parseInt(id, 10))
      .query('SELECT EntityType, ProjectId FROM dbo.ApprovalWorkflows WHERE Id = @workflowId');
    const wfPre = wfPreResult.recordset[0];
    if (wfPre && wfPre.EntityType === 'RFI') {
      if (!currentMember) {
        return res.status(403).json({ error: 'Only the assigned responder, project RFI admin, or system admin can close this RFI' });
      }
      const isAccountAdmin = await checkAccountAdmin(pool, oid, req.user?.email || req.user?.username);
      const isCurrentApprover = step.ApproverMemberId != null && currentMember.Id === step.ApproverMemberId;
      const hasRfisAdmin = wfPre.ProjectId != null && await hasRfisAdminForProject(pool, currentMember.Id, wfPre.ProjectId);
      if (!isAccountAdmin && !isCurrentApprover && !hasRfisAdmin) {
        return res.status(403).json({ error: 'Only the assigned responder, project RFI admin, or system admin can close this RFI' });
      }
    }

    if (decision === 'Approved') {
      const hasMarkups = await workflowHasAnnotations(pool, parseInt(id, 10));
      if (hasMarkups) {
        return res.status(400).json({ error: 'Cannot approve: document has reviewer markups. Please reject with comments.' });
      }
    }

    // Update the step (store rejection markup when rejecting; store signature when approving)
    const markupJson = decision === 'Rejected' && rejectionMarkup != null ? (typeof rejectionMarkup === 'string' ? rejectionMarkup : JSON.stringify(rejectionMarkup)) : null;
    const sigType = decision === 'Approved' ? (signatureType || (signatureData ? 'SigningPad' : null)) : null;
    const sigData = decision === 'Approved' && signatureData != null ? (typeof signatureData === 'string' ? signatureData : JSON.stringify(signatureData)) : null;
    const sigCert = decision === 'Approved' ? (signatureCertificate || null) : null;
    await pool.request()
      .input('stepId', sql.Int, step.Id)
      .input('decision', sql.NVarChar(50), decision)
      .input('comments', sql.NVarChar(sql.MAX), comments || null)
      .input('rejectionMarkupJson', sql.NVarChar(sql.MAX), markupJson)
      .input('signatureType', sql.NVarChar(50), sigType)
      .input('signatureData', sql.NVarChar(sql.MAX), sigData)
      .input('signatureCertificate', sql.NVarChar(500), sigCert)
      .query(`
        UPDATE dbo.ApprovalWorkflowSteps
        SET Status = @decision, Decision = @decision, DecisionDate = GETDATE(),
            DecisionComments = @comments, RejectionMarkupJson = @rejectionMarkupJson,
            SignatureType = @signatureType, SignatureData = @signatureData, SignatureCertificate = @signatureCertificate,
            SignedAt = CASE WHEN @decision = 'Approved' AND (@signatureType IS NOT NULL OR @signatureData IS NOT NULL) THEN GETDATE() ELSE SignedAt END,
            ModifiedDate = GETDATE()
        WHERE Id = @stepId
      `);

    // Mark action item as completed
    await pool.request()
      .input('workflowStepId', sql.Int, step.Id)
      .query(`
        UPDATE dbo.UserActionItems
        SET Status = 'Completed', CompletedDate = GETDATE(), ModifiedDate = GETDATE()
        WHERE WorkflowStepId = @workflowStepId AND Status = 'Open'
      `);

    await logAudit(pool, {
      workflowId: parseInt(id, 10),
      stepId: step.Id,
      action: `Step${decision}`,
      performedBy: deciderName,
      details: comments || null
    });

    // Get workflow
    const wfResult = await pool.request()
      .input('id', sql.Int, parseInt(id, 10))
      .query('SELECT * FROM dbo.ApprovalWorkflows WHERE Id = @id');
    const workflow = wfResult.recordset[0];

    // Persist decision comments to RFI entity for display in Section II
    if (workflow.EntityType === 'RFI' && workflow.EntityId && comments != null) {
      await pool.request()
        .input('entityId', sql.Int, workflow.EntityId)
        .input('comments', sql.NVarChar(sql.MAX), comments)
        .input('username', sql.NVarChar(100), username)
        .query(`
          UPDATE dbo.RFIs
          SET ResponderComments = @comments, ModifiedBy = @username, ModifiedDate = GETDATE()
          WHERE Id = @entityId
        `);
    }

    if (decision === 'Approved') {
      // Check if there are more steps
      const nextSteps = await pool.request()
        .input('workflowId', sql.Int, workflow.Id)
        .input('currentOrder', sql.Int, step.StepOrder)
        .query(`
          SELECT * FROM dbo.ApprovalWorkflowSteps
          WHERE WorkflowId = @workflowId AND StepOrder > @currentOrder AND Status = 'Pending'
          ORDER BY StepOrder, Id
        `);

      if (nextSteps.recordset.length > 0) {
        const nextStep = nextSteps.recordset[0];
        const nextOrder = nextStep.StepOrder;
        // Activate all steps at the next order level (parallel approval)
        const parallelSteps = nextSteps.recordset.filter(s => s.StepOrder === nextOrder);
        const nsDocLabel = workflow.EntityType === 'Document' ? await getDocumentLabel(pool, workflow.EntityId) : null;
        const nsDocPrefix = buildDocPrefix(nsDocLabel);
        for (const ns of parallelSteps) {
          await pool.request()
            .input('nsId', sql.Int, ns.Id)
            .query("UPDATE dbo.ApprovalWorkflowSteps SET Status = 'InProgress', ModifiedDate = GETDATE() WHERE Id = @nsId");

          const approverResult = await pool.request()
            .input('memberId', sql.Int, ns.ApproverMemberId)
            .query('SELECT AzureAdOid FROM dbo.Members WHERE Id = @memberId');
          const approverOid = approverResult.recordset[0]?.AzureAdOid;

          const nextStepActionUrl = workflow.EntityType === 'Document'
            ? `/projects/${workflow.ProjectId}/documents?approveDoc=${workflow.EntityId}&workflowId=${workflow.Id}&workflowStepId=${ns.Id}`
            : workflow.EntityType === 'RFI'
              ? `/projects/${workflow.ProjectId}?rfiId=${workflow.EntityId}&workflowId=${workflow.Id}&workflowStepId=${ns.Id}`
              : null;
          const nsBaseMsg = `${deciderName} approved step ${step.StepOrder}. Your approval is now needed.`;
          await createNotification(pool, {
            recipientMemberId: ns.ApproverMemberId,
            recipientOid: approverOid,
            projectId: workflow.ProjectId,
            type: 'ApprovalRequest',
            entityType: workflow.EntityType,
            entityId: workflow.EntityId,
            workflowId: workflow.Id,
            stepId: ns.Id,
            title: `Approval requested: ${workflow.EntityType} #${workflow.EntityId}`,
            message: nsDocPrefix ? `${nsDocPrefix}\n${nsBaseMsg}` : nsBaseMsg,
            actionUrl: nextStepActionUrl
          });

          await createActionItem(pool, {
            assigneeMemberId: ns.ApproverMemberId,
            assigneeOid: approverOid,
            projectId: workflow.ProjectId,
            entityType: workflow.EntityType,
            entityId: workflow.EntityId,
            workflowId: workflow.Id,
            stepId: ns.Id,
            actionType: 'PendingResponse',
            title: `Approve ${workflow.EntityType} #${workflow.EntityId}`,
            description: nsDocPrefix ? `${nsDocPrefix}\n${nsBaseMsg}` : nsBaseMsg,
            dueDate: workflow.DueDate,
            priority: 'Normal'
          });
        }
      } else {
        // All steps completed — workflow approved (or Closed for RFI)
        const wfCompleteStatus = workflow.EntityType === 'RFI' ? 'Closed' : 'Approved';
        await pool.request()
          .input('id', sql.Int, workflow.Id)
          .input('username', sql.NVarChar(100), username)
          .input('status', sql.NVarChar(50), wfCompleteStatus)
          .query(`
            UPDATE dbo.ApprovalWorkflows
            SET Status = @status, CompletedDate = GETDATE(), ModifiedBy = @username, ModifiedDate = GETDATE()
            WHERE Id = @id
          `);

        if (workflow.EntityType === 'ECR') {
          await pool.request()
            .input('entityId', sql.Int, workflow.EntityId)
            .input('username', sql.NVarChar(100), username)
            .query(`
              UPDATE dbo.EngineeringChangeRequests
              SET Status = 'Approved', ModifiedBy = @username, ModifiedDate = GETDATE()
              WHERE Id = @entityId
            `);
        }

        if (workflow.EntityType === 'RFI') {
          await pool.request()
            .input('entityId', sql.Int, workflow.EntityId)
            .input('username', sql.NVarChar(100), username)
            .query(`
              UPDATE dbo.RFIs
              SET Status = 'Closed', ModifiedBy = @username, ModifiedDate = GETDATE()
              WHERE Id = @entityId
            `);
        }

        if (workflow.EntityType === 'Document') {
          const docRow = await pool.request()
            .input('entityId', sql.Int, workflow.EntityId)
            .query(`
              SELECT d.PendingApprovalDocLink, d.PendingApprovalVersionId, d.DocNumber, d.DocTypeId, d.ProjectId,
                     p.CompanyId, p.DocumentNumberPrefix, g.GroupNumber AS GroupVal
              FROM dbo.Documents d
              JOIN dbo.Projects p ON d.ProjectId = p.Id
              LEFT JOIN dbo.Groups g ON d.GroupId = g.Id
              WHERE d.Id = @entityId
            `);
          if (docRow.recordset.length > 0 && docRow.recordset[0].PendingApprovalDocLink) {
            const doc = docRow.recordset[0];
            const sanitize = (str) => (str || '').replace(/[^a-zA-Z0-9-]/g, '');
            const releaseFileName = `${sanitize(doc.DocumentNumberPrefix)}-${sanitize(doc.GroupVal)}-${sanitize(doc.DocNumber)}-${sanitize(doc.DocTypeId)}.pdf`;
            const folderPath = `companies/${doc.CompanyId}/projects/${doc.ProjectId}/documents`;
            try {
              const buffer = await downloadFileBuffer(doc.PendingApprovalDocLink, doc.PendingApprovalVersionId);
              const uploadResult = await uploadFile(Buffer.from(buffer), releaseFileName, 'application/pdf', folderPath, true);
              if (uploadResult.success) {
                const releasedStatusResult = await pool.request()
                  .input('StatusName', sql.NVarChar(150), 'Released')
                  .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
                const releasedStatusId = releasedStatusResult.recordset.length > 0 ? releasedStatusResult.recordset[0].Id : null;
                await pool.request()
                  .input('entityId', sql.Int, workflow.EntityId)
                  .input('ReleaseDocLink', sql.NVarChar(500), uploadResult.url)
                  .input('ReleaseDocVersionId', sql.NVarChar(100), uploadResult.versionId || null)
                  .input('ReleasedBy', sql.NVarChar(100), username)
                  .input('DocumentStatusId', sql.Int, releasedStatusId)
                  .query(`
                    UPDATE dbo.Documents
                    SET ReleaseDocLink = @ReleaseDocLink, ReleaseDocVersionId = @ReleaseDocVersionId,
                        DateReleased = GETDATE(), ReleasedBy = @ReleasedBy, DocumentStatusId = @DocumentStatusId,
                        PendingApprovalDocLink = NULL, PendingApprovalVersionId = NULL, ModifiedDate = GETDATE()
                    WHERE Id = @entityId
                  `);
              }
            } catch (promoteErr) {
              console.error('Document promote pending->released error:', promoteErr);
            }
          }
        }

        // Notify initiator
        if (workflow.InitiatedByMemberId) {
          const initiatorResult = await pool.request()
            .input('memberId', sql.Int, workflow.InitiatedByMemberId)
            .query('SELECT AzureAdOid FROM dbo.Members WHERE Id = @memberId');
          const appDocLabel = workflow.EntityType === 'Document' ? await getDocumentLabel(pool, workflow.EntityId) : null;
          const appDocPrefix = buildDocPrefix(appDocLabel);
          const appBaseMsg = 'All approvers have approved this item.';
          await createNotification(pool, {
            recipientMemberId: workflow.InitiatedByMemberId,
            recipientOid: initiatorResult.recordset[0]?.AzureAdOid,
            projectId: workflow.ProjectId,
            type: 'ApprovalDecision',
            entityType: workflow.EntityType,
            entityId: workflow.EntityId,
            workflowId: workflow.Id,
            title: `${workflow.EntityType} #${workflow.EntityId} has been approved`,
            message: appDocPrefix ? `${appDocPrefix}\n${appBaseMsg}` : appBaseMsg
          });
        }

        await logAudit(pool, {
          workflowId: workflow.Id,
          action: 'WorkflowApproved',
          performedBy: deciderName,
          details: 'All steps completed. Workflow approved.'
        });
      }
    } else {
      // Rejected — workflow ends
      await pool.request()
        .input('id', sql.Int, workflow.Id)
        .input('username', sql.NVarChar(100), username)
        .query(`
          UPDATE dbo.ApprovalWorkflows
          SET Status = 'Rejected', CompletedDate = GETDATE(), ModifiedBy = @username, ModifiedDate = GETDATE()
          WHERE Id = @id
        `);

      // Cancel remaining pending steps
      await pool.request()
        .input('workflowId', sql.Int, workflow.Id)
        .query(`
          UPDATE dbo.ApprovalWorkflowSteps
          SET Status = 'Skipped', ModifiedDate = GETDATE()
          WHERE WorkflowId = @workflowId AND Status = 'Pending'
        `);

      if (workflow.EntityType === 'ECR') {
        await pool.request()
          .input('entityId', sql.Int, workflow.EntityId)
          .input('username', sql.NVarChar(100), username)
          .query(`
            UPDATE dbo.EngineeringChangeRequests
            SET Status = 'Rejected', ModifiedBy = @username, ModifiedDate = GETDATE()
            WHERE Id = @entityId
          `);
      }

      if (workflow.EntityType === 'RFI') {
        await pool.request()
          .input('entityId', sql.Int, workflow.EntityId)
          .input('username', sql.NVarChar(100), username)
          .query(`
            UPDATE dbo.RFIs
            SET Status = 'Draft', ModifiedBy = @username, ModifiedDate = GETDATE()
            WHERE Id = @entityId
          `);
      }

      const rejDocLabel = workflow.EntityType === 'Document' ? await getDocumentLabel(pool, workflow.EntityId) : null;
      const rejDocPrefix = buildDocPrefix(rejDocLabel);

      if (workflow.EntityType === 'Document') {
        let rollbackStatusId = workflow.PreviousDocumentStatusId;
        if (rollbackStatusId == null) {
          const inProgressStatusResult = await pool.request()
            .input('StatusName', sql.NVarChar(150), 'In Progress')
            .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
          rollbackStatusId = inProgressStatusResult.recordset.length > 0 ? inProgressStatusResult.recordset[0].Id : null;
        }
        if (rollbackStatusId != null) {
          await pool.request()
            .input('entityId', sql.Int, workflow.EntityId)
            .input('DocumentStatusId', sql.Int, rollbackStatusId)
            .query('UPDATE dbo.Documents SET DocumentStatusId = @DocumentStatusId, PendingApprovalDocLink = NULL, PendingApprovalVersionId = NULL, ModifiedDate = GETDATE() WHERE Id = @entityId');
        }
        if (workflow.InitiatedByMemberId) {
          const initiatorOidResult = await pool.request()
            .input('memberId', sql.Int, workflow.InitiatedByMemberId)
            .query('SELECT AzureAdOid FROM dbo.Members WHERE Id = @memberId');
          const initiatorOid = initiatorOidResult.recordset[0]?.AzureAdOid || null;
          const resubmitBaseDesc = `${deciderName}: ${comments || 'No comments provided.'}`;
          await createActionItem(pool, {
            assigneeMemberId: workflow.InitiatedByMemberId,
            assigneeOid: initiatorOid,
            projectId: workflow.ProjectId,
            entityType: 'Document',
            entityId: workflow.EntityId,
            workflowId: workflow.Id,
            stepId: null,
            actionType: 'Resubmit',
            title: `Document #${workflow.EntityId} was rejected — resubmit PDF`,
            description: rejDocPrefix ? `${rejDocPrefix}\n${resubmitBaseDesc}` : resubmitBaseDesc,
            dueDate: null,
            priority: 'Normal'
          });
        }
      }

      // Notify initiator (notification only, no task)
      if (workflow.InitiatedByMemberId) {
        const initiatorResult = await pool.request()
          .input('memberId', sql.Int, workflow.InitiatedByMemberId)
          .query('SELECT AzureAdOid FROM dbo.Members WHERE Id = @memberId');

        const rejectionActionUrl = workflow.EntityType === 'Document'
          ? `/projects/${workflow.ProjectId}/documents?approveDoc=${workflow.EntityId}&showRejection=1&workflowId=${workflow.Id}`
          : workflow.EntityType === 'RFI'
            ? `/projects/${workflow.ProjectId}?rfiId=${workflow.EntityId}&workflowId=${workflow.Id}&showRejection=1`
            : null;

        const rejBaseMsg = `${deciderName}: ${comments || 'No comments provided.'}`;
        await createNotification(pool, {
          recipientMemberId: workflow.InitiatedByMemberId,
          recipientOid: initiatorResult.recordset[0]?.AzureAdOid,
          projectId: workflow.ProjectId,
          type: 'ApprovalDecision',
          entityType: workflow.EntityType,
          entityId: workflow.EntityId,
          workflowId: workflow.Id,
          title: `${workflow.EntityType} #${workflow.EntityId} has been rejected`,
          message: rejDocPrefix ? `${rejDocPrefix}\n${rejBaseMsg}` : rejBaseMsg,
          actionUrl: rejectionActionUrl
        });
      }

      await logAudit(pool, {
        workflowId: workflow.Id,
        action: 'WorkflowRejected',
        performedBy: deciderName,
        details: comments || null
      });
    }

    // Return updated workflow
    const updatedWf = await pool.request()
      .input('id', sql.Int, parseInt(id, 10))
      .query('SELECT * FROM dbo.ApprovalWorkflows WHERE Id = @id');
    const updatedSteps = await pool.request()
      .input('id', sql.Int, parseInt(id, 10))
      .query(`SELECT s.*, m.Email AS ApproverEmail
              FROM dbo.ApprovalWorkflowSteps s
              LEFT JOIN dbo.Members m ON s.ApproverMemberId = m.Id
              WHERE s.WorkflowId = @id ORDER BY s.StepOrder, s.Id`);
    const result = updatedWf.recordset[0];
    result.Steps = updatedSteps.recordset;

    res.json(result);
  } catch (err) {
    console.error('POST /api/workflows/:id/steps/:stepId/decide error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/workflows/:id/cancel ───
router.post('/:id/cancel', async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const username = getUsername(req);
    const oid = getOid(req);
    const { id } = req.params;

    const currentMember = await getCurrentMember(pool, oid);
    const performerName = currentMember ? currentMember.DisplayName : username;

    const approvedCheck = await pool.request()
      .input('workflowId', sql.Int, parseInt(id, 10))
      .query(`SELECT COUNT(*) AS cnt FROM dbo.ApprovalWorkflowSteps WHERE WorkflowId = @workflowId AND Status = 'Approved'`);
    if ((approvedCheck.recordset[0]?.cnt || 0) > 0) {
      return res.status(400).json({
        error: 'Cannot cancel: one or more approvers have already closed. The workflow cannot be reversed.'
      });
    }

    await pool.request()
      .input('id', sql.Int, parseInt(id, 10))
      .input('username', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.ApprovalWorkflows
        SET Status = 'Cancelled', CompletedDate = GETDATE(), ModifiedBy = @username, ModifiedDate = GETDATE()
        WHERE Id = @id AND Status IN ('Pending', 'InProgress')
      `);

    await pool.request()
      .input('workflowId', sql.Int, parseInt(id, 10))
      .query(`
        UPDATE dbo.ApprovalWorkflowSteps
        SET Status = 'Skipped', ModifiedDate = GETDATE()
        WHERE WorkflowId = @workflowId AND Status IN ('Pending', 'InProgress')
      `);

    await pool.request()
      .input('workflowId', sql.Int, parseInt(id, 10))
      .query(`
        UPDATE dbo.UserActionItems
        SET Status = 'Dismissed', ModifiedDate = GETDATE()
        WHERE WorkflowId = @workflowId AND Status = 'Open'
      `);

    // Clean up annotation blobs for cancelled workflow
    await cleanupAnnotationBlobs(pool, parseInt(id, 10));

    // Revert entity status: ECR -> Draft, Document -> In Progress
    const wfResult = await pool.request()
      .input('id', sql.Int, parseInt(id, 10))
      .query('SELECT * FROM dbo.ApprovalWorkflows WHERE Id = @id');
    if (wfResult.recordset.length > 0) {
      const wf = wfResult.recordset[0];
      if (wf.EntityType === 'ECR') {
        await pool.request()
          .input('entityId', sql.Int, wf.EntityId)
          .input('username', sql.NVarChar(100), username)
          .query(`
            UPDATE dbo.EngineeringChangeRequests
            SET Status = 'Draft', ModifiedBy = @username, ModifiedDate = GETDATE()
            WHERE Id = @entityId
          `);
      }
      if (wf.EntityType === 'RFI') {
        await pool.request()
          .input('entityId', sql.Int, wf.EntityId)
          .input('username', sql.NVarChar(100), username)
          .query(`
            UPDATE dbo.RFIs
            SET Status = 'Draft', ModifiedBy = @username, ModifiedDate = GETDATE()
            WHERE Id = @entityId
          `);
      }
      if (wf.EntityType === 'Document') {
        const rollbackStatusId = wf.PreviousDocumentStatusId
          || await getDocumentRollbackStatusId(pool, wf.EntityId);
        if (rollbackStatusId != null) {
          await pool.request()
            .input('entityId', sql.Int, wf.EntityId)
            .input('DocumentStatusId', sql.Int, rollbackStatusId)
            .query('UPDATE dbo.Documents SET DocumentStatusId = @DocumentStatusId, PendingApprovalDocLink = NULL, PendingApprovalVersionId = NULL, ModifiedDate = GETDATE() WHERE Id = @entityId');
        }
      }
    }

    await logAudit(pool, {
      workflowId: parseInt(id, 10),
      action: 'WorkflowCancelled',
      performedBy: performerName
    });

    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/workflows/:id/cancel error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── Annotation merge utility ───
function mergeAnnotationsByAuthor(existing, incoming, authorName) {
  const merged = { pdfAnnotation: {} };
  const allPageKeys = new Set([
    ...Object.keys(existing.pdfAnnotation || {}),
    ...Object.keys(incoming.pdfAnnotation || {})
  ]);
  for (const pageKey of allPageKeys) {
    const existingAnnots = existing.pdfAnnotation?.[pageKey]?.shapeAnnotation || [];
    const incomingAnnots = incoming.pdfAnnotation?.[pageKey]?.shapeAnnotation || [];
    const others = (Array.isArray(existingAnnots) ? existingAnnots : Object.values(existingAnnots))
      .filter(a => a.title !== authorName);
    const mine = (Array.isArray(incomingAnnots) ? incomingAnnots : Object.values(incomingAnnots))
      .filter(a => a.title === authorName);
    const combined = [...others, ...mine];
    if (combined.length > 0) {
      merged.pdfAnnotation[pageKey] = { shapeAnnotation: combined };
    }
  }
  return merged;
}

// ─── Annotation blob cleanup helper ───
async function cleanupAnnotationBlobs(pool, workflowId) {
  try {
    const rows = await pool.request()
      .input('workflowId', sql.Int, workflowId)
      .query('SELECT AnnotationBlobLink FROM dbo.WorkflowAnnotations WHERE WorkflowId = @workflowId');
    for (const row of rows.recordset) {
      if (row.AnnotationBlobLink) {
        await deleteFile(row.AnnotationBlobLink).catch(err =>
          console.error('cleanupAnnotationBlobs deleteFile error:', err.message)
        );
      }
    }
    await pool.request()
      .input('workflowId', sql.Int, workflowId)
      .query('DELETE FROM dbo.WorkflowAnnotations WHERE WorkflowId = @workflowId');
  } catch (err) {
    console.error('cleanupAnnotationBlobs error:', err);
  }
}

// ─── Helper: check if a workflow has any non-empty annotations for any document ───
async function workflowHasAnnotations(pool, workflowId) {
  const rows = await pool.request()
    .input('workflowId', sql.Int, workflowId)
    .query('SELECT AnnotationBlobLink, AnnotationBlobVersionId FROM dbo.WorkflowAnnotations WHERE WorkflowId = @workflowId');
  for (const row of rows.recordset) {
    if (!row.AnnotationBlobLink) continue;
    try {
      const buf = await downloadFileBuffer(row.AnnotationBlobLink, row.AnnotationBlobVersionId);
      const json = JSON.parse(buf.toString('utf-8'));
      const pages = json?.pdfAnnotation;
      if (pages && typeof pages === 'object') {
        for (const pageKey of Object.keys(pages)) {
          const annots = pages[pageKey]?.shapeAnnotation || pages[pageKey];
          const arr = Array.isArray(annots) ? annots : (annots ? Object.values(annots) : []);
          if (arr.length > 0) return true;
        }
      }
    } catch (_) { /* blob unreadable, treat as no annotations */ }
  }
  return false;
}

// ─── GET /api/workflows/:id/snapshot/download ───
router.get('/:id/snapshot/download', async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const result = await pool.request()
      .input('id', sql.Int, parseInt(req.params.id, 10))
      .query('SELECT SnapshotDocLink, SnapshotDocVersionId, EntityType, EntityId FROM dbo.ApprovalWorkflows WHERE Id = @id');
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Workflow not found' });
    }
    let docLink = result.recordset[0].SnapshotDocLink;
    let versionId = result.recordset[0].SnapshotDocVersionId || null;

    if (!docLink && result.recordset[0].EntityType === 'Document') {
      const docResult = await pool.request()
        .input('docId', sql.Int, result.recordset[0].EntityId)
        .query('SELECT PendingApprovalDocLink, PendingApprovalVersionId, ReleaseDocLink, ReleaseDocVersionId FROM dbo.Documents WHERE Id = @docId');
      if (docResult.recordset.length > 0) {
        const doc = docResult.recordset[0];
        docLink = doc.PendingApprovalDocLink || doc.ReleaseDocLink || null;
        versionId = doc.PendingApprovalDocLink ? (doc.PendingApprovalVersionId || null) : (doc.ReleaseDocVersionId || null);
      }
    }

    if (!docLink) {
      return res.status(404).json({ error: 'No PDF available for this workflow' });
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline');
    await streamFileToResponse(docLink, res, versionId);
  } catch (err) {
    console.error('Workflow snapshot download error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── GET /api/workflows/:id/documents/:docId/annotations/exists ───
router.get('/:id/documents/:docId/annotations/exists', async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const workflowId = parseInt(req.params.id, 10);
    const documentId = parseInt(req.params.docId, 10);

    const result = await pool.request()
      .input('workflowId', sql.Int, workflowId)
      .input('documentId', sql.Int, documentId)
      .query('SELECT AnnotationBlobLink, AnnotationBlobVersionId FROM dbo.WorkflowAnnotations WHERE WorkflowId = @workflowId AND DocumentId = @documentId');

    if (result.recordset.length === 0 || !result.recordset[0].AnnotationBlobLink) {
      return res.json({ hasAnnotations: false });
    }

    const row = result.recordset[0];
    try {
      const buf = await downloadFileBuffer(row.AnnotationBlobLink, row.AnnotationBlobVersionId);
      const json = JSON.parse(buf.toString('utf-8'));
      const pages = json?.pdfAnnotation;
      if (pages && typeof pages === 'object') {
        for (const pageKey of Object.keys(pages)) {
          const annots = pages[pageKey]?.shapeAnnotation || pages[pageKey];
          const arr = Array.isArray(annots) ? annots : (annots ? Object.values(annots) : []);
          if (arr.length > 0) return res.json({ hasAnnotations: true });
        }
      }
    } catch (_) { /* blob unreadable */ }

    res.json({ hasAnnotations: false });
  } catch (err) {
    console.error('GET annotations/exists error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── GET /api/workflows/:id/documents/:docId/annotations ───
router.get('/:id/documents/:docId/annotations', async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const workflowId = parseInt(req.params.id, 10);
    const documentId = parseInt(req.params.docId, 10);

    const result = await pool.request()
      .input('workflowId', sql.Int, workflowId)
      .input('documentId', sql.Int, documentId)
      .query('SELECT AnnotationBlobLink, AnnotationBlobVersionId FROM dbo.WorkflowAnnotations WHERE WorkflowId = @workflowId AND DocumentId = @documentId');

    if (result.recordset.length === 0 || !result.recordset[0].AnnotationBlobLink) {
      return res.json({ pdfAnnotation: {} });
    }

    const row = result.recordset[0];
    const buffer = await downloadFileBuffer(row.AnnotationBlobLink, row.AnnotationBlobVersionId);
    const json = JSON.parse(buffer.toString('utf-8'));
    res.json(json);
  } catch (err) {
    console.error('GET annotations error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/workflows/:id/documents/:docId/annotations ───
router.post('/:id/documents/:docId/annotations', async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const oid = getOid(req);
    const workflowId = parseInt(req.params.id, 10);
    const documentId = parseInt(req.params.docId, 10);
    const { annotations } = req.body;

    if (!annotations) {
      return res.status(400).json({ error: 'annotations payload is required' });
    }

    const currentMember = await getCurrentMember(pool, oid);
    const authorName = currentMember ? currentMember.Email : getUsername(req);

    const incoming = typeof annotations === 'string' ? JSON.parse(annotations) : annotations;

    // Fetch existing annotation blob (if any)
    const existingRow = await pool.request()
      .input('workflowId', sql.Int, workflowId)
      .input('documentId', sql.Int, documentId)
      .query('SELECT Id, AnnotationBlobLink, AnnotationBlobVersionId FROM dbo.WorkflowAnnotations WHERE WorkflowId = @workflowId AND DocumentId = @documentId');

    let existing = { pdfAnnotation: {} };
    if (existingRow.recordset.length > 0 && existingRow.recordset[0].AnnotationBlobLink) {
      try {
        const buf = await downloadFileBuffer(existingRow.recordset[0].AnnotationBlobLink, existingRow.recordset[0].AnnotationBlobVersionId);
        existing = JSON.parse(buf.toString('utf-8'));
      } catch (_) { /* start fresh if blob read fails */ }
    }

    const merged = mergeAnnotationsByAuthor(existing, incoming, authorName);

    // Determine blob path from workflow's project
    const wfRow = await pool.request()
      .input('workflowId', sql.Int, workflowId)
      .query(`
        SELECT w.ProjectId, p.CompanyId
        FROM dbo.ApprovalWorkflows w
        JOIN dbo.Projects p ON w.ProjectId = p.Id
        WHERE w.Id = @workflowId
      `);
    if (wfRow.recordset.length === 0) {
      return res.status(404).json({ error: 'Workflow not found' });
    }
    const { ProjectId, CompanyId } = wfRow.recordset[0];
    const blobPath = `companies/${CompanyId}/projects/${ProjectId}/workflows/${workflowId}`;
    const fileName = `doc-${documentId}-annotations.json`;

    const buffer = Buffer.from(JSON.stringify(merged), 'utf-8');
    const uploadResult = await uploadFile(buffer, fileName, 'application/json', blobPath, true);
    if (!uploadResult.success) {
      return res.status(500).json({ error: 'Failed to upload annotation blob' });
    }

    // UPSERT WorkflowAnnotations row
    if (existingRow.recordset.length > 0) {
      await pool.request()
        .input('id', sql.Int, existingRow.recordset[0].Id)
        .input('blobLink', sql.NVarChar(500), uploadResult.url)
        .input('versionId', sql.NVarChar(100), uploadResult.versionId || null)
        .query(`
          UPDATE dbo.WorkflowAnnotations
          SET AnnotationBlobLink = @blobLink, AnnotationBlobVersionId = @versionId, ModifiedDate = GETDATE()
          WHERE Id = @id
        `);
    } else {
      await pool.request()
        .input('workflowId', sql.Int, workflowId)
        .input('documentId', sql.Int, documentId)
        .input('blobLink', sql.NVarChar(500), uploadResult.url)
        .input('versionId', sql.NVarChar(100), uploadResult.versionId || null)
        .query(`
          INSERT INTO dbo.WorkflowAnnotations (WorkflowId, DocumentId, AnnotationBlobLink, AnnotationBlobVersionId)
          VALUES (@workflowId, @documentId, @blobLink, @versionId)
        `);
    }

    res.json({ success: true });
  } catch (err) {
    console.error('POST annotations error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
module.exports.handleRemoveStep = handleRemoveStep;
