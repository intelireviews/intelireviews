const express = require('express');
const multer = require('multer');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission, addProjectScope } = require('../middleware/permissions');
const { uploadFile, deleteFile } = require('../services/blobStorage');
const graph = require('../graph');

const designOfRecordUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = [
      'application/pdf',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error('Only PDF and PowerPoint files are allowed'), false);
  },
});

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

function getOid(req) {
  return req.user && req.user.oid;
}

const APP_BASE_URL = process.env.MSAL_REDIRECT_URI || 'https://inteliplanning.azurewebsites.net';
const EMAIL_SENDER = process.env.INVITE_SENDER_EMAIL || 'admin@intelireviews.com';

function getNextRevision(current) {
  if (!current) return 'A';
  const chars = current.toUpperCase().split('');
  let carry = true;
  for (let i = chars.length - 1; i >= 0 && carry; i--) {
    let code = chars[i].charCodeAt(0) + 1;
    if (code > 90) {
      chars[i] = 'A';
      carry = true;
    } else {
      chars[i] = String.fromCharCode(code);
      carry = false;
    }
  }
  if (carry) chars.unshift('A');
  return chars.join('');
}

let initialized = false;
async function ensureTables(pool) {
  if (initialized) return;
  try {
    const check = (name) => pool.request().query(`SELECT OBJECT_ID('dbo.${name}') AS tid`);

    const [dr, drd, drm, dra, drc, dri, drct, drcti, drcr] = await Promise.all([
      check('DesignReviews'),
      check('DesignReviewDocuments'),
      check('DesignReviewMembers'),
      check('DesignReviewAnnotations'),
      check('DesignReviewComments'),
      check('DesignReviewIssues'),
      check('DesignReviewChecklistTemplates'),
      check('DesignReviewChecklistTemplateItems'),
      check('DesignReviewChecklistResponses'),
    ]);

    if (!dr.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.DesignReviews (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          ProjectId INT NOT NULL,
          GroupId INT NULL,
          ReviewNumber NVARCHAR(50) NOT NULL,
          ReviewTypeId INT NULL,
          ReviewLevel NVARCHAR(20) NULL,
          Title NVARCHAR(500) NOT NULL,
          Description NVARCHAR(MAX) NULL,
          Status NVARCHAR(50) NOT NULL DEFAULT 'Draft',
          Revision NVARCHAR(10) NOT NULL DEFAULT 'A',
          ParentReviewId INT NULL,
          DueDate DATE NULL,
          DesignOfRecordFileName NVARCHAR(500) NULL,
          DesignOfRecordBlobUrl NVARCHAR(500) NULL,
          DesignOfRecordVersionId NVARCHAR(100) NULL,
          CreatedBy NVARCHAR(100) NOT NULL,
          ModifiedBy NVARCHAR(100) NOT NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CancelledBy NVARCHAR(100) NULL,
          CancelledDate DATETIME2 NULL,
          ClosedBy NVARCHAR(100) NULL,
          ClosedDate DATETIME2 NULL,
          DesignReviewChecklistTemplateId INT NULL,
          CONSTRAINT FK_DR_Projects FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id),
          CONSTRAINT FK_DR_Parent FOREIGN KEY (ParentReviewId) REFERENCES dbo.DesignReviews(Id)
        )
      `);
      console.log('DesignReviews table created');
      // Create checklist tables for new installs (FK will be added after)
      await pool.request().query(`
        IF OBJECT_ID('dbo.DesignReviewChecklistTemplates','U') IS NULL
        CREATE TABLE dbo.DesignReviewChecklistTemplates (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          ProjectId INT NOT NULL,
          TemplateName NVARCHAR(200) NOT NULL,
          Description NVARCHAR(500) NULL,
          State NVARCHAR(50) NOT NULL DEFAULT 'Active',
          CreatedBy NVARCHAR(100) NOT NULL,
          ModifiedBy NVARCHAR(100) NOT NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_DRCT_Projects FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id)
        )
      `);
      await pool.request().query(`
        IF OBJECT_ID('dbo.DesignReviewChecklistTemplateItems','U') IS NULL
        CREATE TABLE dbo.DesignReviewChecklistTemplateItems (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          TemplateId INT NOT NULL,
          SortOrder INT NOT NULL DEFAULT 0,
          ItemText NVARCHAR(1000) NOT NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_DRCTI_Template FOREIGN KEY (TemplateId) REFERENCES dbo.DesignReviewChecklistTemplates(Id) ON DELETE CASCADE
        )
      `);
      await pool.request().query(`
        IF OBJECT_ID('dbo.DesignReviewChecklistResponses','U') IS NULL
        CREATE TABLE dbo.DesignReviewChecklistResponses (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          DesignReviewId INT NOT NULL,
          TemplateItemId INT NOT NULL,
          Status TINYINT NOT NULL DEFAULT 1,
          Comments NVARCHAR(MAX) NULL,
          ModifiedByEmail NVARCHAR(256) NULL,
          ModifiedDate DATETIME2 NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_DRCR_Review FOREIGN KEY (DesignReviewId) REFERENCES dbo.DesignReviews(Id) ON DELETE CASCADE,
          CONSTRAINT FK_DRCR_TemplateItem FOREIGN KEY (TemplateItemId) REFERENCES dbo.DesignReviewChecklistTemplateItems(Id) ON DELETE CASCADE,
          CONSTRAINT UQ_DRCR_ReviewItem UNIQUE (DesignReviewId, TemplateItemId)
        )
      `);
      const fkCheck = await pool.request().query(`
        SELECT name FROM sys.foreign_keys WHERE parent_object_id = OBJECT_ID('dbo.DesignReviews') AND name = 'FK_DR_ChecklistTemplate'
      `);
      if (fkCheck.recordset.length === 0) {
        await pool.request().query(`
          ALTER TABLE dbo.DesignReviews ADD CONSTRAINT FK_DR_ChecklistTemplate
          FOREIGN KEY (DesignReviewChecklistTemplateId) REFERENCES dbo.DesignReviewChecklistTemplates(Id)
        `);
      }
    } else {
      // Ensure checklist tables exist before adding DesignReviewChecklistTemplateId FK
      if (!drct.recordset[0].tid) {
        await pool.request().query(`
          CREATE TABLE dbo.DesignReviewChecklistTemplates (
            Id INT IDENTITY(1,1) PRIMARY KEY,
            ProjectId INT NOT NULL,
            TemplateName NVARCHAR(200) NOT NULL,
            Description NVARCHAR(500) NULL,
            State NVARCHAR(50) NOT NULL DEFAULT 'Active',
            CreatedBy NVARCHAR(100) NOT NULL,
            ModifiedBy NVARCHAR(100) NOT NULL,
            CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
            ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
            CONSTRAINT FK_DRCT_Projects FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id)
          )
        `);
        console.log('DesignReviewChecklistTemplates table created');
      }
      if (!drcti.recordset[0].tid) {
        await pool.request().query(`
          CREATE TABLE dbo.DesignReviewChecklistTemplateItems (
            Id INT IDENTITY(1,1) PRIMARY KEY,
            TemplateId INT NOT NULL,
            SortOrder INT NOT NULL DEFAULT 0,
            ItemText NVARCHAR(1000) NOT NULL,
            CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
            ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
            CONSTRAINT FK_DRCTI_Template FOREIGN KEY (TemplateId) REFERENCES dbo.DesignReviewChecklistTemplates(Id) ON DELETE CASCADE
          )
        `);
        console.log('DesignReviewChecklistTemplateItems table created');
      }
      if (!drcr.recordset[0].tid) {
        await pool.request().query(`
          CREATE TABLE dbo.DesignReviewChecklistResponses (
            Id INT IDENTITY(1,1) PRIMARY KEY,
            DesignReviewId INT NOT NULL,
            TemplateItemId INT NOT NULL,
            Status TINYINT NOT NULL DEFAULT 1,
            Comments NVARCHAR(MAX) NULL,
            ModifiedByEmail NVARCHAR(256) NULL,
            ModifiedDate DATETIME2 NULL,
            CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
            CONSTRAINT FK_DRCR_Review FOREIGN KEY (DesignReviewId) REFERENCES dbo.DesignReviews(Id) ON DELETE CASCADE,
            CONSTRAINT FK_DRCR_TemplateItem FOREIGN KEY (TemplateItemId) REFERENCES dbo.DesignReviewChecklistTemplateItems(Id) ON DELETE CASCADE,
            CONSTRAINT UQ_DRCR_ReviewItem UNIQUE (DesignReviewId, TemplateItemId)
          )
        `);
        console.log('DesignReviewChecklistResponses table created');
      }

      // Migration: add Revision and ParentReviewId if missing
      const cols = await pool.request().query(`
        SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'DesignReviews'
      `);
      const colNames = cols.recordset.map(r => r.COLUMN_NAME);
      if (!colNames.includes('Revision')) {
        await pool.request().query(`ALTER TABLE dbo.DesignReviews ADD Revision NVARCHAR(10) NOT NULL DEFAULT 'A'`);
        console.log('DesignReviews: added Revision column');
      }
      if (!colNames.includes('ParentReviewId')) {
        await pool.request().query(`ALTER TABLE dbo.DesignReviews ADD ParentReviewId INT NULL`);
        const fkCheck = await pool.request().query(`
          SELECT name FROM sys.foreign_keys WHERE parent_object_id = OBJECT_ID('dbo.DesignReviews') AND name = 'FK_DR_Parent'
        `);
        if (fkCheck.recordset.length === 0) {
          await pool.request().query(`ALTER TABLE dbo.DesignReviews ADD CONSTRAINT FK_DR_Parent FOREIGN KEY (ParentReviewId) REFERENCES dbo.DesignReviews(Id)`);
        }
        console.log('DesignReviews: added ParentReviewId column');
      }
      if (!colNames.includes('DesignOfRecordFileName')) {
        await pool.request().query(`ALTER TABLE dbo.DesignReviews ADD DesignOfRecordFileName NVARCHAR(500) NULL`);
        console.log('DesignReviews: added DesignOfRecordFileName column');
      }
      if (!colNames.includes('DesignOfRecordBlobUrl')) {
        await pool.request().query(`ALTER TABLE dbo.DesignReviews ADD DesignOfRecordBlobUrl NVARCHAR(500) NULL`);
        console.log('DesignReviews: added DesignOfRecordBlobUrl column');
      }
      if (!colNames.includes('DesignOfRecordVersionId')) {
        await pool.request().query(`ALTER TABLE dbo.DesignReviews ADD DesignOfRecordVersionId NVARCHAR(100) NULL`);
        console.log('DesignReviews: added DesignOfRecordVersionId column');
      }
      if (!colNames.includes('DesignReviewChecklistTemplateId')) {
        await pool.request().query(`ALTER TABLE dbo.DesignReviews ADD DesignReviewChecklistTemplateId INT NULL`);
        const fkCheck = await pool.request().query(`
          SELECT name FROM sys.foreign_keys WHERE parent_object_id = OBJECT_ID('dbo.DesignReviews') AND name = 'FK_DR_ChecklistTemplate'
        `);
        if (fkCheck.recordset.length === 0) {
          await pool.request().query(`
            ALTER TABLE dbo.DesignReviews ADD CONSTRAINT FK_DR_ChecklistTemplate 
            FOREIGN KEY (DesignReviewChecklistTemplateId) REFERENCES dbo.DesignReviewChecklistTemplates(Id)
          `);
        }
        console.log('DesignReviews: added DesignReviewChecklistTemplateId column');
      }
    }

    // DesignReviewDocuments: new schema has FileName instead of DocumentId (standalone uploads)
    const drdCols = drd.recordset[0].tid ? (await pool.request().query(`
      SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'DesignReviewDocuments'
    `)).recordset.map(r => r.COLUMN_NAME) : [];
    const needsDrdMigration = drd.recordset[0].tid && drdCols.includes('DocumentId');

    if (!drd.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.DesignReviewDocuments (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          DesignReviewId INT NOT NULL,
          FileName NVARCHAR(500) NOT NULL,
          PdfBlobUrl NVARCHAR(500) NULL,
          PdfVersionId NVARCHAR(100) NULL,
          SortOrder INT NOT NULL DEFAULT 0,
          AddedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          AddedBy NVARCHAR(100),
          CONSTRAINT FK_DRD_Review FOREIGN KEY (DesignReviewId) REFERENCES dbo.DesignReviews(Id) ON DELETE CASCADE
        )
      `);
      console.log('DesignReviewDocuments table created');
    } else if (needsDrdMigration) {
      await pool.request().query('IF OBJECT_ID(\'dbo.DesignReviewAnnotations\', \'U\') IS NOT NULL DROP TABLE dbo.DesignReviewAnnotations');
      await pool.request().query('DROP TABLE dbo.DesignReviewDocuments');
      await pool.request().query(`
        CREATE TABLE dbo.DesignReviewDocuments (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          DesignReviewId INT NOT NULL,
          FileName NVARCHAR(500) NOT NULL,
          PdfBlobUrl NVARCHAR(500) NULL,
          PdfVersionId NVARCHAR(100) NULL,
          SortOrder INT NOT NULL DEFAULT 0,
          AddedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          AddedBy NVARCHAR(100),
          CONSTRAINT FK_DRD_Review FOREIGN KEY (DesignReviewId) REFERENCES dbo.DesignReviews(Id) ON DELETE CASCADE
        )
      `);
      console.log('DesignReviewDocuments table migrated to new schema');
    }

    if (!drm.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.DesignReviewMembers (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          DesignReviewId INT NOT NULL,
          MemberId INT NOT NULL,
          Status NVARCHAR(50) NOT NULL DEFAULT 'Pending',
          CompletedDate DATETIME2 NULL,
          Comments NVARCHAR(MAX) NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_DRM_Review FOREIGN KEY (DesignReviewId) REFERENCES dbo.DesignReviews(Id) ON DELETE CASCADE
        )
      `);
      console.log('DesignReviewMembers table created');
    }

    const draExists = !!dra.recordset[0].tid;
    const draCols = draExists ? (await pool.request().query(`
      SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'DesignReviewAnnotations'
    `)).recordset.map(r => r.COLUMN_NAME) : [];
    const needsDraMigration = draExists && draCols.includes('DocumentId');

    if (!draExists || needsDraMigration) {
      await pool.request().query('IF OBJECT_ID(\'dbo.DesignReviewAnnotations\', \'U\') IS NOT NULL DROP TABLE dbo.DesignReviewAnnotations');
      await pool.request().query(`
        CREATE TABLE dbo.DesignReviewAnnotations (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          DesignReviewId INT NOT NULL,
          DesignReviewDocumentId INT NOT NULL,
          AnnotationBlobLink NVARCHAR(500) NOT NULL,
          AnnotationBlobVersionId NVARCHAR(100) NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_DRA_Review FOREIGN KEY (DesignReviewId) REFERENCES dbo.DesignReviews(Id) ON DELETE NO ACTION,
          CONSTRAINT FK_DRA_DRDoc FOREIGN KEY (DesignReviewDocumentId) REFERENCES dbo.DesignReviewDocuments(Id) ON DELETE CASCADE,
          CONSTRAINT UQ_DRA_ReviewDoc UNIQUE (DesignReviewId, DesignReviewDocumentId)
        )
      `);
      console.log('DesignReviewAnnotations table created/migrated');
    }

    if (!drc.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.DesignReviewComments (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          DesignReviewId INT NOT NULL,
          DesignReviewDocumentId INT NULL,
          MemberId INT NOT NULL,
          CommentText NVARCHAR(MAX) NOT NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_DRC_Review FOREIGN KEY (DesignReviewId) REFERENCES dbo.DesignReviews(Id) ON DELETE CASCADE,
          CONSTRAINT FK_DRC_DRDoc FOREIGN KEY (DesignReviewDocumentId) REFERENCES dbo.DesignReviewDocuments(Id) ON DELETE CASCADE
        )
      `);
      console.log('DesignReviewComments table created');
    } else {
      const drcCols = (await pool.request().query(`
        SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'DesignReviewComments'
      `)).recordset.map(r => r.COLUMN_NAME);
      if (drcCols.includes('DocumentId') && !drcCols.includes('DesignReviewDocumentId')) {
        await pool.request().query('ALTER TABLE dbo.DesignReviewComments ADD DesignReviewDocumentId INT NULL');
        await pool.request().query('ALTER TABLE dbo.DesignReviewComments DROP COLUMN DocumentId');
        const fkCheck = await pool.request().query(`
          SELECT name FROM sys.foreign_keys WHERE parent_object_id = OBJECT_ID('dbo.DesignReviewComments') AND name = 'FK_DRC_DRDoc'
        `);
        if (fkCheck.recordset.length === 0) {
          await pool.request().query('ALTER TABLE dbo.DesignReviewComments ADD CONSTRAINT FK_DRC_DRDoc FOREIGN KEY (DesignReviewDocumentId) REFERENCES dbo.DesignReviewDocuments(Id) ON DELETE CASCADE');
        }
        console.log('DesignReviewComments: migrated DocumentId to DesignReviewDocumentId');
      }
    }

    if (!dri.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.DesignReviewIssues (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          DesignReviewId INT NOT NULL,
          IssueNumber INT NOT NULL,
          Description NVARCHAR(MAX) NULL,
          ResponsibleId INT NULL,
          DueDate DATE NULL,
          Remarks NVARCHAR(MAX) NULL,
          Status NVARCHAR(20) NOT NULL DEFAULT 'Open',
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          ChecklistItemRef NVARCHAR(100) NULL,
          CONSTRAINT FK_DRI_Review FOREIGN KEY (DesignReviewId) REFERENCES dbo.DesignReviews(Id) ON DELETE CASCADE,
          CONSTRAINT FK_DRI_Responsible FOREIGN KEY (ResponsibleId) REFERENCES dbo.Members(Id)
        )
      `);
      console.log('DesignReviewIssues table created');
    } else {
      const driCols = await pool.request().query(`
        SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'DesignReviewIssues'
      `);
      const hasDueDate = driCols.recordset.some(r => r.COLUMN_NAME === 'DueDate');
      if (!hasDueDate) {
        await pool.request().query(`ALTER TABLE dbo.DesignReviewIssues ADD DueDate DATE NULL`);
        console.log('DesignReviewIssues: added DueDate column');
      }
    }

    const drcciCheck = await check('DesignReviewChecklistCustomItems');
    if (!drcciCheck.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.DesignReviewChecklistCustomItems (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          DesignReviewId INT NOT NULL,
          ItemNumber NVARCHAR(50) NULL,
          ItemText NVARCHAR(1000) NOT NULL,
          SortOrder INT NOT NULL DEFAULT 0,
          Status TINYINT NOT NULL DEFAULT 1,
          Comments NVARCHAR(MAX) NULL,
          ModifiedByEmail NVARCHAR(256) NULL,
          ModifiedDate DATETIME2 NULL,
          CreatedDate DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_DRCCI_Review FOREIGN KEY (DesignReviewId) REFERENCES dbo.DesignReviews(Id) ON DELETE CASCADE
        )
      `);
      console.log('DesignReviewChecklistCustomItems table created');
    }

    initialized = true;
  } catch (err) {
    console.error('ensureTables (designReviews) error:', err);
  }
}

