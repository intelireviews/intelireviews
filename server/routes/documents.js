const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission, addProjectScope } = require('../middleware/permissions');
const { deleteFile } = require('../services/blobStorage');
const { ensureEvaPlaceholderCatalog } = require('../evaCatalogEnsure');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// Helper: get next revision letter (A->B->...->Z->AA->AB->...)
function getNextRevision(current) {
  if (!current) return 'A';
  const chars = current.toUpperCase().split('');
  let carry = true;
  for (let i = chars.length - 1; i >= 0 && carry; i--) {
    let code = chars[i].charCodeAt(0) + 1;
    if (code > 90) { // past Z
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

// Helper: look up a DocumentStatus Id by name
async function getStatusId(pool, statusName) {
  const result = await pool.request()
    .input('StatusName', sql.NVarChar(150), statusName)
    .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
  return result.recordset.length > 0 ? result.recordset[0].Id : null;
}

/** Document type code forced when EVA task type is not document-linkable */
const EVA_AUTO_DOC_TYPE = 'TASK';
/** Fixed document number for non–document-linkable EVA task types (group stays 00000). */
const EVA_NON_LINKABLE_DOC_NUMBER = '000';

function isTaskTypeDocumentLinkable(row) {
  if (!row) return false;
  return row.DocumentLinkable === true || row.DocumentLinkable === 1;
}

/** Ensure global document type TASK exists (non-linkable EVA task types). */
async function ensureEvaTaskDocumentType(pool) {
  const check = await pool.request().query(`SELECT 1 AS x FROM dbo.DocumentTypes WHERE Type = N'TASK'`);
  if (check.recordset.length > 0) return;
  await pool.request().query(`
    INSERT INTO dbo.DocumentTypes (Type, TypeDescription, ADMSType, ADMSTypeDescription, State, CreatedBy, ModifiedBy)
    VALUES (
      N'TASK',
      N'EVA Task / As-built placeholder document',
      N'TASK',
      N'EVA Task / As-built placeholder document',
      N'Active',
      N'system',
      N'system'
    )
  `);
  console.log('DocumentTypes: inserted TASK for non-linkable EVA task types');
}

function isSqlDuplicateKeyError(err) {
  const n = err && (err.number != null ? err.number : err.code);
  return n === 2627 || n === 2601;
}

async function getTaskTypeRowForProject(pool, projectId, taskTypeId) {
  if (!taskTypeId) return null;
  const r = await pool.request()
    .input('id', sql.Int, taskTypeId)
    .input('pid', sql.Int, projectId)
    .query(`
      SELECT Name, DocumentLinkable, KPIRelevance FROM dbo.TaskTypes
      WHERE Id = @id AND ProjectId = @pid
    `);
  return r.recordset[0] || null;
}

async function getEvaPlaceholderGroupId(pool, projectId) {
  const r = await pool.request()
    .input('pid', sql.Int, projectId)
    .query(`SELECT Id FROM dbo.Groups WHERE ProjectId = @pid AND GroupNumber = N'00000'`);
  return r.recordset.length ? r.recordset[0].Id : null;
}

/** When EVA task type is not document-linkable, force doc number, group 00000, and document type TASK. */
async function applyEvaTaskNormalizationToBody(pool, projectId, taskTypeId, body) {
  const meta = await getTaskTypeRowForProject(pool, projectId, taskTypeId);
  if (!meta || isTaskTypeDocumentLinkable(meta)) return;
  await ensureEvaTaskDocumentType(pool);
  const gid = await getEvaPlaceholderGroupId(pool, projectId);
  if (gid == null) {
    throw Object.assign(new Error('EVA placeholder group 00000 is missing for this project.'), { statusCode: 500 });
  }
  body.DocNumber = EVA_NON_LINKABLE_DOC_NUMBER;
  body.GroupId = gid;
  body.DocTypeId = EVA_AUTO_DOC_TYPE;
}

/** Validate TaskTypeId / WBSId for a document row; returns { error: string } or null */
async function validateDocumentEva(pool, projectId, taskTypeId, wbsId) {
  if (taskTypeId) {
    const tt = await getTaskTypeRowForProject(pool, projectId, taskTypeId);
    if (!tt) {
      return { error: 'Task type is invalid for this project.' };
    }
    if (!isTaskTypeDocumentLinkable(tt)) {
      if (!wbsId) {
        return { error: 'WBS is required for task types that are not document-linkable.' };
      }
    }
  }
  if (wbsId) {
    const r = await pool.request()
      .input('wbs', sql.Int, wbsId)
      .input('pid', sql.Int, projectId)
      .query(`
        SELECT 1 AS ok FROM dbo.WBSItems WHERE WBSId = @wbs AND ProjectId = @pid
      `);
    if (r.recordset.length === 0) {
      return { error: 'WBS item is invalid for this project.' };
    }
  }
  return null;
}

async function migrateDocumentsRemoveProjectTasks(pool) {
  const ttCol = await pool.request().query(`SELECT 1 AS x FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'TaskTypeId'`);
  if (ttCol.recordset.length === 0) {
    await pool.request().query('ALTER TABLE dbo.Documents ADD TaskTypeId INT NULL');
  }
  const wbsCol = await pool.request().query(`SELECT 1 AS x FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'WBSId'`);
  if (wbsCol.recordset.length === 0) {
    await pool.request().query('ALTER TABLE dbo.Documents ADD WBSId INT NULL');
  }
  const taskIdCol = await pool.request().query(`SELECT 1 AS x FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'TaskId'`);
  if (taskIdCol.recordset.length > 0) {
    const pt = await pool.request().query(`SELECT OBJECT_ID('dbo.ProjectTasks') AS oid`);
    if (pt.recordset[0].oid) {
      await pool.request().query(`
        UPDATE d SET d.WBSId = pt.WBSId, d.TaskTypeId = pt.TaskTypeId
        FROM dbo.Documents d
        INNER JOIN dbo.ProjectTasks pt ON d.TaskId = pt.Id
        WHERE d.TaskId IS NOT NULL
      `);
    }
    try {
      await pool.request().query('ALTER TABLE dbo.Documents DROP CONSTRAINT FK_Documents_ProjectTasks');
    } catch (e) { /* constraint name may differ */ }
    try {
      const idxCheck = await pool.request().query(`SELECT 1 AS x FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'IX_Documents_TaskId'`);
      if (idxCheck.recordset.length > 0) {
        await pool.request().query('DROP INDEX IX_Documents_TaskId ON dbo.Documents');
      }
    } catch (e) { /* ignore */ }
    await pool.request().query('ALTER TABLE dbo.Documents DROP COLUMN TaskId');
  }
  const fkTT = await pool.request().query(`SELECT 1 AS x FROM sys.foreign_keys WHERE parent_object_id = OBJECT_ID('dbo.Documents') AND name = 'FK_Documents_TaskTypes'`);
  if (fkTT.recordset.length === 0) {
    try {
      await pool.request().query('ALTER TABLE dbo.Documents WITH CHECK ADD CONSTRAINT FK_Documents_TaskTypes FOREIGN KEY(TaskTypeId) REFERENCES dbo.TaskTypes(Id)');
    } catch (e) {
      console.warn('documents migrate: FK_Documents_TaskTypes', e.message);
    }
  }
  const fkW = await pool.request().query(`SELECT 1 AS x FROM sys.foreign_keys WHERE parent_object_id = OBJECT_ID('dbo.Documents') AND name = 'FK_Documents_WBSItems'`);
  if (fkW.recordset.length === 0) {
    try {
      await pool.request().query('ALTER TABLE dbo.Documents WITH CHECK ADD CONSTRAINT FK_Documents_WBSItems FOREIGN KEY(WBSId) REFERENCES dbo.WBSItems(WBSId)');
    } catch (e) {
      console.warn('documents migrate: FK_Documents_WBSItems', e.message);
    }
  }
  const ixTt = await pool.request().query(`SELECT 1 AS x FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'IX_Documents_TaskTypeId'`);
  if (ixTt.recordset.length === 0) {
    await pool.request().query('CREATE NONCLUSTERED INDEX IX_Documents_TaskTypeId ON dbo.Documents (TaskTypeId)');
  }
  const ixWbs = await pool.request().query(`SELECT 1 AS x FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'IX_Documents_WBSId'`);
  if (ixWbs.recordset.length === 0) {
    await pool.request().query('CREATE NONCLUSTERED INDEX IX_Documents_WBSId ON dbo.Documents (WBSId)');
  }
  const ptOid = await pool.request().query(`SELECT OBJECT_ID('dbo.ProjectTasks') AS oid`);
  if (ptOid.recordset[0].oid) {
    await pool.request().query('DROP TABLE dbo.ProjectTasks');
    console.log('documents: dropped dbo.ProjectTasks (migrated to Documents.TaskTypeId/WBSId)');
  }
}

// Seed data per project (all for ProjectId 1) - GroupNumber will be resolved to GroupId at seed time
const SEED_DATA = [
  { ProjectId: 1, DocNumber: 'DOC-001', DocTitle: 'Project Scope Document', RevInternal: 'A', DocTypeId: 'DRW', GroupNumber: '15200', PlannedHours: 8.5, BaselineStartDate: '2024-01-10', BaselineFinishDate: '2024-01-22', ActualStartDate: '2024-01-10', ActualFinishDate: '2024-01-20' },
  { ProjectId: 1, DocNumber: 'DOC-002', DocTitle: 'Technical Specification for HVAC', RevInternal: 'B', DocTypeId: 'SPE', GroupNumber: '15300', PlannedHours: 12.0, BaselineStartDate: '2024-01-15', BaselineFinishDate: '2024-01-27', ActualStartDate: '2024-01-15', ActualFinishDate: '2024-01-25' },
  { ProjectId: 1, DocNumber: 'DOC-003', DocTitle: 'Structural Drawings Set 1', RevInternal: 'C', DocTypeId: 'DRW', GroupNumber: '15200', PlannedHours: 16.0, BaselineStartDate: '2024-01-10', BaselineFinishDate: '2024-01-22', ActualStartDate: '2024-01-10', ActualFinishDate: '2024-01-20' },
  { ProjectId: 1, DocNumber: 'DOC-004', DocTitle: 'Electrical Schematics', RevInternal: 'A', DocTypeId: 'DRW', GroupNumber: '16100', PlannedHours: 10.5, BaselineStartDate: '2024-01-20', BaselineFinishDate: '2024-02-01', ActualStartDate: '2024-01-22', ActualFinishDate: null },
  { ProjectId: 1, DocNumber: 'DOC-006', DocTitle: 'Concrete Mix Design', RevInternal: 'A', DocTypeId: 'REP', GroupNumber: '15400', PlannedHours: 4.0, BaselineStartDate: '2024-01-10', BaselineFinishDate: '2024-01-22', ActualStartDate: '2024-01-10', ActualFinishDate: '2024-01-20' },
];

// Ensure table exists and seed
async function ensureTableExists() {
  try {
    const pool = await getPool();
    const tableCheck = await pool.request().query(`SELECT COUNT(*) as cnt FROM sys.tables WHERE name = 'Documents'`);

    if (tableCheck.recordset[0].cnt === 0) {
      await pool.request().query(`
        CREATE TABLE dbo.Documents (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          ProjectId INT NOT NULL,
          DocNumber NVARCHAR(100) NOT NULL,
          DocTitle NVARCHAR(500),
          RevInternal NVARCHAR(50),
          DocTypeId NVARCHAR(150),
          DocumentStatusId INT NULL,
          OriginalDocumentId INT NULL,
          TaskTypeId INT NULL,
          WBSId INT NULL,
          GroupId INT NULL,
          DateReleased DATETIME NULL,
          DateRevised DATETIME NULL,
          ReleasedBy NVARCHAR(100),
          RevisedBy NVARCHAR(100),
          ReleaseDocLink NVARCHAR(500) NULL,
          PlannedHours FLOAT DEFAULT 0,
          HoursOverridden BIT NOT NULL DEFAULT 0,
          BaselineStartDate DATE NULL,
          BaselineFinishDate DATE NULL,
          ActualStartDate DATE NULL,
          ActualFinishDate DATE NULL,
          CreatedBy NVARCHAR(100),
          ModifiedBy NVARCHAR(100),
          CreatedDate DATETIME DEFAULT GETDATE(),
          ModifiedDate DATETIME DEFAULT GETDATE()
        )
      `);

      const defaultStatusId = await getStatusId(pool, 'In Progress');
      for (const doc of SEED_DATA) {
        // Resolve GroupNumber to GroupId
        let groupId = null;
        if (doc.GroupNumber) {
          const groupLookup = await pool.request()
            .input('GroupNumber', sql.NVarChar(50), doc.GroupNumber)
            .query('SELECT Id FROM dbo.Groups WHERE GroupNumber = @GroupNumber');
          groupId = groupLookup.recordset.length > 0 ? groupLookup.recordset[0].Id : null;
        }
        await pool.request()
          .input('ProjectId', sql.Int, doc.ProjectId)
          .input('DocNumber', sql.NVarChar(100), doc.DocNumber)
          .input('DocTitle', sql.NVarChar(500), doc.DocTitle)
          .input('RevInternal', sql.NVarChar(50), doc.RevInternal)
          .input('DocTypeId', sql.NVarChar(150), doc.DocTypeId)
          .input('DocumentStatusId', sql.Int, defaultStatusId)
          .input('GroupId', sql.Int, groupId)
          .input('PlannedHours', sql.Float, doc.PlannedHours || 0)
          .input('BaselineStartDate', sql.Date, doc.BaselineStartDate ? new Date(doc.BaselineStartDate) : null)
          .input('BaselineFinishDate', sql.Date, doc.BaselineFinishDate ? new Date(doc.BaselineFinishDate) : null)
          .input('ActualStartDate', sql.Date, doc.ActualStartDate ? new Date(doc.ActualStartDate) : null)
          .input('ActualFinishDate', sql.Date, doc.ActualFinishDate ? new Date(doc.ActualFinishDate) : null)
          .input('CreatedBy', sql.NVarChar(100), 'system')
          .query(`
            INSERT INTO dbo.Documents (ProjectId, DocNumber, DocTitle, RevInternal, DocTypeId,
              DocumentStatusId, GroupId, PlannedHours, BaselineStartDate, BaselineFinishDate, ActualStartDate, ActualFinishDate,
              CreatedBy, ModifiedBy)
            VALUES (@ProjectId, @DocNumber, @DocTitle, @RevInternal, @DocTypeId,
              @DocumentStatusId, @GroupId, @PlannedHours, @BaselineStartDate, @BaselineFinishDate, @ActualStartDate, @ActualFinishDate,
          @CreatedBy, @CreatedBy)
      `);
      }
    } else {
      // Migration: add OriginalDocumentId if missing
      const cols = ['OriginalDocumentId INT NULL', 'ReleaseDocLink NVARCHAR(500) NULL', 'DocumentStatusId INT NULL'];
      for (const colDef of cols) {
        const colName = colDef.split(' ')[0];
        const check = await pool.request().query(`
          SELECT COUNT(*) as cnt FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = '${colName}'
        `);
        if (check.recordset[0].cnt === 0) {
          await pool.request().query(`ALTER TABLE dbo.Documents ADD ${colDef}`);
        }
      }

      // Drop deprecated columns if they exist
      const deprecatedCols = ['SubmittalId', 'SubmittalStatus', 'ReturnStatus', 'SubmittedBy', 'DocumentStatus', 'ContractSection'];
      for (const colName of deprecatedCols) {
        const check = await pool.request().query(`
          SELECT COUNT(*) as cnt FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = '${colName}'
        `);
        if (check.recordset[0].cnt > 0) {
          // Drop default constraints first
          const constraints = await pool.request().query(`
            SELECT dc.name AS constraint_name FROM sys.default_constraints dc
            JOIN sys.columns c ON dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id
            WHERE c.object_id = OBJECT_ID('dbo.Documents') AND c.name = '${colName}'
          `);
          for (const row of constraints.recordset) {
            await pool.request().query(`ALTER TABLE dbo.Documents DROP CONSTRAINT [${row.constraint_name}]`);
          }
          await pool.request().query(`ALTER TABLE dbo.Documents DROP COLUMN [${colName}]`);
        }
      }

      // Drop the unique constraint if it still exists (we'll manage uniqueness per non-obsolete docs)
      try {
        await pool.request().query(`
          IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'UQ_Documents_DocNumber_DocType_Contract')
            ALTER TABLE dbo.Documents DROP CONSTRAINT UQ_Documents_DocNumber_DocType_Contract
        `);
      } catch (e) { /* ignore */ }

      // Migrate DocTypeId old names
      const migrationMap = { 'Drawings': 'DRW', 'Calculations': 'REP', 'Specifications': 'SPE' };
      for (const [oldName, newCode] of Object.entries(migrationMap)) {
        const updated = await pool.request()
          .input('OldName', sql.NVarChar(150), oldName)
          .input('NewCode', sql.NVarChar(150), newCode)
          .query(`UPDATE dbo.Documents SET DocTypeId = @NewCode WHERE DocTypeId = @OldName`);
      }

      // Migration: remove ProjectTasks / TaskId; add TaskTypeId, WBSId
      await migrateDocumentsRemoveProjectTasks(pool);

      // Migration: add HoursOverridden column if missing
      const hoCheck = await pool.request().query(`
        SELECT 1 AS found FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'HoursOverridden'
      `);
      if (hoCheck.recordset.length === 0) {
        await pool.request().query(`ALTER TABLE dbo.Documents ADD HoursOverridden BIT NOT NULL DEFAULT 0`);
      }

      // Migration: add BaselinePlannedHours, CurrentStartDate, CurrentFinishDate (Engineering Budget refactor)
      const newBudgetCols = [
        { name: 'BaselinePlannedHours', def: 'BaselinePlannedHours FLOAT NULL DEFAULT 0' },
        { name: 'CurrentStartDate', def: 'CurrentStartDate DATE NULL' },
        { name: 'CurrentFinishDate', def: 'CurrentFinishDate DATE NULL' }
      ];
      for (const { name, def } of newBudgetCols) {
        const colCheck = await pool.request().query(`
          SELECT 1 AS found FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = '${name}'
        `);
        if (colCheck.recordset.length === 0) {
          await pool.request().query(`ALTER TABLE dbo.Documents ADD ${def}`);
        }
      }

      // Migration: add GroupId column and backfill from [Group] string
      const groupIdCheck = await pool.request().query(`
        SELECT 1 AS found FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'GroupId'
      `);
      if (groupIdCheck.recordset.length === 0) {
        await pool.request().query(`ALTER TABLE dbo.Documents ADD GroupId INT NULL`);

        // Backfill GroupId from [Group] string -> Groups.Id
        const backfilled = await pool.request().query(`
          UPDATE d SET d.GroupId = g.Id
          FROM dbo.Documents d
          INNER JOIN dbo.Groups g ON g.GroupNumber = d.[Group]
          WHERE d.GroupId IS NULL AND d.[Group] IS NOT NULL
        `);
      } else {
        // Backfill any remaining NULL GroupId values (e.g. if groups were restored after initial migration)
        const remainingBackfill = await pool.request().query(`
          UPDATE d SET d.GroupId = g.Id
          FROM dbo.Documents d
          INNER JOIN dbo.Groups g ON g.GroupNumber = d.[Group]
          WHERE d.GroupId IS NULL AND d.[Group] IS NOT NULL
        `);
      }

      // Migration: DocumentRevisionMetadata table (separate table for audit/history)
      const metaTableCheck = await pool.request().query(`SELECT OBJECT_ID('dbo.DocumentRevisionMetadata') AS tid`);
      if (!metaTableCheck.recordset[0].tid) {
        await pool.request().query(`
          CREATE TABLE dbo.DocumentRevisionMetadata (
            Id INT IDENTITY(1,1) PRIMARY KEY,
            DocumentId INT NOT NULL,
            RevisionType NVARCHAR(50) NULL,
            RevisionCause NVARCHAR(100) NULL,
            RevisionDocType NVARCHAR(100) NULL,
            RevisionDocNumber NVARCHAR(100) NULL,
            RevisionHours FLOAT NULL,
            RevisionDescription NVARCHAR(MAX) NULL,
            ItemsUnderConstruction NVARCHAR(50) NULL,
            ItemsManufactured NVARCHAR(50) NULL,
            ItemsDelivered NVARCHAR(50) NULL,
            ProjectPhase NVARCHAR(100) NULL,
            PriceChange NVARCHAR(50) NULL,
            ScheduleChange NVARCHAR(50) NULL,
            RevisionPriority NVARCHAR(50) NULL,
            CreatedBy NVARCHAR(100) NULL,
            ModifiedBy NVARCHAR(100) NULL,
            CreatedDate DATETIME2(7) NOT NULL DEFAULT GETDATE(),
            ModifiedDate DATETIME2(7) NOT NULL DEFAULT GETDATE(),
            CONSTRAINT FK_DocumentRevisionMetadata_Documents FOREIGN KEY (DocumentId) REFERENCES dbo.Documents(Id) ON DELETE CASCADE
          )
        `);
        console.log('DocumentRevisionMetadata: created table');
      }

      // Migrate existing revision data from Documents into DocumentRevisionMetadata, then drop columns
      const hasRevCol = await pool.request().query(`
        SELECT COUNT(*) AS cnt FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'RevisionType'
      `);
      if (hasRevCol.recordset[0].cnt > 0) {
        await pool.request().query(`
          INSERT INTO dbo.DocumentRevisionMetadata (DocumentId, RevisionType, RevisionCause, RevisionDocType, RevisionDocNumber,
            RevisionHours, RevisionDescription, ItemsUnderConstruction, ItemsManufactured, ItemsDelivered,
            ProjectPhase, PriceChange, ScheduleChange, RevisionPriority, CreatedBy, ModifiedBy)
          SELECT Id, RevisionType, RevisionCause, RevisionDocType, RevisionDocNumber,
            RevisionHours, RevisionDescription, ItemsUnderConstruction, ItemsManufactured, ItemsDelivered,
            ProjectPhase, PriceChange, ScheduleChange, RevisionPriority, ModifiedBy, ModifiedBy
          FROM dbo.Documents
          WHERE RevisionType IS NOT NULL OR RevisionCause IS NOT NULL OR ItemsUnderConstruction IS NOT NULL
            OR ItemsManufactured IS NOT NULL OR ItemsDelivered IS NOT NULL
        `);
        const dropCols = ['RevisionType', 'RevisionCause', 'RevisionDocType', 'RevisionDocNumber', 'RevisionHours',
          'RevisionDescription', 'ItemsUnderConstruction', 'ItemsManufactured', 'ItemsDelivered',
          'ProjectPhase', 'PriceChange', 'ScheduleChange', 'RevisionPriority'];
        for (const colName of dropCols) {
          const exists = await pool.request().query(`
            SELECT COUNT(*) AS cnt FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = '${colName}'
          `);
          if (exists.recordset[0].cnt > 0) {
            const constraints = await pool.request().query(`
              SELECT dc.name AS constraint_name FROM sys.default_constraints dc
              JOIN sys.columns c ON dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id
              WHERE c.object_id = OBJECT_ID('dbo.Documents') AND c.name = '${colName}'
            `);
            for (const row of constraints.recordset) {
              await pool.request().query(`ALTER TABLE dbo.Documents DROP CONSTRAINT [${row.constraint_name}]`);
            }
            await pool.request().query(`ALTER TABLE dbo.Documents DROP COLUMN [${colName}]`);
          }
        }
        console.log('Documents: migrated revision metadata to DocumentRevisionMetadata, dropped columns');
      }

      // Migration: update unique index/constraint to use GroupId instead of [Group]
      try {
        const idxCheck = await pool.request().query(`
          SELECT i.name, i.is_unique_constraint FROM sys.indexes i
          WHERE i.object_id = OBJECT_ID('dbo.Documents') AND i.name = 'UQ_Documents_ProjectGroupDocTypeRev'
        `);
        if (idxCheck.recordset.length > 0) {
          // Check if the old index/constraint uses the [Group] column
          const idxColCheck = await pool.request().query(`
            SELECT c.name FROM sys.index_columns ic
            JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
            WHERE ic.object_id = OBJECT_ID('dbo.Documents')
              AND ic.index_id = (SELECT index_id FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'UQ_Documents_ProjectGroupDocTypeRev')
              AND c.name = 'Group'
          `);
          if (idxColCheck.recordset.length > 0) {
            const isConstraint = idxCheck.recordset[0].is_unique_constraint;
            if (isConstraint) {
              await pool.request().query(`ALTER TABLE dbo.Documents DROP CONSTRAINT UQ_Documents_ProjectGroupDocTypeRev`);
            } else {
              await pool.request().query(`DROP INDEX UQ_Documents_ProjectGroupDocTypeRev ON dbo.Documents`);
            }
            await pool.request().query(`
              CREATE UNIQUE NONCLUSTERED INDEX UQ_Documents_ProjectGroupDocTypeRev
              ON dbo.Documents (ProjectId, GroupId, DocNumber, DocTypeId, RevInternal)
            `);
          }
        }
      } catch (idxErr) {
        console.error('Documents: index migration error:', idxErr.message);
      }

      // Migration: unique index should exclude TASK docs (multiple non-linkable TASK docs are allowed)
      try {
        const idxExists = await pool.request().query(`
          SELECT 1 AS x FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'UQ_Documents_ProjectGroupDocTypeRev'
        `);
        if (idxExists.recordset.length > 0) {
          const hasFilter = (await pool.request().query(`
            SELECT has_filter FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'UQ_Documents_ProjectGroupDocTypeRev'
          `)).recordset[0]?.has_filter;
          if (!hasFilter) {
            const isConstraint = (await pool.request().query(`
              SELECT is_unique_constraint FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'UQ_Documents_ProjectGroupDocTypeRev'
            `)).recordset[0]?.is_unique_constraint;
            if (isConstraint) {
              await pool.request().query(`ALTER TABLE dbo.Documents DROP CONSTRAINT UQ_Documents_ProjectGroupDocTypeRev`);
            } else {
              await pool.request().query(`DROP INDEX UQ_Documents_ProjectGroupDocTypeRev ON dbo.Documents`);
            }
            await pool.request().query(`
              CREATE UNIQUE NONCLUSTERED INDEX UQ_Documents_ProjectGroupDocTypeRev
              ON dbo.Documents (ProjectId, GroupId, DocNumber, DocTypeId, RevInternal)
              WHERE DocTypeId <> 'TASK'
            `);
            console.log('Documents: updated UQ_Documents_ProjectGroupDocTypeRev to exclude TASK docs (filtered index)');
          }
        }
      } catch (idxErr2) {
        console.error('Documents: filtered index migration error:', idxErr2.message);
      }
    }

    // Migration: add ReleaseDocVersionId column for blob versioning
    const versionIdCheck = await pool.request().query(`
      SELECT 1 AS found FROM sys.columns
      WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'ReleaseDocVersionId'
    `);
    if (versionIdCheck.recordset.length === 0) {
      await pool.request().query(`ALTER TABLE dbo.Documents ADD ReleaseDocVersionId NVARCHAR(100) NULL`);
      console.log('Documents: added ReleaseDocVersionId column');
    }

    // Migration: add PendingApprovalDocLink and PendingApprovalVersionId for document approval workflow
    for (const col of [
      { name: 'PendingApprovalDocLink', def: 'NVARCHAR(500) NULL' },
      { name: 'PendingApprovalVersionId', def: 'NVARCHAR(100) NULL' }
    ]) {
      const colCheck = await pool.request().query(`
        SELECT 1 AS found FROM sys.columns
        WHERE object_id = OBJECT_ID('dbo.Documents') AND name = '${col.name}'
      `);
      if (colCheck.recordset.length === 0) {
        await pool.request().query(`ALTER TABLE dbo.Documents ADD ${col.name} ${col.def}`);
        console.log('Documents: added', col.name, 'column');
      }
    }

    // Resource column (person assigned) - for capacity planning. Created as ResourceMemberId or migrated from AssigneeMemberId
    const resourceColCheck = await pool.request().query(`
      SELECT 1 AS found FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'ResourceMemberId'
    `);
    const assigneeColCheck = await pool.request().query(`
      SELECT 1 AS found FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'AssigneeMemberId'
    `);
    if (resourceColCheck.recordset.length === 0) {
      if (assigneeColCheck.recordset.length > 0) {
        const fkExists = await pool.request().query(`SELECT 1 AS found FROM sys.foreign_keys WHERE name = 'FK_Documents_AssigneeMember'`);
        if (fkExists.recordset.length > 0) {
          await pool.request().query(`ALTER TABLE dbo.Documents DROP CONSTRAINT FK_Documents_AssigneeMember`);
        }
        const idxExists = await pool.request().query(`SELECT 1 AS found FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'IX_Documents_AssigneeMemberId'`);
        if (idxExists.recordset.length > 0) {
          await pool.request().query(`DROP INDEX IX_Documents_AssigneeMemberId ON dbo.Documents`);
        }
        await pool.request().query(`EXEC sp_rename 'dbo.Documents.AssigneeMemberId', 'ResourceMemberId', 'COLUMN'`);
        const newFk = await pool.request().query(`SELECT 1 AS found FROM sys.foreign_keys WHERE name = 'FK_Documents_ResourceMember'`);
        if (newFk.recordset.length === 0) {
          await pool.request().query(`
            ALTER TABLE dbo.Documents WITH CHECK ADD CONSTRAINT FK_Documents_ResourceMember
            FOREIGN KEY (ResourceMemberId) REFERENCES dbo.Members (Id) ON DELETE SET NULL
          `);
        }
        const newIdx = await pool.request().query(`SELECT 1 AS found FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'IX_Documents_ResourceMemberId'`);
        if (newIdx.recordset.length === 0) {
          await pool.request().query(`CREATE NONCLUSTERED INDEX IX_Documents_ResourceMemberId ON dbo.Documents (ResourceMemberId)`);
        }
        console.log('Documents: migrated AssigneeMemberId to ResourceMemberId');
      } else {
        await pool.request().query(`ALTER TABLE dbo.Documents ADD ResourceMemberId INT NULL`);
        const fkCheck = await pool.request().query(`SELECT 1 AS found FROM sys.foreign_keys WHERE name = 'FK_Documents_ResourceMember'`);
        if (fkCheck.recordset.length === 0) {
          await pool.request().query(`
            ALTER TABLE dbo.Documents WITH CHECK ADD CONSTRAINT FK_Documents_ResourceMember
            FOREIGN KEY (ResourceMemberId) REFERENCES dbo.Members (Id) ON DELETE SET NULL
          `);
        }
        const idxCheck = await pool.request().query(`SELECT 1 AS found FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'IX_Documents_ResourceMemberId'`);
        if (idxCheck.recordset.length === 0) {
          await pool.request().query(`CREATE NONCLUSTERED INDEX IX_Documents_ResourceMemberId ON dbo.Documents (ResourceMemberId)`);
        }
        console.log('Documents: added ResourceMemberId column');
      }
    }

    // Ensure "Pending Approval" document status exists (for document approval workflow)
    const pendingApprovalCheck = await pool.request()
      .input('StatusName', sql.NVarChar(150), 'Pending Approval')
      .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
    if (pendingApprovalCheck.recordset.length === 0) {
      const hasIcon = await pool.request().query(`
        SELECT 1 AS found FROM sys.columns WHERE object_id = OBJECT_ID('dbo.DocumentStatus') AND name = 'Icon'
      `);
      if (hasIcon.recordset.length > 0 && hasIcon.recordset[0].found) {
        await pool.request().query(`
          INSERT INTO dbo.DocumentStatus (StatusName, Description, Color, State, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate, Icon)
          VALUES (N'Pending Approval', N'Document submitted for approval', N'#FFA500', N'Active', 'system', 'system', GETDATE(), GETDATE(), N'clock')
        `);
      } else {
        await pool.request().query(`
          INSERT INTO dbo.DocumentStatus (StatusName, Description, Color, State, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate)
          VALUES (N'Pending Approval', N'Document submitted for approval', N'#FFA500', N'Active', 'system', 'system', GETDATE(), GETDATE())
        `);
      }
      console.log('Documents: added Pending Approval document status');
    }

    // Ensure DocumentRevisionMetadata exists (for both new and existing DBs)
    const metaTableCheck2 = await pool.request().query(`SELECT OBJECT_ID('dbo.DocumentRevisionMetadata') AS tid`);
    if (!metaTableCheck2.recordset[0].tid) {
      await pool.request().query(`
        CREATE TABLE dbo.DocumentRevisionMetadata (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          DocumentId INT NOT NULL,
          RevisionType NVARCHAR(50) NULL,
          RevisionCause NVARCHAR(100) NULL,
          RevisionDocType NVARCHAR(100) NULL,
          RevisionDocNumber NVARCHAR(100) NULL,
          RevisionHours FLOAT NULL,
          RevisionDescription NVARCHAR(MAX) NULL,
          ItemsUnderConstruction NVARCHAR(50) NULL,
          ItemsManufactured NVARCHAR(50) NULL,
          ItemsDelivered NVARCHAR(50) NULL,
          ProjectPhase NVARCHAR(100) NULL,
          PriceChange NVARCHAR(50) NULL,
          ScheduleChange NVARCHAR(50) NULL,
          RevisionPriority NVARCHAR(50) NULL,
          CreatedBy NVARCHAR(100) NULL,
          ModifiedBy NVARCHAR(100) NULL,
          CreatedDate DATETIME2(7) NOT NULL DEFAULT GETDATE(),
          ModifiedDate DATETIME2(7) NOT NULL DEFAULT GETDATE(),
          CONSTRAINT FK_DocumentRevisionMetadata_Documents FOREIGN KEY (DocumentId) REFERENCES dbo.Documents(Id) ON DELETE CASCADE
        )
      `);
      console.log('DocumentRevisionMetadata: created table');
    }

    await ensureEvaPlaceholderCatalog(pool);
    await ensureEvaTaskDocumentType(pool);
  } catch (err) {
    console.error('Failed to ensure Documents table exists:', err);
  }
}

ensureTableExists();

// Task types + WBS for document EVA dropdowns — strictly ProjectId = requested project (no globals / no cross-project merge).
// Task types: all rows for the project whose State is not inactive / obsolete / deleted (NULL/empty State allowed).
// WBS: same idea; also excludes cancelled.
router.get('/eva-lookups', requirePermission('documents', 'view'), async (req, res) => {
  try {
    const projectId = req.query.projectId ? parseInt(req.query.projectId, 10) : null;
    if (!projectId || Number.isNaN(projectId)) {
      return res.status(400).json({ error: 'projectId is required' });
    }
    const pool = await getPool();

    const ttActiveClause = `
      AND (State IS NULL OR LTRIM(RTRIM(State)) = N''
        OR LOWER(LTRIM(RTRIM(State))) NOT IN (N'inactive', N'obsolete', N'deleted'))
    `;
    const wbsActiveClause = `
      AND (Status IS NULL OR LTRIM(RTRIM(Status)) = N''
        OR LOWER(LTRIM(RTRIM(Status))) NOT IN (N'inactive', N'obsolete', N'deleted', N'cancelled'))
    `;

    const ttResult = await pool.request()
      .input('pid', sql.Int, projectId)
      .query(`
        SELECT Id, Name, DocumentLinkable FROM dbo.TaskTypes
        WHERE ProjectId = @pid
        ${ttActiveClause}
        ORDER BY Name
      `);

    const wbsResult = await pool.request()
      .input('pid', sql.Int, projectId)
      .query(`
        SELECT WBSId, WBSNumber, Description FROM dbo.WBSItems
        WHERE ProjectId = @pid
        ${wbsActiveClause}
        ORDER BY WBSNumber
      `);

    res.json({
      taskTypes: ttResult.recordset || [],
      wbsItems: wbsResult.recordset || []
    });
  } catch (err) {
    console.error('GET /api/documents/eva-lookups error:', err);
    res.status(500).json({ error: 'Failed to load EVA lookups' });
  }
});

// GET all documents (optional projectId filter)
router.get('/', requirePermission('documents', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const { projectId } = req.query;

    let query = `
      SELECT d.Id, d.ProjectId, d.DocNumber, d.DocTitle, d.RevInternal,
             d.DocTypeId, dt.TypeDescription AS DocTypeDescription,
             d.DocumentStatusId,
             ds.StatusName AS DocumentStatus,
             ds.Color AS DocumentStatusColor,
             ds.Icon AS DocumentStatusIcon,
             d.OriginalDocumentId,
             d.TaskTypeId, d.WBSId, d.HoursOverridden,
             tt.Name AS TaskTypeName,
             w.WBSNumber,
             d.GroupId,
             g.GroupNumber,
             p.DocumentNumberPrefix,
             d.DateReleased, d.DateRevised, d.ReleasedBy, d.RevisedBy,
             d.ReleaseDocLink, d.ReleaseDocVersionId,
             d.PendingApprovalDocLink, d.PendingApprovalVersionId,
             d.PlannedHours, d.BaselinePlannedHours,
             d.BaselineStartDate, d.BaselineFinishDate,
             d.CurrentStartDate, d.CurrentFinishDate,
             d.ActualStartDate, d.ActualFinishDate,
             d.ResourceMemberId,
             am.DisplayName AS ResourceDisplayName,
             am.Email AS ResourceEmail,
             am.AzureAdOid AS ResourceAzureAdOid,
             drm.RevisionType, drm.RevisionCause, drm.RevisionDocType, drm.RevisionDocNumber,
             drm.RevisionHours, drm.RevisionDescription,
             drm.ItemsUnderConstruction, drm.ItemsManufactured, drm.ItemsDelivered,
             drm.ProjectPhase, drm.PriceChange, drm.ScheduleChange, drm.RevisionPriority,
             d.CreatedBy, d.ModifiedBy, d.CreatedDate, d.ModifiedDate,
             sd.SubmittalItemId,
             si.SubmittalNumber,
             sst.StatusName AS SubmittalStatus,
             sst.Color AS SubmittalStatusColor,
             sst.Icon AS SubmittalStatusIcon,
             srs.StatusName AS SubmittalReturnStatus,
             srs.Color AS SubmittalReturnStatusColor,
             srs.Icon AS SubmittalReturnStatusIcon
      FROM dbo.Documents d
      OUTER APPLY (SELECT TOP 1 * FROM dbo.DocumentRevisionMetadata m WHERE m.DocumentId = d.Id ORDER BY m.Id DESC) drm
      LEFT JOIN dbo.Projects p ON d.ProjectId = p.Id
      LEFT JOIN dbo.DocumentTypes dt ON d.DocTypeId = dt.Type
      LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
      LEFT JOIN dbo.Groups g ON d.GroupId = g.Id
      LEFT JOIN dbo.Members am ON d.ResourceMemberId = am.Id
      LEFT JOIN dbo.TaskTypes tt ON d.TaskTypeId = tt.Id
      LEFT JOIN dbo.WBSItems w ON d.WBSId = w.WBSId
      LEFT JOIN dbo.SubmittalDocuments sd ON sd.DocumentId = d.Id
        AND (sd.IsRemoved IS NULL OR sd.IsRemoved = 0)
        AND sd.SubmittalItemId IN (SELECT si2.Id FROM dbo.SubmittalItems si2 LEFT JOIN dbo.SubmittalStatus ss2 ON si2.SubmittalStatusId = ss2.Id WHERE ss2.StatusName IS NULL OR ss2.StatusName != 'Obsolete')
      LEFT JOIN dbo.SubmittalItems si ON sd.SubmittalItemId = si.Id
      LEFT JOIN dbo.SubmittalStatus sst ON si.SubmittalStatusId = sst.Id
      LEFT JOIN dbo.SubmittalReturnStatus srs ON si.ReturnStatusId = srs.Id
    `;
    const request = pool.request();
    const conditions = [];
    if (projectId) {
      conditions.push('d.ProjectId = @ProjectId');
      request.input('ProjectId', sql.Int, projectId);
    } else {
      addProjectScope(req, request, conditions, 'd.ProjectId');
    }
    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }
    query += ' ORDER BY d.Id';
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/documents error:', err);
    res.status(500).json({ error: 'Failed to fetch documents' });
  }
});

// GET single document with full JOINs (same shape as the list endpoint)
router.get('/:id/full', requirePermission('documents', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT d.Id, d.ProjectId, d.DocNumber, d.DocTitle, d.RevInternal,
               d.DocTypeId, dt.TypeDescription AS DocTypeDescription,
               d.DocumentStatusId,
               ds.StatusName AS DocumentStatus,
               ds.Color AS DocumentStatusColor,
               ds.Icon AS DocumentStatusIcon,
               d.OriginalDocumentId,
               d.TaskTypeId, d.WBSId, d.HoursOverridden,
               tt.Name AS TaskTypeName,
               w.WBSNumber,
               d.GroupId,
               g.GroupNumber,
               p.DocumentNumberPrefix,
               d.DateReleased, d.DateRevised, d.ReleasedBy, d.RevisedBy,
               d.ReleaseDocLink, d.ReleaseDocVersionId,
               d.PendingApprovalDocLink, d.PendingApprovalVersionId,
               d.PlannedHours, d.BaselinePlannedHours,
               d.BaselineStartDate, d.BaselineFinishDate,
               d.CurrentStartDate, d.CurrentFinishDate,
               d.ActualStartDate, d.ActualFinishDate,
               d.ResourceMemberId,
               am.DisplayName AS ResourceDisplayName,
               am.Email AS ResourceEmail,
               am.AzureAdOid AS ResourceAzureAdOid,
               drm.RevisionType, drm.RevisionCause, drm.RevisionDocType, drm.RevisionDocNumber,
               drm.RevisionHours, drm.RevisionDescription,
               drm.ItemsUnderConstruction, drm.ItemsManufactured, drm.ItemsDelivered,
               drm.ProjectPhase, drm.PriceChange, drm.ScheduleChange, drm.RevisionPriority,
               d.CreatedBy, d.ModifiedBy, d.CreatedDate, d.ModifiedDate,
               sd.SubmittalItemId,
               si.SubmittalNumber,
               sst.StatusName AS SubmittalStatus,
               sst.Color AS SubmittalStatusColor,
               sst.Icon AS SubmittalStatusIcon,
               srs.StatusName AS SubmittalReturnStatus,
               srs.Color AS SubmittalReturnStatusColor,
               srs.Icon AS SubmittalReturnStatusIcon
        FROM dbo.Documents d
        OUTER APPLY (SELECT TOP 1 * FROM dbo.DocumentRevisionMetadata m WHERE m.DocumentId = d.Id ORDER BY m.Id DESC) drm
        LEFT JOIN dbo.Projects p ON d.ProjectId = p.Id
        LEFT JOIN dbo.DocumentTypes dt ON d.DocTypeId = dt.Type
        LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
        LEFT JOIN dbo.Groups g ON d.GroupId = g.Id
        LEFT JOIN dbo.Members am ON d.ResourceMemberId = am.Id
        LEFT JOIN dbo.TaskTypes tt ON d.TaskTypeId = tt.Id
        LEFT JOIN dbo.WBSItems w ON d.WBSId = w.WBSId
        LEFT JOIN dbo.SubmittalDocuments sd ON sd.DocumentId = d.Id
          AND (sd.IsRemoved IS NULL OR sd.IsRemoved = 0)
          AND sd.SubmittalItemId IN (SELECT si2.Id FROM dbo.SubmittalItems si2 LEFT JOIN dbo.SubmittalStatus ss2 ON si2.SubmittalStatusId = ss2.Id WHERE ss2.StatusName IS NULL OR ss2.StatusName != 'Obsolete')
        LEFT JOIN dbo.SubmittalItems si ON sd.SubmittalItemId = si.Id
        LEFT JOIN dbo.SubmittalStatus sst ON si.SubmittalStatusId = sst.Id
        LEFT JOIN dbo.SubmittalReturnStatus srs ON si.ReturnStatusId = srs.Id
        WHERE d.Id = @id
      `);
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/documents/:id/full error:', err);
    res.status(500).json({ error: 'Failed to fetch document' });
  }
});

// GET single document
router.get('/:id', requirePermission('documents', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT d.*, ds.StatusName AS DocumentStatus, ds.Color AS DocumentStatusColor, ds.Icon AS DocumentStatusIcon,
               am.DisplayName AS ResourceDisplayName,
               am.Email AS ResourceEmail,
               am.AzureAdOid AS ResourceAzureAdOid,
               drm.RevisionType, drm.RevisionCause, drm.RevisionDocType, drm.RevisionDocNumber,
               drm.RevisionHours, drm.RevisionDescription,
               drm.ItemsUnderConstruction, drm.ItemsManufactured, drm.ItemsDelivered,
               drm.ProjectPhase, drm.PriceChange, drm.ScheduleChange, drm.RevisionPriority
        FROM dbo.Documents d
        LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
        LEFT JOIN dbo.Members am ON d.ResourceMemberId = am.Id
        OUTER APPLY (SELECT TOP 1 * FROM dbo.DocumentRevisionMetadata m WHERE m.DocumentId = d.Id ORDER BY m.Id DESC) drm
        WHERE d.Id = @id
      `);
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/documents/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch document' });
  }
});

