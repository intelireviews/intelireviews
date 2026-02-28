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

let initialized = false;
async function ensureTables(pool) {
  if (initialized) return;
  try {
    const check = (name) => pool.request().query(`SELECT OBJECT_ID('dbo.${name}') AS tid`);

    const [wf, ws, notif, ai, wal] = await Promise.all([
      check('ApprovalWorkflows'),
      check('ApprovalWorkflowSteps'),
      check('Notifications'),
      check('UserActionItems'),
      check('WorkflowAuditLog')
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
          DueDate DATE NULL,
          ReminderSent BIT NOT NULL DEFAULT 0,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_AWS_Workflow FOREIGN KEY (WorkflowId) REFERENCES dbo.ApprovalWorkflows(Id) ON DELETE CASCADE
        )
      `);
      console.log('ApprovalWorkflowSteps: created table');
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

async function createNotification(pool, { recipientMemberId, recipientOid, projectId, type, entityType, entityId, workflowId, stepId, title, message, actionUrl }) {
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
      .query('SELECT * FROM dbo.ApprovalWorkflowSteps WHERE WorkflowId = @id ORDER BY StepOrder, Id');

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

    const currentMember = await getCurrentMember(pool, oid);
    const initiatorName = currentMember ? currentMember.DisplayName : username;
    const initiatorMemberId = currentMember ? currentMember.Id : null;

    // Cancel any existing active workflow for this entity
    await pool.request()
      .input('entityType', sql.NVarChar(50), entityType)
      .input('entityId', sql.Int, entityId)
      .input('username', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.ApprovalWorkflows
        SET Status = 'Cancelled', ModifiedBy = @username, ModifiedDate = GETDATE()
        WHERE EntityType = @entityType AND EntityId = @entityId AND Status IN ('Pending', 'InProgress')
      `);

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
      .query(`
        INSERT INTO dbo.ApprovalWorkflows
          (ProjectId, EntityType, EntityId, Status, InitiatedByMemberId, InitiatedByName, DueDate, Comments, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES
          (@projectId, @entityType, @entityId, 'InProgress', @initiatorMemberId, @initiatorName, @dueDate, @comments, @username, @username)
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
        await createNotification(pool, {
          recipientMemberId: approver.Id,
          recipientOid: approver.AzureAdOid,
          projectId,
          type: 'ApprovalRequest',
          entityType,
          entityId,
          workflowId: workflow.Id,
          stepId: createdStep.Id,
          title: `Approval requested: ${entityType} #${entityId}`,
          message: `${initiatorName} has requested your approval.`,
          actionUrl: null
        });

        await createActionItem(pool, {
          assigneeMemberId: approver.Id,
          assigneeOid: approver.AzureAdOid,
          projectId,
          entityType,
          entityId,
          workflowId: workflow.Id,
          stepId: createdStep.Id,
          actionType: 'PendingApproval',
          title: `Approve ${entityType} #${entityId}`,
          description: `${initiatorName} has submitted this for your approval.`,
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

    // Update the ECR status to 'Pending Approval'
    if (entityType === 'ECR') {
      await pool.request()
        .input('entityId', sql.Int, entityId)
        .input('username', sql.NVarChar(100), username)
        .query(`
          UPDATE dbo.EngineeringChangeRequests
          SET Status = 'Pending Approval', ModifiedBy = @username, ModifiedDate = GETDATE()
          WHERE Id = @entityId
        `);
    }

    // Return full workflow with steps
    const fullResult = await pool.request()
      .input('id', sql.Int, workflow.Id)
      .query('SELECT * FROM dbo.ApprovalWorkflowSteps WHERE WorkflowId = @id ORDER BY StepOrder, Id');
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
    const { decision, comments } = req.body;

    if (!decision || !['Approved', 'Rejected', 'ReviseAndResubmit'].includes(decision)) {
      return res.status(400).json({ error: 'decision must be Approved, Rejected, or ReviseAndResubmit' });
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

    // Update the step
    await pool.request()
      .input('stepId', sql.Int, step.Id)
      .input('decision', sql.NVarChar(50), decision)
      .input('comments', sql.NVarChar(sql.MAX), comments || null)
      .query(`
        UPDATE dbo.ApprovalWorkflowSteps
        SET Status = @decision, Decision = @decision, DecisionDate = GETDATE(),
            DecisionComments = @comments, ModifiedDate = GETDATE()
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
        for (const ns of parallelSteps) {
          await pool.request()
            .input('nsId', sql.Int, ns.Id)
            .query("UPDATE dbo.ApprovalWorkflowSteps SET Status = 'InProgress', ModifiedDate = GETDATE() WHERE Id = @nsId");

          const approverResult = await pool.request()
            .input('memberId', sql.Int, ns.ApproverMemberId)
            .query('SELECT AzureAdOid FROM dbo.Members WHERE Id = @memberId');
          const approverOid = approverResult.recordset[0]?.AzureAdOid;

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
            message: `${deciderName} approved step ${step.StepOrder}. Your approval is now needed.`
          });

          await createActionItem(pool, {
            assigneeMemberId: ns.ApproverMemberId,
            assigneeOid: approverOid,
            projectId: workflow.ProjectId,
            entityType: workflow.EntityType,
            entityId: workflow.EntityId,
            workflowId: workflow.Id,
            stepId: ns.Id,
            actionType: 'PendingApproval',
            title: `Approve ${workflow.EntityType} #${workflow.EntityId}`,
            dueDate: workflow.DueDate,
            priority: 'Normal'
          });
        }
      } else {
        // All steps completed — workflow approved
        await pool.request()
          .input('id', sql.Int, workflow.Id)
          .input('username', sql.NVarChar(100), username)
          .query(`
            UPDATE dbo.ApprovalWorkflows
            SET Status = 'Approved', CompletedDate = GETDATE(), ModifiedBy = @username, ModifiedDate = GETDATE()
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

        // Notify initiator
        if (workflow.InitiatedByMemberId) {
          const initiatorResult = await pool.request()
            .input('memberId', sql.Int, workflow.InitiatedByMemberId)
            .query('SELECT AzureAdOid FROM dbo.Members WHERE Id = @memberId');
          await createNotification(pool, {
            recipientMemberId: workflow.InitiatedByMemberId,
            recipientOid: initiatorResult.recordset[0]?.AzureAdOid,
            projectId: workflow.ProjectId,
            type: 'ApprovalDecision',
            entityType: workflow.EntityType,
            entityId: workflow.EntityId,
            workflowId: workflow.Id,
            title: `${workflow.EntityType} #${workflow.EntityId} has been approved`,
            message: 'All approvers have approved this item.'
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
      // Rejected or ReviseAndResubmit — workflow ends
      const finalStatus = decision === 'Rejected' ? 'Rejected' : 'Rejected';
      await pool.request()
        .input('id', sql.Int, workflow.Id)
        .input('status', sql.NVarChar(50), finalStatus)
        .input('username', sql.NVarChar(100), username)
        .query(`
          UPDATE dbo.ApprovalWorkflows
          SET Status = @status, CompletedDate = GETDATE(), ModifiedBy = @username, ModifiedDate = GETDATE()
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

      // Notify initiator
      if (workflow.InitiatedByMemberId) {
        const initiatorResult = await pool.request()
          .input('memberId', sql.Int, workflow.InitiatedByMemberId)
          .query('SELECT AzureAdOid FROM dbo.Members WHERE Id = @memberId');

        await createNotification(pool, {
          recipientMemberId: workflow.InitiatedByMemberId,
          recipientOid: initiatorResult.recordset[0]?.AzureAdOid,
          projectId: workflow.ProjectId,
          type: 'ApprovalDecision',
          entityType: workflow.EntityType,
          entityId: workflow.EntityId,
          workflowId: workflow.Id,
          title: `${workflow.EntityType} #${workflow.EntityId} has been ${decision === 'Rejected' ? 'rejected' : 'returned for revision'}`,
          message: `${deciderName}: ${comments || 'No comments provided.'}`
        });

        if (decision === 'ReviseAndResubmit') {
          await createActionItem(pool, {
            assigneeMemberId: workflow.InitiatedByMemberId,
            assigneeOid: initiatorResult.recordset[0]?.AzureAdOid,
            projectId: workflow.ProjectId,
            entityType: workflow.EntityType,
            entityId: workflow.EntityId,
            workflowId: workflow.Id,
            actionType: 'ReviseAndResubmit',
            title: `Revise and resubmit ${workflow.EntityType} #${workflow.EntityId}`,
            description: `${deciderName}: ${comments || ''}`,
            dueDate: workflow.DueDate,
            priority: 'High'
          });
        }
      }

      await logAudit(pool, {
        workflowId: workflow.Id,
        action: `Workflow${decision}`,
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
      .query('SELECT * FROM dbo.ApprovalWorkflowSteps WHERE WorkflowId = @id ORDER BY StepOrder, Id');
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

    // Revert ECR status to Draft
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

module.exports = router;