async function generateReviewNumber(pool, projectId, groupId) {
  let groupNumber = null;
  if (groupId) {
    const grp = await pool.request()
      .input('gid', sql.Int, groupId)
      .query('SELECT GroupNumber FROM dbo.Groups WHERE Id = @gid');
    if (grp.recordset.length > 0) groupNumber = grp.recordset[0].GroupNumber;
  }

  const result = await pool.request()
    .input('projectId', sql.Int, projectId)
    .input('groupId', sql.Int, groupId || null)
    .query(`
      SELECT ReviewNumber FROM dbo.DesignReviews
      WHERE ProjectId = @projectId AND (@groupId IS NULL AND GroupId IS NULL OR GroupId = @groupId)
      ORDER BY Id DESC
    `);

  const prefix = groupNumber ? `DR-${groupNumber}` : 'DR';

  let maxNum = 0;
  for (const row of result.recordset) {
    const match = (row.ReviewNumber || '').match(/(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
}

async function createNotification(pool, { recipientMemberId, recipientOid, projectId, type, entityType, entityId, title, message, actionUrl }) {
  try {
    const notifExists = await pool.request().query("SELECT OBJECT_ID('dbo.Notifications') AS tid");
    if (!notifExists.recordset[0].tid) return;

    await pool.request()
      .input('recipientMemberId', sql.Int, recipientMemberId)
      .input('recipientOid', sql.NVarChar(100), recipientOid || null)
      .input('projectId', sql.Int, projectId || null)
      .input('type', sql.NVarChar(50), type)
      .input('entityType', sql.NVarChar(50), entityType || null)
      .input('entityId', sql.Int, entityId || null)
      .input('title', sql.NVarChar(500), title)
      .input('message', sql.NVarChar(sql.MAX), message || null)
      .input('actionUrl', sql.NVarChar(500), actionUrl || null)
      .query(`
        INSERT INTO dbo.Notifications
          (RecipientMemberId, RecipientOid, ProjectId, NotificationType, EntityType, EntityId, Title, Message, ActionUrl)
        VALUES
          (@recipientMemberId, @recipientOid, @projectId, @type, @entityType, @entityId, @title, @message, @actionUrl)
      `);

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
                      FROM dbo.Members m LEFT JOIN dbo.MemberSettings s ON s.MemberId = m.Id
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

          const fullUrl = actionUrl ? `${APP_BASE_URL}${actionUrl}` : APP_BASE_URL;
          const htmlBody = `
            <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;">
              <h2 style="color:#1a73e8;margin-bottom:16px;">${title}</h2>
              ${(message || '').split('\n').filter(Boolean).map(line => `<p style="font-size:14px;color:#333;line-height:1.6;margin:4px 0;">${line}</p>`).join('')}
              ${actionUrl ? `
              <div style="margin:24px 0;">
                <a href="${fullUrl}" style="display:inline-block;padding:12px 24px;background:#1a73e8;color:#fff;text-decoration:none;border-radius:6px;font-weight:600;font-size:14px;">Open in InteliPlanning</a>
              </div>` : ''}
              <hr style="border:none;border-top:1px solid #eee;margin:24px 0;" />
              <p style="font-size:11px;color:#999;">This is an automated notification from InteliPlanning.</p>
            </div>`;

          await graph.sendMail(EMAIL_SENDER, recipientEmail, title, htmlBody);
        } catch (emailErr) {
          console.error('Design review email notification failed:', emailErr.message);
        }
      })();
    }
  } catch (err) {
    console.error('createNotification (designReview) error:', err);
  }
}