// GET revision history for a document
router.get('/:id/revisions', requirePermission('documents', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    // First get the document to find its OriginalDocumentId
    const doc = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id, OriginalDocumentId FROM dbo.Documents WHERE Id = @id');
    if (doc.recordset.length === 0) return res.status(404).json({ error: 'Document not found' });

    const originalId = doc.recordset[0].OriginalDocumentId || doc.recordset[0].Id;
    const result = await pool.request()
      .input('originalId', sql.Int, originalId)
      .query(`
        SELECT d.Id, d.DocNumber, d.RevInternal, ds.StatusName AS DocumentStatus, ds.Color AS DocumentStatusColor, ds.Icon AS DocumentStatusIcon,
               d.OriginalDocumentId, d.ReleaseDocLink, d.ReleaseDocVersionId, d.DateReleased, d.DateRevised, d.CreatedDate
        FROM dbo.Documents d
        LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
        WHERE d.Id = @originalId OR d.OriginalDocumentId = @originalId
        ORDER BY d.Id
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/documents/:id/revisions error:', err);
    res.status(500).json({ error: 'Failed to fetch revisions' });
  }
});

// POST - create document
router.post('/', requirePermission('documents', 'create'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    await ensureEvaPlaceholderCatalog(pool);
    await ensureEvaTaskDocumentType(pool);
    const d = req.body;

    // Validate document type
    if (d.DocTypeId) {
      const typeCheck = await pool.request()
        .input('TypeName', sql.NVarChar(150), d.DocTypeId)
        .query('SELECT COUNT(*) as cnt FROM dbo.DocumentTypes WHERE Type = @TypeName');
      if (typeCheck.recordset[0].cnt === 0) {
        return res.status(400).json({ error: `Document type "${d.DocTypeId}" does not exist.` });
      }
    }

    const taskTypeIdPre = d.TaskTypeId != null ? d.TaskTypeId : null;
    try {
      await applyEvaTaskNormalizationToBody(pool, d.ProjectId, taskTypeIdPre, d);
    } catch (normErr) {
      const sc = normErr.statusCode || 500;
      return res.status(sc).json({ error: normErr.message });
    }

    // TASK documents allow duplicates (multiple non-linkable docs with same task type are fine)
    if (d.DocTypeId !== 'TASK') {
      const dupReq = pool.request()
        .input('ProjectId', sql.Int, d.ProjectId)
        .input('GroupId', sql.Int, d.GroupId || null)
        .input('DocNumber', sql.NVarChar(100), d.DocNumber)
        .input('DocTypeId', sql.NVarChar(150), d.DocTypeId)
        .input('RevInternal', sql.NVarChar(50), d.RevInternal || 'A');
      const dupSql = `SELECT COUNT(*) as cnt FROM dbo.Documents 
                WHERE ProjectId = @ProjectId AND (GroupId = @GroupId OR (@GroupId IS NULL AND GroupId IS NULL)) AND DocNumber = @DocNumber 
                AND DocTypeId = @DocTypeId AND RevInternal = @RevInternal`;
      const duplicateCheck = await dupReq.query(dupSql);
      if (duplicateCheck.recordset[0].cnt > 0) {
        return res.status(400).json({ 
          error: `A document with the same Group, Document Number (${d.DocNumber}), Type (${d.DocTypeId}), and Revision (${d.RevInternal || 'A'}) already exists in this project.`
        });
      }
    }

    // Resolve DocumentStatusId
    let documentStatusId = d.DocumentStatusId || null;
    if (!documentStatusId) {
      documentStatusId = await getStatusId(pool, 'In Progress');
    }

    const taskTypeId = d.TaskTypeId != null ? d.TaskTypeId : null;
    const wbsId = d.WBSId != null ? d.WBSId : null;
    const evaErr = await validateDocumentEva(pool, d.ProjectId, taskTypeId, wbsId);
    if (evaErr) return res.status(400).json({ error: evaErr.error });

    const result = await pool.request()
      .input('ProjectId', sql.Int, d.ProjectId)
      .input('DocNumber', sql.NVarChar(100), d.DocNumber)
      .input('DocTitle', sql.NVarChar(500), d.DocTitle)
      .input('RevInternal', sql.NVarChar(50), d.RevInternal || 'A')
      .input('DocTypeId', sql.NVarChar(150), d.DocTypeId)
      .input('DocumentStatusId', sql.Int, documentStatusId)
      .input('TaskTypeId', sql.Int, taskTypeId)
      .input('WBSId', sql.Int, wbsId)
      .input('GroupId', sql.Int, d.GroupId || null)
      .input('PlannedHours', sql.Float, d.PlannedHours || 0)
      .input('BaselinePlannedHours', sql.Float, d.BaselinePlannedHours != null ? d.BaselinePlannedHours : 0)
      .input('BaselineStartDate', sql.Date, d.BaselineStartDate ? new Date(d.BaselineStartDate) : null)
      .input('BaselineFinishDate', sql.Date, d.BaselineFinishDate ? new Date(d.BaselineFinishDate) : null)
      .input('CurrentStartDate', sql.Date, d.CurrentStartDate ? new Date(d.CurrentStartDate) : null)
      .input('CurrentFinishDate', sql.Date, d.CurrentFinishDate ? new Date(d.CurrentFinishDate) : null)
      .input('ActualStartDate', sql.Date, d.ActualStartDate ? new Date(d.ActualStartDate) : null)
      .input('ActualFinishDate', sql.Date, d.ActualFinishDate ? new Date(d.ActualFinishDate) : null)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.Documents (ProjectId, DocNumber, DocTitle, RevInternal, DocTypeId,
          DocumentStatusId, TaskTypeId, WBSId, GroupId, PlannedHours, BaselinePlannedHours,
          BaselineStartDate, BaselineFinishDate, CurrentStartDate, CurrentFinishDate, ActualStartDate, ActualFinishDate,
          CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@ProjectId, @DocNumber, @DocTitle, @RevInternal, @DocTypeId,
          @DocumentStatusId, @TaskTypeId, @WBSId, @GroupId, @PlannedHours, @BaselinePlannedHours,
          @BaselineStartDate, @BaselineFinishDate, @CurrentStartDate, @CurrentFinishDate, @ActualStartDate, @ActualFinishDate,
          @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/documents error:', err);
    if (isSqlDuplicateKeyError(err)) {
      return res.status(400).json({
        error: 'A document with the same project, group, document number, type, and revision already exists. EVA Task rows use group 00000 and document number 000 — use a different document type or revision (e.g. Rev B).'
      });
    }
    res.status(500).json({ error: 'Failed to create document' });
  }
});

// PUT - update document (blocked if Released)
router.put('/:id', requirePermission('documents', 'edit'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    await ensureEvaPlaceholderCatalog(pool);
    await ensureEvaTaskDocumentType(pool);
    const d = req.body;

    // Check if document is Released - block editing
    const currentDoc = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT d.DocumentStatusId, ds.StatusName FROM dbo.Documents d
        LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id WHERE d.Id = @id
      `);
    if (currentDoc.recordset.length === 0) return res.status(404).json({ error: 'Document not found' });
    const currentStatus = currentDoc.recordset[0].StatusName;
    if (currentStatus === 'Released') {
      return res.status(400).json({ error: 'Cannot edit a Released document. Create a revision instead.' });
    }
    if (currentStatus === 'Obsolete') {
      return res.status(400).json({ error: 'Cannot edit an Obsolete document.' });
    }

    // Validate document type
    if (d.DocTypeId) {
      const typeCheck = await pool.request()
        .input('TypeName', sql.NVarChar(150), d.DocTypeId)
        .query('SELECT COUNT(*) as cnt FROM dbo.DocumentTypes WHERE Type = @TypeName');
      if (typeCheck.recordset[0].cnt === 0) {
        return res.status(400).json({ error: `Document type "${d.DocTypeId}" does not exist.` });
      }
    }

    const oldDoc = await pool.request()
      .input('id2', sql.Int, req.params.id)
      .query('SELECT ProjectId, PlannedHours, TaskTypeId, WBSId, HoursOverridden FROM dbo.Documents WHERE Id = @id2');
    if (oldDoc.recordset.length === 0) return res.status(404).json({ error: 'Document not found' });
    const oldPlannedHours = oldDoc.recordset[0].PlannedHours;
    const oldTaskTypeId = oldDoc.recordset[0].TaskTypeId;
    const oldWbsId = oldDoc.recordset[0].WBSId;
    const projectId = oldDoc.recordset[0].ProjectId;
    const newTaskTypeId = d.TaskTypeId !== undefined ? (d.TaskTypeId || null) : oldTaskTypeId;
    const newWbsId = d.WBSId !== undefined ? (d.WBSId || null) : oldWbsId;

    // Fix 9c: Block task type change when document is not In Progress
    if (currentStatus !== 'In Progress' && d.TaskTypeId !== undefined) {
      const incomingTt = d.TaskTypeId || null;
      if (String(incomingTt) !== String(oldTaskTypeId)) {
        return res.status(400).json({ error: 'Task type cannot be changed when document is not In Progress.' });
      }
    }

    // Fix 10b: Block switching to non-linkable task type if submittals are assigned
    if (newTaskTypeId && String(newTaskTypeId) !== String(oldTaskTypeId)) {
      const ttMeta = await getTaskTypeRowForProject(pool, projectId, newTaskTypeId);
      if (ttMeta && !isTaskTypeDocumentLinkable(ttMeta)) {
        const subCheck = await pool.request()
          .input('docId', sql.Int, req.params.id)
          .query(`SELECT COUNT(*) as cnt FROM dbo.SubmittalDocuments WHERE DocumentId = @docId AND ISNULL(IsRemoved, 0) = 0`);
        if (subCheck.recordset[0].cnt > 0) {
          return res.status(400).json({ error: 'Cannot change to a non-linkable task type while submittals are assigned to this document.' });
        }
      }
    }

    try {
      await applyEvaTaskNormalizationToBody(pool, projectId, newTaskTypeId, d);
    } catch (normErr) {
      const sc = normErr.statusCode || 500;
      return res.status(sc).json({ error: normErr.message });
    }

    // TASK documents allow duplicates (multiple non-linkable docs with same task type are fine)
    if (d.DocTypeId !== 'TASK') {
      const dupReq2 = pool.request()
        .input('Id', sql.Int, req.params.id)
        .input('ProjectId', sql.Int, d.ProjectId)
        .input('GroupId', sql.Int, d.GroupId || null)
        .input('DocNumber', sql.NVarChar(100), d.DocNumber)
        .input('DocTypeId', sql.NVarChar(150), d.DocTypeId)
        .input('RevInternal', sql.NVarChar(50), d.RevInternal);
      const dupSql2 = `SELECT COUNT(*) as cnt FROM dbo.Documents 
                WHERE ProjectId = @ProjectId AND (GroupId = @GroupId OR (@GroupId IS NULL AND GroupId IS NULL)) AND DocNumber = @DocNumber 
                AND DocTypeId = @DocTypeId AND RevInternal = @RevInternal AND Id != @Id`;
      const duplicateCheck = await dupReq2.query(dupSql2);
      if (duplicateCheck.recordset[0].cnt > 0) {
        return res.status(400).json({ 
          error: `A document with the same Group, Document Number (${d.DocNumber}), Type (${d.DocTypeId}), and Revision (${d.RevInternal}) already exists in this project.`
        });
      }
    }

    let documentStatusId = d.DocumentStatusId || currentDoc.recordset[0].DocumentStatusId;

    const evaRemoved = (oldTaskTypeId || oldWbsId) && !newTaskTypeId && !newWbsId;

    if (newTaskTypeId !== oldTaskTypeId || newWbsId !== oldWbsId) {
      const evaErr = await validateDocumentEva(pool, projectId, newTaskTypeId, newWbsId);
      if (evaErr) return res.status(400).json({ error: evaErr.error });
    }

    let plannedHours = d.PlannedHours || 0;
    let hoursOverridden;
    if (evaRemoved) {
      plannedHours = 0;
      hoursOverridden = 0;
    } else {
      const hoursManuallyChanged = d.PlannedHours !== undefined && oldPlannedHours !== null && parseFloat(d.PlannedHours) !== parseFloat(oldPlannedHours);
      hoursOverridden = hoursManuallyChanged ? 1 : (oldDoc.recordset.length > 0 ? oldDoc.recordset[0].HoursOverridden : 0);
    }

    const req_ = pool.request()
      .input('Id', sql.Int, req.params.id)
      .input('DocNumber', sql.NVarChar(100), d.DocNumber)
      .input('DocTitle', sql.NVarChar(500), d.DocTitle)
      .input('RevInternal', sql.NVarChar(50), d.RevInternal)
      .input('DocTypeId', sql.NVarChar(150), d.DocTypeId)
      .input('DocumentStatusId', sql.Int, documentStatusId)
      .input('TaskTypeId', sql.Int, newTaskTypeId)
      .input('WBSId', sql.Int, newWbsId)
      .input('GroupId', sql.Int, d.GroupId || null)
      .input('PlannedHours', sql.Float, plannedHours)
      .input('HoursOverridden', sql.Bit, hoursOverridden)
      .input('ModifiedBy', sql.NVarChar(100), username);
    // Budget/dates - allow explicit updates from frontend
    if (d.BaselinePlannedHours !== undefined) req_.input('BaselinePlannedHours', sql.Float, d.BaselinePlannedHours);
    if (d.BaselineStartDate !== undefined) req_.input('BaselineStartDate', sql.Date, d.BaselineStartDate ? new Date(d.BaselineStartDate) : null);
    if (d.BaselineFinishDate !== undefined) req_.input('BaselineFinishDate', sql.Date, d.BaselineFinishDate ? new Date(d.BaselineFinishDate) : null);
    if (d.CurrentStartDate !== undefined) req_.input('CurrentStartDate', sql.Date, d.CurrentStartDate ? new Date(d.CurrentStartDate) : null);
    if (d.CurrentFinishDate !== undefined) req_.input('CurrentFinishDate', sql.Date, d.CurrentFinishDate ? new Date(d.CurrentFinishDate) : null);
    if (d.ActualStartDate !== undefined) req_.input('ActualStartDate', sql.Date, d.ActualStartDate ? new Date(d.ActualStartDate) : null);
    if (d.ActualFinishDate !== undefined) req_.input('ActualFinishDate', sql.Date, d.ActualFinishDate ? new Date(d.ActualFinishDate) : null);
    const setBudget = [];
    if (d.BaselinePlannedHours !== undefined) setBudget.push('BaselinePlannedHours = @BaselinePlannedHours');
    if (d.BaselineStartDate !== undefined) setBudget.push('BaselineStartDate = @BaselineStartDate');
    if (d.BaselineFinishDate !== undefined) setBudget.push('BaselineFinishDate = @BaselineFinishDate');
    if (d.CurrentStartDate !== undefined) setBudget.push('CurrentStartDate = @CurrentStartDate');
    if (d.CurrentFinishDate !== undefined) setBudget.push('CurrentFinishDate = @CurrentFinishDate');
    if (d.ActualStartDate !== undefined) setBudget.push('ActualStartDate = @ActualStartDate');
    if (d.ActualFinishDate !== undefined) setBudget.push('ActualFinishDate = @ActualFinishDate');
    const budgetClause = setBudget.length > 0 ? ', ' + setBudget.join(', ') : '';
    const result = await req_.query(`
        UPDATE dbo.Documents SET
          DocNumber = @DocNumber, DocTitle = @DocTitle, RevInternal = @RevInternal,
          DocTypeId = @DocTypeId,
          DocumentStatusId = @DocumentStatusId, TaskTypeId = @TaskTypeId, WBSId = @WBSId, GroupId = @GroupId,
          PlannedHours = @PlannedHours, HoursOverridden = @HoursOverridden${budgetClause},
          ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @Id
      `);
    if (result.recordset.length === 0) return res.status(404).json({ error: 'Document not found' });

    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/documents/:id error:', err);
    if (isSqlDuplicateKeyError(err)) {
      return res.status(400).json({
        error: 'A document with the same project, group, document number, type, and revision already exists. EVA Task rows use group 00000 and document number 000 — use a different document type or revision (e.g. Rev B).'
      });
    }
    res.status(500).json({ error: 'Failed to update document' });
  }
});