async function createActionItem(pool, { assigneeMemberId, assigneeOid, projectId, entityType, entityId, actionType, title, description, dueDate, priority }) {
  try {
    const aiExists = await pool.request().query("SELECT OBJECT_ID('dbo.UserActionItems') AS tid");
    if (!aiExists.recordset[0].tid) return;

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
    console.error('createActionItem (designReview) error:', err);
  }
}

// GET all reviews (filter by projectId, status)
router.get('/', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const { projectId, status } = req.query;

    const conds = [];
    const request = pool.request();

    if (projectId) {
      conds.push('dr.ProjectId = @projectId');
      request.input('projectId', sql.Int, projectId);
    } else {
      addProjectScope(req, request, conds, 'dr.ProjectId');
    }

    if (status) {
      conds.push('dr.Status = @status');
      request.input('status', sql.NVarChar(50), status);
    }

    const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';

    const result = await request.query(`
      SELECT dr.*,
             drt.TypeName AS ReviewTypeName,
             g.GroupNumber,
             (SELECT COUNT(*) FROM dbo.DesignReviewDocuments WHERE DesignReviewId = dr.Id) AS DocumentCount,
             (SELECT COUNT(*) FROM dbo.DesignReviewMembers WHERE DesignReviewId = dr.Id) AS ReviewerCount,
             (SELECT COUNT(*) FROM dbo.DesignReviewMembers WHERE DesignReviewId = dr.Id AND Status = 'Completed') AS ReviewersCompleted
      FROM dbo.DesignReviews dr
      LEFT JOIN dbo.DesignReviewTypes drt ON dr.ReviewTypeId = drt.Id
      LEFT JOIN dbo.Groups g ON dr.GroupId = g.Id
      ${where}
      ORDER BY dr.Id DESC
    `);

    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/design-reviews error:', err);
    res.status(500).json({ error: 'Failed to fetch design reviews' });
  }
});