// PATCH - partial update
router.patch('/:id', requirePermission('documents', 'edit'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    await ensureEvaPlaceholderCatalog(pool);
    await ensureEvaTaskDocumentType(pool);
    const fields = req.body;

    let setClauses = ['ModifiedBy = @ModifiedBy', 'ModifiedDate = GETDATE()'];
    let patchEvaTaskNorm = false;
    const request = pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ModifiedBy', sql.NVarChar(100), username);

    // Fetch current document for guard checks
    const guardDoc = await pool.request().input('gid', sql.Int, req.params.id)
      .query(`SELECT d.DocTypeId, d.TaskTypeId, d.ProjectId, ds.StatusName
              FROM dbo.Documents d LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id WHERE d.Id = @gid`);
    if (guardDoc.recordset.length === 0) return res.status(404).json({ error: 'Document not found' });
    const guardRow = guardDoc.recordset[0];

    // Fix 8b: Block status changes for TASK (non-linkable) documents
    if ((fields.DocumentStatusId !== undefined || fields.DocumentStatus !== undefined) && guardRow.DocTypeId === 'TASK') {
      return res.status(400).json({ error: 'Non-linkable task type documents cannot be released or have their status changed.' });
    }

    // Fix 9b: Block task type change when document is not In Progress
    if ((fields.TaskTypeId !== undefined || fields.taskTypeId !== undefined) && guardRow.StatusName !== 'In Progress') {
      const incomingTt = fields.TaskTypeId !== undefined ? fields.TaskTypeId : fields.taskTypeId;
      if (String(incomingTt || null) !== String(guardRow.TaskTypeId || null)) {
        return res.status(400).json({ error: 'Task type cannot be changed when document is not In Progress.' });
      }
    }

    // Fix 10c: Block switching to non-linkable task type if submittals are assigned
    if (fields.TaskTypeId !== undefined || fields.taskTypeId !== undefined) {
      const incomingTt = fields.TaskTypeId !== undefined ? fields.TaskTypeId : fields.taskTypeId;
      if (incomingTt && String(incomingTt) !== String(guardRow.TaskTypeId || '')) {
        const ttMeta = await getTaskTypeRowForProject(pool, guardRow.ProjectId, parseInt(incomingTt, 10));
        if (ttMeta && !isTaskTypeDocumentLinkable(ttMeta)) {
          const subCheck = await pool.request()
            .input('docIdSub', sql.Int, req.params.id)
            .query(`SELECT COUNT(*) as cnt FROM dbo.SubmittalDocuments WHERE DocumentId = @docIdSub AND ISNULL(IsRemoved, 0) = 0`);
          if (subCheck.recordset[0].cnt > 0) {
            return res.status(400).json({ error: 'Cannot change to a non-linkable task type while submittals are assigned to this document.' });
          }
        }
      }
    }

    if (fields.DocumentStatusId !== undefined) {
      setClauses.push('DocumentStatusId = @DocumentStatusId');
      request.input('DocumentStatusId', sql.Int, fields.DocumentStatusId);
    }
    if (fields.DocumentStatus !== undefined && fields.DocumentStatusId === undefined) {
      const statusId = await getStatusId(pool, fields.DocumentStatus);
      if (statusId) {
        setClauses.push('DocumentStatusId = @DocumentStatusId');
        request.input('DocumentStatusId', sql.Int, statusId);
      }
    }

    const resourceMemberIdRaw = fields.resourceMemberId !== undefined ? fields.resourceMemberId : fields.assigneeMemberId;
    if (resourceMemberIdRaw !== undefined) {
      const resourceMemberId = resourceMemberIdRaw === null || resourceMemberIdRaw === '' ? null : parseInt(resourceMemberIdRaw, 10);
      if (resourceMemberId !== null && !Number.isNaN(resourceMemberId)) {
        const doc = await pool.request().input('id', sql.Int, req.params.id).query('SELECT ProjectId FROM dbo.Documents WHERE Id = @id');
        if (doc.recordset.length === 0) return res.status(404).json({ error: 'Document not found' });
        const projectId = doc.recordset[0].ProjectId;
        const pmCheck = await pool.request()
          .input('projectId', sql.Int, projectId)
          .input('memberId', sql.Int, resourceMemberId)
          .query('SELECT 1 FROM dbo.ProjectMembers WHERE ProjectId = @projectId AND MemberId = @memberId');
        if (pmCheck.recordset.length === 0) {
          return res.status(400).json({ error: 'Resource must be a project member' });
        }
      }
      setClauses.push('ResourceMemberId = @ResourceMemberId');
      request.input('ResourceMemberId', sql.Int, resourceMemberId);
    }

    if (fields.TaskTypeId !== undefined || fields.taskTypeId !== undefined || fields.WBSId !== undefined || fields.wbsId !== undefined) {
      const docRow = await pool.request().input('id', sql.Int, req.params.id)
        .query('SELECT ProjectId, TaskTypeId, WBSId FROM dbo.Documents WHERE Id = @id');
      if (docRow.recordset.length === 0) return res.status(404).json({ error: 'Document not found' });
      const patchProjectId = docRow.recordset[0].ProjectId;
      const curTt = docRow.recordset[0].TaskTypeId;
      const curW = docRow.recordset[0].WBSId;
      const nextTt = fields.TaskTypeId !== undefined ? fields.TaskTypeId : (fields.taskTypeId !== undefined ? fields.taskTypeId : curTt);
      const nextW = fields.WBSId !== undefined ? fields.WBSId : (fields.wbsId !== undefined ? fields.wbsId : curW);
      const taskTypeIdVal = nextTt === null || nextTt === '' ? null : parseInt(nextTt, 10);
      const wbsIdVal = nextW === null || nextW === '' ? null : parseInt(nextW, 10);
      const evaErr = await validateDocumentEva(pool, patchProjectId, taskTypeIdVal, wbsIdVal);
      if (evaErr) return res.status(400).json({ error: evaErr.error });
      const ttRow = await getTaskTypeRowForProject(pool, patchProjectId, taskTypeIdVal);
      if (ttRow && !isTaskTypeDocumentLinkable(ttRow) && taskTypeIdVal != null && !Number.isNaN(taskTypeIdVal)) {
        const gid = await getEvaPlaceholderGroupId(pool, patchProjectId);
        if (gid == null) return res.status(500).json({ error: 'EVA placeholder group 00000 is missing for this project.' });
        await ensureEvaTaskDocumentType(pool);
        setClauses.push('DocNumber = @NormDocNumber');
        setClauses.push('GroupId = @NormGroupId');
        setClauses.push('DocTypeId = @NormDocTypeId');
        request.input('NormDocNumber', sql.NVarChar(100), EVA_NON_LINKABLE_DOC_NUMBER);
        request.input('NormGroupId', sql.Int, gid);
        request.input('NormDocTypeId', sql.NVarChar(150), EVA_AUTO_DOC_TYPE);
        patchEvaTaskNorm = true;
      }
      if (fields.TaskTypeId !== undefined || fields.taskTypeId !== undefined) {
        setClauses.push('TaskTypeId = @TaskTypeId');
        request.input('TaskTypeId', sql.Int, taskTypeIdVal);
      }
      if (fields.WBSId !== undefined || fields.wbsId !== undefined) {
        setClauses.push('WBSId = @WBSId');
        request.input('WBSId', sql.Int, wbsIdVal);
      }
    }

    if ((fields.GroupId !== undefined || fields.groupId !== undefined) && !patchEvaTaskNorm) {
      const groupId = fields.GroupId !== undefined ? fields.GroupId : fields.groupId;
      const groupIdVal = groupId === null || groupId === '' ? null : parseInt(groupId, 10);
      if (groupIdVal !== null && !Number.isNaN(groupIdVal)) {
        const gCheck = await pool.request().input('groupId', sql.Int, groupIdVal).query('SELECT 1 FROM dbo.Groups WHERE Id = @groupId');
        if (gCheck.recordset.length === 0) return res.status(400).json({ error: 'Invalid group' });
      }
      setClauses.push('GroupId = @GroupId');
      request.input('GroupId', sql.Int, groupIdVal);
    }

    // Budget/schedule fields (for Gantt drag, etc.; also for Released/Obsolete budget edits)
    if (fields.PlannedHours !== undefined) {
      setClauses.push('PlannedHours = @PlannedHours');
      request.input('PlannedHours', sql.Float, fields.PlannedHours);
      setClauses.push('HoursOverridden = @HoursOverridden');
      request.input('HoursOverridden', sql.Bit, fields.HoursOverridden ? 1 : 0);
    } else if (fields.HoursOverridden !== undefined) {
      setClauses.push('HoursOverridden = @HoursOverridden');
      request.input('HoursOverridden', sql.Bit, fields.HoursOverridden ? 1 : 0);
    }
    if (fields.BaselinePlannedHours !== undefined) {
      setClauses.push('BaselinePlannedHours = @BaselinePlannedHours');
      request.input('BaselinePlannedHours', sql.Float, fields.BaselinePlannedHours);
    }
    if (fields.BaselineStartDate !== undefined) {
      setClauses.push('BaselineStartDate = @BaselineStartDate');
      request.input('BaselineStartDate', sql.Date, fields.BaselineStartDate ? new Date(fields.BaselineStartDate) : null);
    }
    if (fields.BaselineFinishDate !== undefined) {
      setClauses.push('BaselineFinishDate = @BaselineFinishDate');
      request.input('BaselineFinishDate', sql.Date, fields.BaselineFinishDate ? new Date(fields.BaselineFinishDate) : null);
    }
    if (fields.CurrentStartDate !== undefined) {
      setClauses.push('CurrentStartDate = @CurrentStartDate');
      request.input('CurrentStartDate', sql.Date, fields.CurrentStartDate ? new Date(fields.CurrentStartDate) : null);
    }
    if (fields.CurrentFinishDate !== undefined) {
      setClauses.push('CurrentFinishDate = @CurrentFinishDate');
      request.input('CurrentFinishDate', sql.Date, fields.CurrentFinishDate ? new Date(fields.CurrentFinishDate) : null);
    }
    if (fields.ActualStartDate !== undefined) {
      setClauses.push('ActualStartDate = @ActualStartDate');
      request.input('ActualStartDate', sql.Date, fields.ActualStartDate ? new Date(fields.ActualStartDate) : null);
    }
    if (fields.ActualFinishDate !== undefined) {
      setClauses.push('ActualFinishDate = @ActualFinishDate');
      request.input('ActualFinishDate', sql.Date, fields.ActualFinishDate ? new Date(fields.ActualFinishDate) : null);
    }

    const result = await request.query(`
      UPDATE dbo.Documents SET ${setClauses.join(', ')} OUTPUT INSERTED.* WHERE Id = @id
    `);
    if (result.recordset.length === 0) return res.status(404).json({ error: 'Document not found' });

    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PATCH /api/documents/:id error:', err);
    if (isSqlDuplicateKeyError(err)) {
      return res.status(400).json({
        error: 'A document with the same project, group, document number, type, and revision already exists. EVA Task rows use group 00000 and document number 000 — use a different document type or revision (e.g. Rev B).'
      });
    }
    res.status(500).json({ error: 'Failed to patch document' });
  }
});

// PATCH /:id/revision-metadata - Add new revision metadata row (audit/history); current = latest row per document
router.patch('/:id/revision-metadata', requirePermission('documents', 'edit'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    const meta = req.body || {};
    const docId = parseInt(req.params.id, 10);

    const currentDoc = await pool.request()
      .input('id', sql.Int, docId)
      .query(`
        SELECT d.Id, d.DocumentStatusId, ds.StatusName AS DocumentStatus
        FROM dbo.Documents d
        LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
        WHERE d.Id = @id
      `);
    if (currentDoc.recordset.length === 0) return res.status(404).json({ error: 'Document not found' });
    const row = currentDoc.recordset[0];
    const documentStatusId = row.DocumentStatusId == null ? null : Number(row.DocumentStatusId);
    const statusLabel = row.DocumentStatus || 'Unknown';
    // Resolve allowed status IDs by ID only (case-insensitive so DB casing does not matter)
    const allowedIdsResult = await pool.request().query(`
      SELECT Id FROM dbo.DocumentStatus
      WHERE LOWER(LTRIM(RTRIM(CAST(StatusName AS NVARCHAR(150))))) IN (N'in revision', N'in progress')
    `);
    const allowedStatusIds = (allowedIdsResult.recordset || []).map(r => Number(r.Id)).filter(n => !Number.isNaN(n));
    const allowedByStatusId = documentStatusId != null && !Number.isNaN(documentStatusId) &&
      allowedStatusIds.some(id => id === documentStatusId);
    if (!allowedByStatusId) {
      return res.status(400).json({ error: `Cannot update revision metadata for a ${statusLabel} document. Only In Revision or In Progress documents can be edited.` });
    }

    if (!meta.RevisionCause || !String(meta.RevisionCause).trim()) {
      return res.status(400).json({ error: 'Revision Cause is mandatory. Please select Internal, Customer, or Vendor.' });
    }
    if (!meta.ItemsUnderConstruction || !meta.ItemsManufactured || !meta.ItemsDelivered) {
      return res.status(400).json({ error: 'Impact analysis is mandatory: Items Under Construction, Items Manufactured, and Items Delivered are all required.' });
    }

    // INSERT new row (keeps full history; no UPDATE)
    const result = await pool.request()
      .input('DocumentId', sql.Int, docId)
      .input('RevisionType', sql.NVarChar(50), meta.RevisionType || null)
      .input('RevisionCause', sql.NVarChar(100), meta.RevisionCause || null)
      .input('RevisionDocType', sql.NVarChar(100), meta.RevisionDocType || null)
      .input('RevisionDocNumber', sql.NVarChar(100), meta.RevisionDocNumber || null)
      .input('RevisionHours', sql.Float, meta.RevisionHours != null ? parseFloat(meta.RevisionHours) || 0 : null)
      .input('RevisionDescription', sql.NVarChar(sql.MAX), meta.RevisionDescription || null)
      .input('ItemsUnderConstruction', sql.NVarChar(50), meta.ItemsUnderConstruction || null)
      .input('ItemsManufactured', sql.NVarChar(50), meta.ItemsManufactured || null)
      .input('ItemsDelivered', sql.NVarChar(50), meta.ItemsDelivered || null)
      .input('ProjectPhase', sql.NVarChar(100), meta.ProjectPhase || null)
      .input('PriceChange', sql.NVarChar(50), meta.PriceChange || null)
      .input('ScheduleChange', sql.NVarChar(50), meta.ScheduleChange || null)
      .input('RevisionPriority', sql.NVarChar(50), meta.RevisionPriority || null)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.DocumentRevisionMetadata (DocumentId, RevisionType, RevisionCause, RevisionDocType, RevisionDocNumber,
          RevisionHours, RevisionDescription, ItemsUnderConstruction, ItemsManufactured, ItemsDelivered,
          ProjectPhase, PriceChange, ScheduleChange, RevisionPriority, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@DocumentId, @RevisionType, @RevisionCause, @RevisionDocType, @RevisionDocNumber,
          @RevisionHours, @RevisionDescription, @ItemsUnderConstruction, @ItemsManufactured, @ItemsDelivered,
          @ProjectPhase, @PriceChange, @ScheduleChange, @RevisionPriority, @CreatedBy, @CreatedBy)
      `);
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PATCH /api/documents/:id/revision-metadata error:', err);
    res.status(500).json({ error: 'Failed to update revision metadata' });
  }
});

// POST /:id/revise - Create a new revision of a document
router.post('/:id/revise', requirePermission('documents', 'edit'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    const meta = req.body || {};

    // Validate mandatory impact analysis fields (Revision Cause is required only when saving metadata, not when creating)
    if (!meta.ItemsUnderConstruction || !meta.ItemsManufactured || !meta.ItemsDelivered) {
      return res.status(400).json({ error: 'Impact analysis is mandatory: Items Under Construction, Items Manufactured, and Items Delivered are all required.' });
    }

    // 1. Get current document
    const currentDoc = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT d.*, ds.StatusName AS DocumentStatus
        FROM dbo.Documents d
        LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
        WHERE d.Id = @id
      `);
    if (currentDoc.recordset.length === 0) return res.status(404).json({ error: 'Document not found' });
    const doc = currentDoc.recordset[0];

    // Fix 7b: Block revise for non-linkable TASK documents
    if (doc.DocTypeId === 'TASK') {
      return res.status(400).json({ error: 'Non-linkable task type documents cannot be revised.' });
    }

    // 2. Validate: only Released documents can be revised
    if (doc.DocumentStatus !== 'Released') {
      return res.status(400).json({ error: 'Only Released documents can be revised. Current status: ' + (doc.DocumentStatus || 'Unknown') });
    }

    // 3. Get status IDs
    const obsoleteStatusId = await getStatusId(pool, 'Obsolete');
    const inRevisionStatusId = await getStatusId(pool, 'In Revision');
    if (obsoleteStatusId == null) {
      return res.status(400).json({ error: 'Document status "Obsolete" is missing. Please add it to DocumentStatus table.' });
    }
    if (inRevisionStatusId == null) {
      return res.status(400).json({ error: 'Document status "In Revision" is missing. Please add it to DocumentStatus table.' });
    }
    const originalId = doc.OriginalDocumentId || doc.Id;
    const nextRev = getNextRevision(doc.RevInternal);

    // 4. Set old document to Obsolete and record revision date/user
    await pool.request()
      .input('id', sql.Int, doc.Id)
      .input('ObsoleteStatusId', sql.Int, obsoleteStatusId)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`UPDATE dbo.Documents SET DocumentStatusId = @ObsoleteStatusId, DateRevised = GETDATE(), RevisedBy = @ModifiedBy, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @id`);

    // 5. Create new revision (no metadata on Documents) - carry over budget/dates
    const newDoc = await pool.request()
      .input('ProjectId', sql.Int, doc.ProjectId)
      .input('DocNumber', sql.NVarChar(100), doc.DocNumber)
      .input('DocTitle', sql.NVarChar(500), doc.DocTitle)
      .input('RevInternal', sql.NVarChar(50), nextRev)
      .input('DocTypeId', sql.NVarChar(150), doc.DocTypeId)
      .input('DocumentStatusId', sql.Int, inRevisionStatusId)
      .input('OriginalDocumentId', sql.Int, originalId)
      .input('TaskTypeId', sql.Int, doc.TaskTypeId || null)
      .input('WBSId', sql.Int, doc.WBSId || null)
      .input('GroupId', sql.Int, doc.GroupId || null)
      .input('PlannedHours', sql.Float, doc.PlannedHours || 0)
      .input('BaselinePlannedHours', sql.Float, doc.BaselinePlannedHours != null ? doc.BaselinePlannedHours : 0)
      .input('HoursOverridden', sql.Bit, doc.HoursOverridden || 0)
      .input('ResourceMemberId', sql.Int, doc.ResourceMemberId || null)
      .input('BaselineStartDate', sql.Date, doc.BaselineStartDate ? new Date(doc.BaselineStartDate) : null)
      .input('BaselineFinishDate', sql.Date, doc.BaselineFinishDate ? new Date(doc.BaselineFinishDate) : null)
      .input('CurrentStartDate', sql.Date, doc.CurrentStartDate ? new Date(doc.CurrentStartDate) : null)
      .input('CurrentFinishDate', sql.Date, doc.CurrentFinishDate ? new Date(doc.CurrentFinishDate) : null)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.Documents (ProjectId, DocNumber, DocTitle, RevInternal, DocTypeId,
          DocumentStatusId, OriginalDocumentId, TaskTypeId, WBSId, GroupId, PlannedHours, BaselinePlannedHours, HoursOverridden, ResourceMemberId,
          BaselineStartDate, BaselineFinishDate, CurrentStartDate, CurrentFinishDate,
          DateRevised, RevisedBy, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@ProjectId, @DocNumber, @DocTitle, @RevInternal, @DocTypeId,
          @DocumentStatusId, @OriginalDocumentId, @TaskTypeId, @WBSId, @GroupId, @PlannedHours, @BaselinePlannedHours, @HoursOverridden, @ResourceMemberId,
          @BaselineStartDate, @BaselineFinishDate, @CurrentStartDate, @CurrentFinishDate,
          GETDATE(), @CreatedBy, @CreatedBy, @CreatedBy)
      `);
    const newDocRecord = newDoc.recordset[0];

    // 5b. Insert revision metadata (separate table for audit/history)
    await pool.request()
      .input('DocumentId', sql.Int, newDocRecord.Id)
      .input('RevisionType', sql.NVarChar(50), meta.RevisionType || null)
      .input('RevisionCause', sql.NVarChar(100), meta.RevisionCause || null)
      .input('RevisionDocType', sql.NVarChar(100), meta.RevisionDocType || null)
      .input('RevisionDocNumber', sql.NVarChar(100), meta.RevisionDocNumber || null)
      .input('RevisionHours', sql.Float, meta.RevisionHours != null ? parseFloat(meta.RevisionHours) || 0 : null)
      .input('RevisionDescription', sql.NVarChar(sql.MAX), meta.RevisionDescription || null)
      .input('ItemsUnderConstruction', sql.NVarChar(50), meta.ItemsUnderConstruction || null)
      .input('ItemsManufactured', sql.NVarChar(50), meta.ItemsManufactured || null)
      .input('ItemsDelivered', sql.NVarChar(50), meta.ItemsDelivered || null)
      .input('ProjectPhase', sql.NVarChar(100), meta.ProjectPhase || null)
      .input('PriceChange', sql.NVarChar(50), meta.PriceChange || null)
      .input('ScheduleChange', sql.NVarChar(50), meta.ScheduleChange || null)
      .input('RevisionPriority', sql.NVarChar(50), meta.RevisionPriority || null)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.DocumentRevisionMetadata (DocumentId, RevisionType, RevisionCause, RevisionDocType, RevisionDocNumber,
          RevisionHours, RevisionDescription, ItemsUnderConstruction, ItemsManufactured, ItemsDelivered,
          ProjectPhase, PriceChange, ScheduleChange, RevisionPriority, CreatedBy, ModifiedBy)
        VALUES (@DocumentId, @RevisionType, @RevisionCause, @RevisionDocType, @RevisionDocNumber,
          @RevisionHours, @RevisionDescription, @ItemsUnderConstruction, @ItemsManufactured, @ItemsDelivered,
          @ProjectPhase, @PriceChange, @ScheduleChange, @RevisionPriority, @CreatedBy, @CreatedBy)
      `);

    // 6. Handle submittal linkage (only consider active submittals)
    const submittalLink = await pool.request()
      .input('docId', sql.Int, doc.Id)
      .query(`SELECT sd.*, sst.StatusName AS SubmittalStatus
              FROM dbo.SubmittalDocuments sd
              JOIN dbo.SubmittalItems si ON sd.SubmittalItemId = si.Id
              LEFT JOIN dbo.SubmittalStatus sst ON si.SubmittalStatusId = sst.Id
              WHERE sd.DocumentId = @docId AND (sst.StatusName IS NULL OR sst.StatusName != 'Obsolete')`);

    let submittalAction = null;
    if (submittalLink.recordset.length > 0) {
      const link = submittalLink.recordset[0];
      const submittalStatus = link.SubmittalStatus;

      if (submittalStatus === 'Transmitted') {
        // Create new submittal revision
        const oldSubmittal = await pool.request()
          .input('siId', sql.Int, link.SubmittalItemId)
          .query('SELECT * FROM dbo.SubmittalItems WHERE Id = @siId');
        const si = oldSubmittal.recordset[0];
        const origSubmittalId = si.OriginalSubmittalItemId || si.Id;

        // Mark old submittal as Obsolete
        const obsoleteStatusLookup = await pool.request()
          .query(`SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Obsolete'`);
        const obsoleteStatusId = obsoleteStatusLookup.recordset.length > 0 ? obsoleteStatusLookup.recordset[0].Id : null;
        await pool.request()
          .input('siId', sql.Int, si.Id)
          .input('ObsoleteStatusId', sql.Int, obsoleteStatusId)
          .input('ModifiedBy', sql.NVarChar(100), username)
          .query(`UPDATE dbo.SubmittalItems SET SubmittalStatusId = @ObsoleteStatusId, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @siId`);

        // Create new submittal revision - look up 'Pending' status IDs
        const pendingStatusLookup = await pool.request()
          .query(`SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Pending'`);
        const pendingStatusId = pendingStatusLookup.recordset.length > 0 ? pendingStatusLookup.recordset[0].Id : null;

        // Get "Pending" return status ID
        const pendingReturnStatusLookup = await pool.request()
          .input('ProjectId', sql.Int, si.ProjectId)
          .query(`SELECT Id FROM dbo.SubmittalReturnStatus WHERE StatusName = 'Pending' AND ProjectId = @ProjectId`);
        const pendingReturnStatusId = pendingReturnStatusLookup.recordset.length > 0 ? pendingReturnStatusLookup.recordset[0].Id : null;

        const newSi = await pool.request()
          .input('ProjectId', sql.Int, si.ProjectId)
          .input('SubmittalNumber', sql.NVarChar(50), si.SubmittalNumber)
          .input('SubmittalType', sql.NVarChar(200), si.SubmittalType)
          .input('ItemNumber', sql.NVarChar(50), si.ItemNumber)
          .input('SubmittalRevision', sql.Int, (si.SubmittalRevision || 0) + 1)
          .input('SubmittalStatusId', sql.Int, pendingStatusId)
          .input('ReturnStatusId', sql.Int, pendingReturnStatusId)
          .input('Description', sql.NVarChar(sql.MAX), si.Description || '')
          .input('ContractSection', sql.NVarChar(250), si.ContractSection)
          .input('ParagraphName', sql.NVarChar(100), si.ParagraphName)
          .input('ParagraphDescription', sql.NVarChar(sql.MAX), si.ParagraphDescription || '')
          .input('Priority', sql.NVarChar(50), si.Priority)
          .input('OriginalSubmittalItemId', sql.Int, origSubmittalId)
          .input('CreatedBy', sql.NVarChar(100), username)
          .query(`
            INSERT INTO dbo.SubmittalItems (ProjectId, SubmittalNumber, SubmittalType, ItemNumber,
              SubmittalRevision, SubmittalStatusId, ReturnStatusId, Description, ContractSection, ParagraphName, ParagraphDescription,
              Priority, OriginalSubmittalItemId, IsActive, CreatedBy, ModifiedBy)
            OUTPUT INSERTED.*
            VALUES (@ProjectId, @SubmittalNumber, @SubmittalType, @ItemNumber,
              @SubmittalRevision, @SubmittalStatusId, @ReturnStatusId, @Description, @ContractSection, @ParagraphName, @ParagraphDescription,
              @Priority, @OriginalSubmittalItemId, 1, @CreatedBy, @CreatedBy)
          `);
        const newSubmittalId = newSi.recordset[0].Id;

        // Carry forward all docs from old submittal to new (except the one being revised)
        const allLinks = await pool.request()
          .input('siId', sql.Int, link.SubmittalItemId)
          .query('SELECT * FROM dbo.SubmittalDocuments WHERE SubmittalItemId = @siId');

        for (const oldLink of allLinks.recordset) {
          if (oldLink.DocumentId === doc.Id) {
            // This is the revised doc - link new revision instead
            await pool.request()
              .input('SubmittalItemId', sql.Int, newSubmittalId)
              .input('DocumentId', sql.Int, newDocRecord.Id)
              .input('IsRevised', sql.Bit, 1)
              .input('CarriedForward', sql.Bit, 0)
              .input('ReplacedDocumentId', sql.Int, doc.Id)
              .input('PreviousSubmittalStatus', sql.NVarChar(100), submittalStatus)
              .input('AddedBy', sql.NVarChar(100), username)
              .query(`INSERT INTO dbo.SubmittalDocuments (SubmittalItemId, DocumentId, IsRevised, CarriedForward, ReplacedDocumentId, PreviousSubmittalStatus, AddedBy)
                      VALUES (@SubmittalItemId, @DocumentId, @IsRevised, @CarriedForward, @ReplacedDocumentId, @PreviousSubmittalStatus, @AddedBy)`);
          } else {
            // Carry forward unchanged
            await pool.request()
              .input('SubmittalItemId', sql.Int, newSubmittalId)
              .input('DocumentId', sql.Int, oldLink.DocumentId)
              .input('IsRevised', sql.Bit, 0)
              .input('CarriedForward', sql.Bit, 1)
              .input('AddedBy', sql.NVarChar(100), username)
              .query(`INSERT INTO dbo.SubmittalDocuments (SubmittalItemId, DocumentId, IsRevised, CarriedForward, AddedBy)
                      VALUES (@SubmittalItemId, @DocumentId, @IsRevised, @CarriedForward, @AddedBy)`);
          }
        }
        submittalAction = { type: 'new_revision', newSubmittalItemId: newSubmittalId, newRevision: (si.SubmittalRevision || 0) + 1 };

      } else if (submittalStatus === 'Pending' || submittalStatus === 'Released') {
        // Swap in place
        const previousStatus = submittalStatus;
        await pool.request()
          .input('siId', sql.Int, link.SubmittalItemId)
          .input('docId', sql.Int, doc.Id)
          .input('newDocId', sql.Int, newDocRecord.Id)
          .input('PreviousSubmittalStatus', sql.NVarChar(100), previousStatus)
          .input('ModifiedBy', sql.NVarChar(100), username)
          .query(`UPDATE dbo.SubmittalDocuments SET DocumentId = @newDocId, IsRevised = 1,
                  ReplacedDocumentId = @docId, PreviousSubmittalStatus = @PreviousSubmittalStatus
                  WHERE SubmittalItemId = @siId AND DocumentId = @docId`);

        // Demote submittal to Pending if it was Released
        if (previousStatus === 'Released') {
          const pendingLookup = await pool.request()
            .query(`SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Pending'`);
          const pendingId = pendingLookup.recordset.length > 0 ? pendingLookup.recordset[0].Id : null;
          await pool.request()
            .input('siId', sql.Int, link.SubmittalItemId)
            .input('PendingStatusId', sql.Int, pendingId)
            .input('ModifiedBy', sql.NVarChar(100), username)
            .query(`UPDATE dbo.SubmittalItems SET SubmittalStatusId = @PendingStatusId, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @siId`);
        }
        submittalAction = { type: 'swapped', submittalItemId: link.SubmittalItemId, demoted: previousStatus === 'Released' };
      }
    }

    // ECR carry-over: relink ECRs from old doc to new revision
    await pool.request()
      .input('newDocId', sql.Int, newDocRecord.Id)
      .input('oldDocId', sql.Int, doc.Id)
      .query('UPDATE dbo.ECRDocuments SET DocumentId = @newDocId WHERE DocumentId = @oldDocId');

    // Design Review carry-over: update links for Draft reviews, leave In Review/Closed as-is
    const drTableCheck = await pool.request().query("SELECT OBJECT_ID('dbo.DesignReviewDocuments') AS tid");
    if (drTableCheck.recordset[0].tid) {
      const drLinks = await pool.request()
        .input('docId', sql.Int, doc.Id)
        .query(`
          SELECT drd.Id, drd.DesignReviewId, dr.Status
          FROM dbo.DesignReviewDocuments drd
          JOIN dbo.DesignReviews dr ON drd.DesignReviewId = dr.Id
          WHERE drd.DocumentId = @docId AND drd.IsRemoved = 0
        `);

      for (const link of drLinks.recordset) {
        if (link.Status === 'Draft') {
          await pool.request()
            .input('linkId', sql.Int, link.Id)
            .input('newDocId2', sql.Int, newDocRecord.Id)
            .input('newRev', sql.NVarChar(50), newDocRecord.RevInternal || null)
            .query('UPDATE dbo.DesignReviewDocuments SET DocumentId = @newDocId2, DocumentRevInternal = @newRev, PdfBlobUrl = NULL, PdfVersionId = NULL WHERE Id = @linkId');
        }
      }
    }

    res.json({ newDocument: newDocRecord, oldDocumentId: doc.Id, submittalAction });
  } catch (err) {
    console.error('POST /api/documents/:id/revise error:', err);
    let message = (err && err.message) ? err.message : 'Failed to revise document';
    if (message.includes('UNIQUE') || message.includes('duplicate') || message.includes('UQ_Documents')) {
      message = 'A revision with this document number and revision already exists. The document may have been revised elsewhere.';
    }
    res.status(500).json({ error: message });
  }
});