// GET single review with documents and members
router.get('/:id', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);

    const review = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT dr.*,
               drt.TypeName AS ReviewTypeName,
               g.GroupNumber
        FROM dbo.DesignReviews dr
        LEFT JOIN dbo.DesignReviewTypes drt ON dr.ReviewTypeId = drt.Id
        LEFT JOIN dbo.Groups g ON dr.GroupId = g.Id
        WHERE dr.Id = @id
      `);

    if (review.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review not found' });
    }

    const rootId = review.recordset[0].ParentReviewId || review.recordset[0].Id;

    const [docs, members, siblings] = await Promise.all([
      pool.request()
        .input('reviewId', sql.Int, req.params.id)
        .query(`
          SELECT drd.Id, drd.DesignReviewId, drd.FileName, drd.PdfBlobUrl, drd.PdfVersionId,
                 drd.SortOrder, drd.AddedDate, drd.AddedBy
          FROM dbo.DesignReviewDocuments drd
          WHERE drd.DesignReviewId = @reviewId
          ORDER BY drd.SortOrder, drd.AddedDate
        `),
      pool.request()
        .input('reviewId', sql.Int, req.params.id)
        .query(`
          SELECT drm.*, m.DisplayName, m.Email
          FROM dbo.DesignReviewMembers drm
          JOIN dbo.Members m ON drm.MemberId = m.Id
          WHERE drm.DesignReviewId = @reviewId
          ORDER BY drm.CreatedDate
        `),
      pool.request()
        .input('rootId', sql.Int, rootId)
        .query(`
          SELECT dr.Id, dr.ReviewNumber, dr.Revision, dr.Status, dr.Title
          FROM dbo.DesignReviews dr
          WHERE dr.Id = @rootId OR dr.ParentReviewId = @rootId
          ORDER BY dr.Revision
        `),
    ]);

    res.json({
      ...review.recordset[0],
      documents: docs.recordset,
      members: members.recordset,
      siblingRevisions: siblings.recordset,
    });
  } catch (err) {
    console.error('GET /api/design-reviews/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch design review' });
  }
});

// POST create review
router.post('/', requirePermission('designreviews', 'create'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const username = getUsername(req);
    const { ProjectId, GroupId, ReviewTypeId, ReviewLevel, Title, Description, DueDate } = req.body;

    if (!ProjectId || !Title) {
      return res.status(400).json({ error: 'ProjectId and Title are required' });
    }

    const reviewNumber = await generateReviewNumber(pool, ProjectId, GroupId);

    const result = await pool.request()
      .input('ProjectId', sql.Int, ProjectId)
      .input('GroupId', sql.Int, GroupId || null)
      .input('ReviewNumber', sql.NVarChar(50), reviewNumber)
      .input('ReviewTypeId', sql.Int, ReviewTypeId || null)
      .input('ReviewLevel', sql.NVarChar(20), ReviewLevel || null)
      .input('Title', sql.NVarChar(500), Title)
      .input('Description', sql.NVarChar(sql.MAX), Description || null)
      .input('DueDate', sql.Date, DueDate || null)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.DesignReviews
          (ProjectId, GroupId, ReviewNumber, ReviewTypeId, ReviewLevel, Title, Description, DueDate, Status, Revision, ParentReviewId, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES
          (@ProjectId, @GroupId, @ReviewNumber, @ReviewTypeId, @ReviewLevel, @Title, @Description, @DueDate, 'Draft', 'A', NULL, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/design-reviews error:', err);
    res.status(500).json({ error: 'Failed to create design review' });
  }
});

// PUT update review
router.put('/:id', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const username = getUsername(req);
    const { GroupId, ReviewTypeId, ReviewLevel, Title, Description, DueDate, DesignReviewChecklistTemplateId } = req.body;

    const existing = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Status FROM dbo.DesignReviews WHERE Id = @id');

    if (existing.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review not found' });
    }

    if (['Closed', 'Cancelled', 'Obsolete'].includes(existing.recordset[0].Status)) {
      return res.status(400).json({ error: 'Cannot edit a closed, cancelled, or obsolete review' });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('GroupId', sql.Int, GroupId || null)
      .input('ReviewTypeId', sql.Int, ReviewTypeId || null)
      .input('ReviewLevel', sql.NVarChar(20), ReviewLevel || null)
      .input('Title', sql.NVarChar(500), Title)
      .input('Description', sql.NVarChar(sql.MAX), Description || null)
      .input('DueDate', sql.Date, DueDate || null)
      .input('DesignReviewChecklistTemplateId', sql.Int, DesignReviewChecklistTemplateId || null)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.DesignReviews
        SET GroupId = @GroupId, ReviewTypeId = @ReviewTypeId, ReviewLevel = @ReviewLevel,
            Title = @Title, Description = @Description, DueDate = @DueDate,
            DesignReviewChecklistTemplateId = @DesignReviewChecklistTemplateId,
            ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/design-reviews/:id error:', err);
    res.status(500).json({ error: 'Failed to update design review' });
  }
});

// POST upload design of record (PDF or PowerPoint)
router.post('/:id/design-of-record/upload', requirePermission('designreviews', 'edit'), designOfRecordUpload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const pool = await getPool();
    const username = getUsername(req);
    const id = parseInt(req.params.id, 10);

    const review = await pool.request()
      .input('id', sql.Int, id)
      .query(`
        SELECT dr.Id, dr.ProjectId, dr.Status, dr.DesignOfRecordBlobUrl,
               p.CompanyId
        FROM dbo.DesignReviews dr
        JOIN dbo.Projects p ON dr.ProjectId = p.Id
        WHERE dr.Id = @id
      `);

    if (review.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review not found' });
    }

    const dr = review.recordset[0];
    if (['Closed', 'Cancelled', 'Obsolete'].includes(dr.Status || '')) {
      return res.status(400).json({ error: 'Cannot upload to a closed, cancelled, or obsolete review' });
    }

    if (dr.DesignOfRecordBlobUrl) {
      try { await deleteFile(dr.DesignOfRecordBlobUrl); } catch (_) { /* ignore */ }
    }

    const folderPath = `companies/${dr.CompanyId}/projects/${dr.ProjectId}/design-reviews/${id}`;
    const fileName = (req.file.originalname || 'design-of-record').replace(/[^a-zA-Z0-9._-]/g, '_');
    const result = await uploadFile(req.file.buffer, fileName, req.file.mimetype, folderPath, true);

    await pool.request()
      .input('id', sql.Int, id)
      .input('FileName', sql.NVarChar(500), fileName)
      .input('BlobUrl', sql.NVarChar(500), result.url)
      .input('VersionId', sql.NVarChar(100), result.versionId || null)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.DesignReviews
        SET DesignOfRecordFileName = @FileName, DesignOfRecordBlobUrl = @BlobUrl,
            DesignOfRecordVersionId = @VersionId, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        WHERE Id = @id
      `);

    const updated = await pool.request()
      .input('id', sql.Int, id)
      .query('SELECT DesignOfRecordFileName, DesignOfRecordBlobUrl FROM dbo.DesignReviews WHERE Id = @id');

    res.json(updated.recordset[0]);
  } catch (err) {
    console.error('POST /api/design-reviews/:id/design-of-record/upload error:', err);
    res.status(500).json({ error: err.message || 'Failed to upload design of record' });
  }
});