// POST /:id/cancel-revision - Cancel a revision and rollback
router.post('/:id/cancel-revision', requirePermission('documents', 'edit'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();

    // 1. Get the document being cancelled
    const currentDoc = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT d.*, ds.StatusName AS DocumentStatus
        FROM dbo.Documents d
        LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
        WHERE d.Id = @id
      `);
    if (currentDoc.recordset.length === 0) return res.status(404).json({ error: 'Document not found' });
    const doc = currentDoc.recordset[0];

    if (!doc.OriginalDocumentId) {
      return res.status(400).json({ error: 'This is an original document, not a revision. Cannot cancel revision.' });
    }

    // 2. Find the previous revision (the one this replaced) - only consider active submittals
    const submittalLink = await pool.request()
      .input('docId', sql.Int, doc.Id)
      .query(`SELECT sd.* FROM dbo.SubmittalDocuments sd
              JOIN dbo.SubmittalItems si ON sd.SubmittalItemId = si.Id
              LEFT JOIN dbo.SubmittalStatus sst ON si.SubmittalStatusId = sst.Id
              WHERE sd.DocumentId = @docId AND (sst.StatusName IS NULL OR sst.StatusName != 'Obsolete')`);

    let rollbackAction = null;
    let restoredDocId = null;

    if (submittalLink.recordset.length > 0) {
      const link = submittalLink.recordset[0];
      const replacedDocId = link.ReplacedDocumentId;
      const previousSubmittalStatus = link.PreviousSubmittalStatus;

      if (replacedDocId) {
        restoredDocId = replacedDocId;
        // Restore previous revision from Obsolete
        const releasedStatusId = await getStatusId(pool, 'Released');
        await pool.request()
          .input('id', sql.Int, replacedDocId)
          .input('ReleasedStatusId', sql.Int, releasedStatusId)
          .input('ModifiedBy', sql.NVarChar(100), username)
          .query(`UPDATE dbo.Documents SET DocumentStatusId = @ReleasedStatusId, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @id`);

        // Check if this submittal revision was auto-created (new revision scenario)
        const submittal = await pool.request()
          .input('siId', sql.Int, link.SubmittalItemId)
          .query('SELECT * FROM dbo.SubmittalItems WHERE Id = @siId');
        const si = submittal.recordset[0];

        if (si && si.OriginalSubmittalItemId) {
          // This was an auto-created submittal revision
          // Check if there are any other revised (non-cancelled) docs in this submittal
          const otherRevised = await pool.request()
            .input('siId', sql.Int, link.SubmittalItemId)
            .input('docId', sql.Int, doc.Id)
            .query(`
              SELECT COUNT(*) as cnt FROM dbo.SubmittalDocuments sd
              JOIN dbo.Documents d ON sd.DocumentId = d.Id
              JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
              WHERE sd.SubmittalItemId = @siId AND sd.IsRevised = 1 AND sd.DocumentId != @docId
                AND ds.StatusName != 'Cancelled'
            `);

          if (otherRevised.recordset[0].cnt === 0) {
            // No other revised docs - rollback entire submittal revision
            // Delete all links in this submittal revision
            await pool.request()
              .input('siId', sql.Int, link.SubmittalItemId)
              .query('DELETE FROM dbo.SubmittalDocuments WHERE SubmittalItemId = @siId');

            // Delete/cancel the submittal revision
            await pool.request()
              .input('siId', sql.Int, link.SubmittalItemId)
              .query('DELETE FROM dbo.SubmittalItems WHERE Id = @siId');

            // Reactivate the previous submittal revision (restore to Transmitted status)
            const transmittedStatusLookup = await pool.request()
              .query(`SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Transmitted'`);
            const transmittedStatusId = transmittedStatusLookup.recordset.length > 0 ? transmittedStatusLookup.recordset[0].Id : null;
            const obsoleteStatusLookup2 = await pool.request()
              .query(`SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Obsolete'`);
            const obsoleteStatusId2 = obsoleteStatusLookup2.recordset.length > 0 ? obsoleteStatusLookup2.recordset[0].Id : null;
            await pool.request()
              .input('origId', sql.Int, si.OriginalSubmittalItemId)
              .input('TransmittedStatusId', sql.Int, transmittedStatusId)
              .input('ObsoleteStatusId', sql.Int, obsoleteStatusId2)
              .input('ModifiedBy', sql.NVarChar(100), username)
              .query(`UPDATE dbo.SubmittalItems SET SubmittalStatusId = @TransmittedStatusId, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
                      WHERE Id = (SELECT MAX(Id) FROM dbo.SubmittalItems
                                  WHERE (Id = @origId OR OriginalSubmittalItemId = @origId) AND SubmittalStatusId = @ObsoleteStatusId)`);

            rollbackAction = { type: 'submittal_revision_deleted', deletedSubmittalItemId: link.SubmittalItemId };
          } else {
            // Other revised docs still active - just restore this doc in place
            await pool.request()
              .input('siId', sql.Int, link.SubmittalItemId)
              .input('cancelledDocId', sql.Int, doc.Id)
              .input('restoredDocId', sql.Int, replacedDocId)
              .input('ModifiedBy', sql.NVarChar(100), username)
              .query(`UPDATE dbo.SubmittalDocuments SET DocumentId = @restoredDocId, IsRevised = 0, CarriedForward = 1,
                      ReplacedDocumentId = NULL, PreviousSubmittalStatus = NULL
                      WHERE SubmittalItemId = @siId AND DocumentId = @cancelledDocId`);
            rollbackAction = { type: 'doc_restored_in_submittal', restoredDocId: replacedDocId };
          }
        } else {
          // Swapped in place scenario - restore previous doc and status
          await pool.request()
            .input('siId', sql.Int, link.SubmittalItemId)
            .input('cancelledDocId', sql.Int, doc.Id)
            .input('restoredDocId', sql.Int, replacedDocId)
            .query(`UPDATE dbo.SubmittalDocuments SET DocumentId = @restoredDocId, IsRevised = 0,
                    ReplacedDocumentId = NULL, PreviousSubmittalStatus = NULL
                    WHERE SubmittalItemId = @siId AND DocumentId = @cancelledDocId`);

          // Restore submittal status if it was demoted
          if (previousSubmittalStatus && previousSubmittalStatus !== 'Pending') {
            const prevStatusLookup = await pool.request()
              .input('StatusName', sql.NVarChar(150), previousSubmittalStatus)
              .query(`SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = @StatusName`);
            if (prevStatusLookup.recordset.length > 0) {
              await pool.request()
                .input('siId', sql.Int, link.SubmittalItemId)
                .input('PreviousStatusId', sql.Int, prevStatusLookup.recordset[0].Id)
                .input('ModifiedBy', sql.NVarChar(100), username)
                .query(`UPDATE dbo.SubmittalItems SET SubmittalStatusId = @PreviousStatusId, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @siId`);
            }
          }
          rollbackAction = { type: 'swapped_back', restoredDocId: replacedDocId, restoredSubmittalStatus: previousSubmittalStatus };
        }
      }
    } else {
      // Doc not in any submittal, just cancel it and restore previous if exists
      // Find the previous revision
      const originalId = doc.OriginalDocumentId;
      // Get the most recent non-cancelled revision before this one
      const prevRev = await pool.request()
        .input('originalId', sql.Int, originalId)
        .input('currentId', sql.Int, doc.Id)
        .query(`
          SELECT TOP 1 d.Id FROM dbo.Documents d
          JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
          WHERE (d.Id = @originalId OR d.OriginalDocumentId = @originalId)
            AND d.Id != @currentId AND ds.StatusName = 'Obsolete'
          ORDER BY d.Id DESC
        `);
      if (prevRev.recordset.length > 0) {
        restoredDocId = prevRev.recordset[0].Id;
        const releasedStatusId = await getStatusId(pool, 'Released');
        await pool.request()
          .input('id', sql.Int, prevRev.recordset[0].Id)
          .input('ReleasedStatusId', sql.Int, releasedStatusId)
          .input('ModifiedBy', sql.NVarChar(100), username)
          .query(`UPDATE dbo.Documents SET DocumentStatusId = @ReleasedStatusId, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @id`);
        rollbackAction = { type: 'previous_restored', restoredDocId: prevRev.recordset[0].Id };
      }
    }

    // 3b. ECR carry-over: relink to restored doc or remove link so document delete can succeed
    if (restoredDocId != null) {
      await pool.request()
        .input('restoredDocId', sql.Int, restoredDocId)
        .input('docId', sql.Int, doc.Id)
        .query('UPDATE dbo.ECRDocuments SET DocumentId = @restoredDocId WHERE DocumentId = @docId');
    } else {
      await pool.request()
        .input('docId', sql.Int, doc.Id)
        .query('DELETE FROM dbo.ECRDocuments WHERE DocumentId = @docId');
    }

    // 3c. Design Review carry-over: restore links for Draft reviews, delete links for others
    const drTableCheck2 = await pool.request().query("SELECT OBJECT_ID('dbo.DesignReviewDocuments') AS tid");
    if (drTableCheck2.recordset[0].tid) {
      if (restoredDocId != null) {
        const drLinks = await pool.request()
          .input('docId', sql.Int, doc.Id)
          .query(`
            SELECT drd.Id, drd.DesignReviewId, dr.Status
            FROM dbo.DesignReviewDocuments drd
            JOIN dbo.DesignReviews dr ON drd.DesignReviewId = dr.Id
            WHERE drd.DocumentId = @docId AND drd.IsRemoved = 0
          `);

        for (const link of drLinks.recordset) {
          if (link.Status === 'Draft') {
            await pool.request()
              .input('linkId', sql.Int, link.Id)
              .input('restoredDocId2', sql.Int, restoredDocId)
              .query('UPDATE dbo.DesignReviewDocuments SET DocumentId = @restoredDocId2, PdfBlobUrl = NULL, PdfVersionId = NULL WHERE Id = @linkId');
          }
        }
      }
      // Delete links to the cancelled document so the DELETE can succeed
      await pool.request()
        .input('docId', sql.Int, doc.Id)
        .query('DELETE FROM dbo.DesignReviewDocuments WHERE DocumentId = @docId');
    }

    // 4. Delete any remaining submittal links to this document
    await pool.request()
      .input('docId', sql.Int, doc.Id)
      .query('DELETE FROM dbo.SubmittalDocuments WHERE DocumentId = @docId');

    // 5. Delete the cancelled document from the database
    // (No need to delete from blob - revisions can only be cancelled before release, so no file exists yet)
    const deleteResult = await pool.request()
      .input('docId', sql.Int, doc.Id)
      .query('DELETE FROM dbo.Documents WHERE Id = @docId');

    if (deleteResult.rowsAffected[0] === 0) {
      return res.status(500).json({ error: 'Failed to delete document from database - no rows affected' });
    }

    res.json({ success: true, deletedDocId: doc.Id, rollbackAction });
  } catch (err) {
    console.error('POST /api/documents/:id/cancel-revision error:', err);
    res.status(500).json({ error: 'Failed to cancel revision' });
  }
});

// DELETE
router.delete('/:id', requirePermission('documents', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();

    // Clean up blob storage if a release PDF exists
    const docLookup = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT ReleaseDocLink FROM dbo.Documents WHERE Id = @id');
    if (docLookup.recordset.length === 0) return res.status(404).json({ error: 'Document not found' });
    if (docLookup.recordset[0].ReleaseDocLink) {
      await deleteFile(docLookup.recordset[0].ReleaseDocLink);
    }

    // Remove any submittal links first
    await pool.request().input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.SubmittalDocuments WHERE DocumentId = @id');
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.Documents WHERE Id = @id');
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: 'Document not found' });
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/documents/:id error:', err);
    res.status(500).json({ error: 'Failed to delete document' });
  }
});

module.exports = router;