// DELETE design of record
router.delete('/:id/design-of-record', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    const id = parseInt(req.params.id, 10);

    const review = await pool.request()
      .input('id', sql.Int, id)
      .query('SELECT Status, DesignOfRecordBlobUrl FROM dbo.DesignReviews WHERE Id = @id');

    if (review.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review not found' });
    }

    const dr = review.recordset[0];
    if (['Closed', 'Cancelled', 'Obsolete'].includes(dr.Status || '')) {
      return res.status(400).json({ error: 'Cannot remove design of record from a closed, cancelled, or obsolete review' });
    }

    if (dr.DesignOfRecordBlobUrl) {
      try { await deleteFile(dr.DesignOfRecordBlobUrl); } catch (_) { /* ignore */ }
    }

    await pool.request()
      .input('id', sql.Int, id)
      .query(`
        UPDATE dbo.DesignReviews
        SET DesignOfRecordFileName = NULL, DesignOfRecordBlobUrl = NULL, DesignOfRecordVersionId = NULL
        WHERE Id = @id
      `);

    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/design-reviews/:id/design-of-record error:', err);
    res.status(500).json({ error: 'Failed to remove design of record' });
  }
});

// POST create new revision (from Closed or In Review)
router.post('/:id/new-revision', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const username = getUsername(req);
    const id = parseInt(req.params.id, 10);

    const current = await pool.request()
      .input('id', sql.Int, id)
      .query('SELECT * FROM dbo.DesignReviews WHERE Id = @id');

    if (current.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review not found' });
    }

    const dr = current.recordset[0];
    if (dr.Status !== 'Closed' && dr.Status !== 'In Review') {
      return res.status(400).json({ error: 'New revision can only be created from a Closed or In Review review' });
    }

    const rootId = dr.ParentReviewId || dr.Id;

    const siblings = await pool.request()
      .input('rootId', sql.Int, rootId)
      .query('SELECT Revision FROM dbo.DesignReviews WHERE Id = @rootId OR ParentReviewId = @rootId ORDER BY Id');

    let maxRevision = 'A';
    for (const row of siblings.recordset) {
      const r = (row.Revision || 'A').toUpperCase();
      if (r.length > maxRevision.length || (r.length === maxRevision.length && r > maxRevision)) {
        maxRevision = r;
      }
    }
    const nextRevision = getNextRevision(maxRevision);

    const insertResult = await pool.request()
      .input('ProjectId', sql.Int, dr.ProjectId)
      .input('GroupId', sql.Int, dr.GroupId || null)
      .input('ReviewNumber', sql.NVarChar(50), dr.ReviewNumber)
      .input('ReviewTypeId', sql.Int, dr.ReviewTypeId || null)
      .input('ReviewLevel', sql.NVarChar(20), dr.ReviewLevel || null)
      .input('Title', sql.NVarChar(500), dr.Title)
      .input('Description', sql.NVarChar(sql.MAX), dr.Description || null)
      .input('DueDate', sql.Date, dr.DueDate || null)
      .input('Revision', sql.NVarChar(10), nextRevision)
      .input('ParentReviewId', sql.Int, rootId)
      .input('DesignOfRecordFileName', sql.NVarChar(500), dr.DesignOfRecordFileName || null)
      .input('DesignOfRecordBlobUrl', sql.NVarChar(500), dr.DesignOfRecordBlobUrl || null)
      .input('DesignOfRecordVersionId', sql.NVarChar(100), dr.DesignOfRecordVersionId || null)
      .input('DesignReviewChecklistTemplateId', sql.Int, dr.DesignReviewChecklistTemplateId || null)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.DesignReviews
          (ProjectId, GroupId, ReviewNumber, ReviewTypeId, ReviewLevel, Title, Description, DueDate, Status, Revision, ParentReviewId, DesignOfRecordFileName, DesignOfRecordBlobUrl, DesignOfRecordVersionId, DesignReviewChecklistTemplateId, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@ProjectId, @GroupId, @ReviewNumber, @ReviewTypeId, @ReviewLevel, @Title, @Description, @DueDate, 'Draft', @Revision, @ParentReviewId, @DesignOfRecordFileName, @DesignOfRecordBlobUrl, @DesignOfRecordVersionId, @DesignReviewChecklistTemplateId, @CreatedBy, @CreatedBy)
      `);

    const newReview = insertResult.recordset[0];

    await pool.request()
      .input('id', sql.Int, id)
      .query("UPDATE dbo.DesignReviews SET Status = 'Obsolete' WHERE Id = @id");

    const openIssues = await pool.request()
      .input('reviewId', sql.Int, id)
      .query("SELECT Description, ResponsibleId, DueDate, Remarks FROM dbo.DesignReviewIssues WHERE DesignReviewId = @reviewId AND Status = 'Open'");

    if (openIssues.recordset.length > 0) {
      const maxNum = await pool.request()
        .input('reviewId', sql.Int, newReview.Id)
        .query('SELECT ISNULL(MAX(IssueNumber), 0) AS mx FROM dbo.DesignReviewIssues WHERE DesignReviewId = @reviewId');
      let nextNum = (maxNum.recordset[0].mx || 0) + 1;

      for (const issue of openIssues.recordset) {
        await pool.request()
          .input('DesignReviewId', sql.Int, newReview.Id)
          .input('IssueNumber', sql.Int, nextNum++)
          .input('Description', sql.NVarChar(sql.MAX), issue.Description || null)
          .input('ResponsibleId', sql.Int, issue.ResponsibleId || null)
          .input('DueDate', sql.Date, issue.DueDate || null)
          .input('Remarks', sql.NVarChar(sql.MAX), issue.Remarks || null)
          .query(`
            INSERT INTO dbo.DesignReviewIssues (DesignReviewId, IssueNumber, Description, ResponsibleId, DueDate, Remarks, Status)
            VALUES (@DesignReviewId, @IssueNumber, @Description, @ResponsibleId, @DueDate, @Remarks, 'Open')
          `);
      }
    }

    res.status(201).json(newReview);
  } catch (err) {
    console.error('POST /api/design-reviews/:id/new-revision error:', err);
    res.status(500).json({ error: 'Failed to create new revision' });
  }
});

// DELETE review (Draft only)
router.delete('/:id', requirePermission('designreviews', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);

    const existing = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Status FROM dbo.DesignReviews WHERE Id = @id');

    if (existing.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review not found' });
    }

    if (existing.recordset[0].Status !== 'Draft') {
      return res.status(400).json({ error: 'Only Draft reviews can be deleted' });
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.DesignReviewAnnotations WHERE DesignReviewId = @id');
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.DesignReviews WHERE Id = @id');

    res.json({ message: 'Design review deleted successfully' });
  } catch (err) {
    console.error('DELETE /api/design-reviews/:id error:', err);
    res.status(500).json({ error: 'Failed to delete design review' });
  }
});

// POST start review (Draft -> In Review)
router.post('/:id/start', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const username = getUsername(req);

    const review = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM dbo.DesignReviews WHERE Id = @id');

    if (review.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review not found' });
    }

    const dr = review.recordset[0];
    if (dr.Status !== 'Draft') {
      return res.status(400).json({ error: 'Only Draft reviews can be started' });
    }

    const memberCount = await pool.request()
      .input('reviewId', sql.Int, dr.Id)
      .query('SELECT COUNT(*) as cnt FROM dbo.DesignReviewMembers WHERE DesignReviewId = @reviewId');

    if (memberCount.recordset[0].cnt === 0) {
      return res.status(400).json({ error: 'At least one reviewer must be assigned before starting the review' });
    }

    const docCount = await pool.request()
      .input('reviewId', sql.Int, dr.Id)
      .query('SELECT COUNT(*) as cnt FROM dbo.DesignReviewDocuments WHERE DesignReviewId = @reviewId');

    if (docCount.recordset[0].cnt === 0) {
      return res.status(400).json({ error: 'At least one document must be assigned before starting the review' });
    }

    await pool.request()
      .input('id', sql.Int, dr.Id)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query("UPDATE dbo.DesignReviews SET Status = 'In Review', ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @id");

    // Update all reviewers to In Review
    await pool.request()
      .input('reviewId', sql.Int, dr.Id)
      .query("UPDATE dbo.DesignReviewMembers SET Status = 'In Review' WHERE DesignReviewId = @reviewId AND Status = 'Pending'");

    // Send notifications and action items to all reviewers
    const members = await pool.request()
      .input('reviewId', sql.Int, dr.Id)
      .query(`
        SELECT drm.MemberId, m.AzureAdOid, m.DisplayName, m.Email
        FROM dbo.DesignReviewMembers drm
        JOIN dbo.Members m ON drm.MemberId = m.Id
        WHERE drm.DesignReviewId = @reviewId
      `);

    for (const member of members.recordset) {
      await createNotification(pool, {
        recipientMemberId: member.MemberId,
        recipientOid: member.AzureAdOid,
        projectId: dr.ProjectId,
        type: 'ReviewAssignment',
        entityType: 'DesignReview',
        entityId: dr.Id,
        title: `Design review assigned: ${dr.ReviewNumber} - ${dr.Title}`,
        message: `You have been assigned as a reviewer for ${dr.ReviewNumber}.\nPlease review the documents and mark your review as complete when ready.`,
        actionUrl: null,
      });

      await createActionItem(pool, {
        assigneeMemberId: member.MemberId,
        assigneeOid: member.AzureAdOid,
        projectId: dr.ProjectId,
        entityType: 'DesignReview',
        entityId: dr.Id,
        actionType: 'PendingReview',
        title: `Review required: ${dr.ReviewNumber} - ${dr.Title}`,
        description: `Review the documents in design review ${dr.ReviewNumber} and mark complete when ready.`,
        dueDate: dr.DueDate,
        priority: 'Normal',
      });
    }

    res.json({ message: 'Design review started', status: 'In Review' });
  } catch (err) {
    console.error('POST /api/design-reviews/:id/start error:', err);
    res.status(500).json({ error: 'Failed to start design review' });
  }
});

// POST close review
router.post('/:id/close', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const username = getUsername(req);

    const review = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM dbo.DesignReviews WHERE Id = @id');

    if (review.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review not found' });
    }

    const dr = review.recordset[0];
    if (dr.Status !== 'In Review') {
      return res.status(400).json({ error: 'Only In Review reviews can be closed' });
    }

    const openIssues = await pool.request()
      .input('reviewId', sql.Int, dr.Id)
      .query("SELECT COUNT(*) AS cnt FROM dbo.DesignReviewIssues WHERE DesignReviewId = @reviewId AND Status = 'Open'");
    if ((openIssues.recordset[0]?.cnt || 0) > 0) {
      return res.status(400).json({ error: 'Cannot close design review while there are open issues. Please close all open issues first.' });
    }

    await pool.request()
      .input('id', sql.Int, dr.Id)
      .input('ClosedBy', sql.NVarChar(100), username)
      .query("UPDATE dbo.DesignReviews SET Status = 'Closed', ClosedBy = @ClosedBy, ClosedDate = GETDATE(), ModifiedBy = @ClosedBy, ModifiedDate = GETDATE() WHERE Id = @id");

    // Dismiss open action items for this review
    await pool.request()
      .input('entityId', sql.Int, dr.Id)
      .query("UPDATE dbo.UserActionItems SET Status = 'Completed', CompletedDate = GETDATE(), ModifiedDate = GETDATE() WHERE EntityType = 'DesignReview' AND EntityId = @entityId AND Status = 'Open'");

    // Notify all reviewers that the review is closed
    const members = await pool.request()
      .input('reviewId', sql.Int, dr.Id)
      .query(`
        SELECT drm.MemberId, m.AzureAdOid
        FROM dbo.DesignReviewMembers drm
        JOIN dbo.Members m ON drm.MemberId = m.Id
        WHERE drm.DesignReviewId = @reviewId
      `);

    for (const member of members.recordset) {
      await createNotification(pool, {
        recipientMemberId: member.MemberId,
        recipientOid: member.AzureAdOid,
        projectId: dr.ProjectId,
        type: 'ReviewClosed',
        entityType: 'DesignReview',
        entityId: dr.Id,
        title: `Design review closed: ${dr.ReviewNumber} - ${dr.Title}`,
        message: `The design review ${dr.ReviewNumber} has been closed.`,
      });
    }

    res.json({ message: 'Design review closed', status: 'Closed' });
  } catch (err) {
    console.error('POST /api/design-reviews/:id/close error:', err);
    res.status(500).json({ error: 'Failed to close design review' });
  }
});

// POST cancel review
router.post('/:id/cancel', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    await ensureTables(pool);
    const username = getUsername(req);

    const review = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM dbo.DesignReviews WHERE Id = @id');

    if (review.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review not found' });
    }

    const dr = review.recordset[0];
    if (dr.Status === 'Closed' || dr.Status === 'Cancelled') {
      return res.status(400).json({ error: 'Review is already closed or cancelled' });
    }

    await pool.request()
      .input('id', sql.Int, dr.Id)
      .input('CancelledBy', sql.NVarChar(100), username)
      .query("UPDATE dbo.DesignReviews SET Status = 'Cancelled', CancelledBy = @CancelledBy, CancelledDate = GETDATE(), ModifiedBy = @CancelledBy, ModifiedDate = GETDATE() WHERE Id = @id");

    // Dismiss open action items
    await pool.request()
      .input('entityId', sql.Int, dr.Id)
      .query("UPDATE dbo.UserActionItems SET Status = 'Completed', CompletedDate = GETDATE(), ModifiedDate = GETDATE() WHERE EntityType = 'DesignReview' AND EntityId = @entityId AND Status = 'Open'");

    // Notify reviewers if review was In Review
    if (dr.Status === 'In Review') {
      const members = await pool.request()
        .input('reviewId', sql.Int, dr.Id)
        .query(`
          SELECT drm.MemberId, m.AzureAdOid
          FROM dbo.DesignReviewMembers drm
          JOIN dbo.Members m ON drm.MemberId = m.Id
          WHERE drm.DesignReviewId = @reviewId
        `);

      for (const member of members.recordset) {
        await createNotification(pool, {
          recipientMemberId: member.MemberId,
          recipientOid: member.AzureAdOid,
          projectId: dr.ProjectId,
          type: 'ReviewCancelled',
          entityType: 'DesignReview',
          entityId: dr.Id,
          title: `Design review cancelled: ${dr.ReviewNumber} - ${dr.Title}`,
          message: `The design review ${dr.ReviewNumber} has been cancelled.`,
        });
      }
    }

    res.json({ message: 'Design review cancelled', status: 'Cancelled' });
  } catch (err) {
    console.error('POST /api/design-reviews/:id/cancel error:', err);
    res.status(500).json({ error: 'Failed to cancel design review' });
  }
});

router.ensureDesignReviewTables = ensureTables;
router.createReviewNotification = createNotification;
router.createReviewActionItem = createActionItem;
module.exports = router;
