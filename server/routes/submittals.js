const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// Submittal required dates must be weekdays (Sat -> Fri, Sun -> Mon)
function toWeekdayDate(val) {
  if (val == null) return null;
  const d = val instanceof Date ? val : new Date(val);
  if (isNaN(d.getTime())) return null;
  const day = d.getDay();
  if (day === 0) { const m = new Date(d); m.setDate(m.getDate() + 1); return m; }
  if (day === 6) { const m = new Date(d); m.setDate(m.getDate() - 1); return m; }
  return d;
}

// Seed data per project
const SEED_DATA = [
  {
    ProjectId: 1, SubmittalNumber: 'SUB-001', SubmittalType: 'SD-02 - Shop Drawings',
    ItemNumber: '001', SubmittalRevision: 0, SubmittalStatus: 'Pending',
    Description: 'Concrete Mix Design Approval', ContractSection: 'General Requirements',
    ParagraphName: '1.1', ParagraphDescription: 'Cast-in-Place Concrete',
    Priority: 'High', Remarks: 'Critical path item'
  },
  {
    ProjectId: 2, SubmittalNumber: 'SUB-004', SubmittalType: 'SD-06 - Test Reports',
    ItemNumber: '001', SubmittalRevision: 0, SubmittalStatus: 'Pending',
    Description: 'Soil Compaction Test Results', ContractSection: 'Earthwork',
    ParagraphName: '4.1', ParagraphDescription: 'Earth Moving',
    Priority: 'High', Remarks: 'Required for foundation approval'
  },
  {
    ProjectId: 3, SubmittalNumber: 'SUB-003', SubmittalType: 'SD-04 - Samples',
    ItemNumber: '001', SubmittalRevision: 0, SubmittalStatus: 'Pending',
    Description: 'Flooring Material Samples', ContractSection: 'Quality Assurance',
    ParagraphName: '3.1', ParagraphDescription: 'Resilient Flooring',
    Priority: 'Low', Remarks: 'Awaiting client approval'
  }
];

async function ensureTableExists() {
  try {
    const pool = await getPool();
    const tableCheck = await pool.request().query(`
      SELECT COUNT(*) as cnt FROM sys.tables WHERE name = 'SubmittalItems'
    `);

    if (tableCheck.recordset[0].cnt === 0) {
      // Look up the 'Pending' status ID from SubmittalStatus table
      const pendingStatus = await pool.request()
        .query(`SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Pending'`);
      const pendingId = pendingStatus.recordset.length > 0 ? pendingStatus.recordset[0].Id : null;

      await pool.request().query(`
        CREATE TABLE dbo.SubmittalItems (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          ProjectId INT NOT NULL,
          SubmittalNumber NVARCHAR(50),
          SubmittalType NVARCHAR(200),
          ItemNumber NVARCHAR(50),
          SubmittalRevision INT DEFAULT 0,
          SubmittalStatusId INT NULL,
          Description NVARCHAR(500),
          ContractSection NVARCHAR(250),
          ParagraphName NVARCHAR(100),
          ParagraphDescription NVARCHAR(500),
          Priority NVARCHAR(50),
          BaselineRequiredDate DATE,
          ActualRequiredDate DATE,
          SubmittedDate DATE,
          ReviewDueDate DATE,
          Predecessor NVARCHAR(100),
          Lag NVARCHAR(50),
          Remarks NVARCHAR(500),
          OriginalSubmittalItemId INT NULL,
          IsActive BIT DEFAULT 1,
          DateReleased DATETIME,
          ReleasedBy NVARCHAR(100),
          DateRevised DATETIME,
          RevisedBy NVARCHAR(100),
          DateTransmitted DATETIME,
          TransmittedBy NVARCHAR(100),
          ReturnStatusId INT NULL,
          ReturnStatusDate DATETIME,
          ReturnStatusComments NVARCHAR(1000),
          ReturnStatusDocLink NVARCHAR(500),
          ReturnStatusBy NVARCHAR(100),
          CreatedBy NVARCHAR(100),
          ModifiedBy NVARCHAR(100),
          CreatedDate DATETIME DEFAULT GETDATE(),
          ModifiedDate DATETIME DEFAULT GETDATE()
        )
      `);

      for (const item of SEED_DATA) {
        await pool.request()
          .input('ProjectId', sql.Int, item.ProjectId)
          .input('SubmittalNumber', sql.NVarChar(50), item.SubmittalNumber)
          .input('SubmittalType', sql.NVarChar(200), item.SubmittalType)
          .input('ItemNumber', sql.NVarChar(50), item.ItemNumber)
          .input('SubmittalRevision', sql.Int, item.SubmittalRevision)
          .input('SubmittalStatusId', sql.Int, pendingId)
          .input('Description', sql.NVarChar(sql.MAX), item.Description || '')
          .input('ContractSection', sql.NVarChar(250), item.ContractSection)
          .input('ParagraphName', sql.NVarChar(100), item.ParagraphName)
          .input('ParagraphDescription', sql.NVarChar(sql.MAX), item.ParagraphDescription || '')
          .input('Priority', sql.NVarChar(50), item.Priority)
          .input('Remarks', sql.NVarChar(sql.MAX), item.Remarks || '')
          .input('CreatedBy', sql.NVarChar(100), 'system')
          .query(`
            INSERT INTO dbo.SubmittalItems 
            (ProjectId, SubmittalNumber, SubmittalType, ItemNumber, SubmittalRevision, SubmittalStatusId, 
             Description, ContractSection, ParagraphName, ParagraphDescription, Priority, Remarks, CreatedBy, ModifiedBy)
            VALUES 
            (@ProjectId, @SubmittalNumber, @SubmittalType, @ItemNumber, @SubmittalRevision, @SubmittalStatusId,
             @Description, @ContractSection, @ParagraphName, @ParagraphDescription, @Priority, @Remarks, @CreatedBy, @CreatedBy)
          `);
      }
    } else {
      // Add new columns if missing
      const newCols = [
        { name: 'DateReleased', type: 'DATETIME' },
        { name: 'ReleasedBy', type: 'NVARCHAR(100)' },
        { name: 'DateRevised', type: 'DATETIME' },
        { name: 'RevisedBy', type: 'NVARCHAR(100)' },
        { name: 'DateTransmitted', type: 'DATETIME' },
        { name: 'TransmittedBy', type: 'NVARCHAR(100)' },
        { name: 'ReturnStatusId', type: 'INT NULL' },
        { name: 'ReturnStatusDate', type: 'DATETIME' },
        { name: 'ReturnStatusComments', type: 'NVARCHAR(1000)' },
        { name: 'ReturnStatusDocLink', type: 'NVARCHAR(500)' },
        { name: 'ReturnStatusBy', type: 'NVARCHAR(100)' },
        { name: 'OriginalSubmittalItemId', type: 'INT NULL' },
        { name: 'IsActive', type: 'BIT DEFAULT 1' },
        { name: 'SubmittalStatusId', type: 'INT NULL' },
        { name: 'FunctionId', type: 'INT NULL' }
      ];
      for (const col of newCols) {
        const colCheck = await pool.request().query(`
          SELECT COUNT(*) as cnt FROM sys.columns 
          WHERE object_id = OBJECT_ID('dbo.SubmittalItems') AND name = '${col.name}'
        `);
        if (colCheck.recordset[0].cnt === 0) {
          await pool.request().query(`ALTER TABLE dbo.SubmittalItems ADD ${col.name} ${col.type}`);
        }
      }

      // Backfill FunctionId for project 1 submittals with "Design Engineering"
      if (typeof globalThis.__functionIdBackfillDone === 'undefined') {
        try {
          const fnTableCheck = await pool.request().query(`SELECT OBJECT_ID('dbo.Functions') AS tid`);
          if (fnTableCheck.recordset[0].tid != null) {
            const backfilled = await pool.request().query(`
              UPDATE si SET si.FunctionId = f.Id
              FROM dbo.SubmittalItems si
              JOIN dbo.Functions f ON f.ProjectId = si.ProjectId AND f.FunctionName = 'Design Engineering'
              WHERE si.FunctionId IS NULL AND si.ProjectId = 1
            `);
            if (backfilled.rowsAffected[0] > 0) {
              console.log(`Submittals: backfilled FunctionId for ${backfilled.rowsAffected[0]} project-1 rows`);
            }
          }
        } catch (bfErr) {
          console.error('Submittals: FunctionId backfill error:', bfErr.message);
        }
        globalThis.__functionIdBackfillDone = true;
      }

      // Migrate: if old SubmittalStatus text column exists, populate SubmittalStatusId from it
      const oldColCheck = await pool.request().query(`
        SELECT COUNT(*) as cnt FROM sys.columns 
        WHERE object_id = OBJECT_ID('dbo.SubmittalItems') AND name = 'SubmittalStatus'
      `);
      if (oldColCheck.recordset[0].cnt > 0) {
        // Migrate rows that have text but no ID
        await pool.request().query(`
          UPDATE si SET si.SubmittalStatusId = ss.Id
          FROM dbo.SubmittalItems si
          JOIN dbo.SubmittalStatus ss ON ss.StatusName = si.SubmittalStatus
          WHERE si.SubmittalStatusId IS NULL AND si.SubmittalStatus IS NOT NULL
        `);

        // Drop the old text column and its default constraint
        const defCheck = await pool.request().query(`
          SELECT d.name AS constraint_name
          FROM sys.default_constraints d
          JOIN sys.columns c ON d.parent_object_id = c.object_id AND d.parent_column_id = c.column_id
          WHERE d.parent_object_id = OBJECT_ID('dbo.SubmittalItems') AND c.name = 'SubmittalStatus'
        `);
        for (const row of defCheck.recordset) {
          await pool.request().query(`ALTER TABLE dbo.SubmittalItems DROP CONSTRAINT [${row.constraint_name}]`);
        }
        await pool.request().query(`ALTER TABLE dbo.SubmittalItems DROP COLUMN SubmittalStatus`);
      }

      // Drop legacy ReturnStatus text column (superseded by ReturnStatusId FK)
      const retColCheck = await pool.request().query(`
        SELECT COUNT(*) as cnt FROM sys.columns
        WHERE object_id = OBJECT_ID('dbo.SubmittalItems') AND name = 'ReturnStatus'
      `);
      if (retColCheck.recordset[0].cnt > 0) {
        const retDefCheck = await pool.request().query(`
          SELECT d.name AS constraint_name
          FROM sys.default_constraints d
          JOIN sys.columns c ON d.parent_object_id = c.object_id AND d.parent_column_id = c.column_id
          WHERE d.parent_object_id = OBJECT_ID('dbo.SubmittalItems') AND c.name = 'ReturnStatus'
        `);
        for (const row of retDefCheck.recordset) {
          await pool.request().query(`ALTER TABLE dbo.SubmittalItems DROP CONSTRAINT [${row.constraint_name}]`);
        }
        await pool.request().query(`ALTER TABLE dbo.SubmittalItems DROP COLUMN ReturnStatus`);
      }
    }
  } catch (err) {
    console.error('Failed to ensure Submittals table exists:', err);
  }
}

ensureTableExists();

// GET all - filtered by projectId (hides Obsolete by default)
router.get('/', requirePermission('submittals', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const { projectId, showObsolete } = req.query;
    
    let query = `
      SELECT si.Id, si.ProjectId, si.SubmittalNumber, si.SubmittalType, si.ItemNumber,
             si.SubmittalRevision, si.Description, si.ContractSection, si.ParagraphName,
             si.ParagraphDescription, si.Priority, si.BaselineRequiredDate, si.ActualRequiredDate,
             si.SubmittedDate, si.ReviewDueDate, si.Predecessor, si.Lag, si.Remarks,
             si.CreatedBy, si.ModifiedBy, si.CreatedDate, si.ModifiedDate,
             si.DateReleased, si.ReleasedBy, si.DateRevised, si.RevisedBy,
             si.DateTransmitted, si.TransmittedBy,
             rs.StatusName AS ReturnStatus,
             si.ReturnStatusDate, si.ReturnStatusComments, si.ReturnStatusDocLink, si.ReturnStatusBy,
             si.OriginalSubmittalItemId, si.IsActive, si.SubmittalStatusId,
             si.HasVariance, si.VarianceRemarks, si.ReviewIntent, si.PdfUrl, si.TransmittalNumber,
             si.ReturnStatusId, si.FunctionId,
             fn.FunctionName,
             ss.StatusName AS SubmittalStatus,
             ss.Color AS SubmittalStatusColor,
             rs.Color AS ReturnStatusColor,
             p.ContractNumber AS ProjectContractNumber,
             p.Plant AS ProjectPlant,
             p.Customer AS ProjectCustomer,
             p.ProjectNumber AS ProjectNumber,
             p.DocumentNumberPrefix AS ProjectDocumentPrefix
      FROM dbo.SubmittalItems si
      LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
      LEFT JOIN dbo.SubmittalReturnStatus rs ON si.ReturnStatusId = rs.Id
      LEFT JOIN dbo.Functions fn ON si.FunctionId = fn.Id
      LEFT JOIN dbo.Projects p ON si.ProjectId = p.Id
    `;
    const request = pool.request();
    const conditions = [];
    
    if (projectId) {
      conditions.push('si.ProjectId = @ProjectId');
      request.input('ProjectId', sql.Int, projectId);
    }
    if (!showObsolete) {
      conditions.push('(ss.StatusName IS NULL OR ss.StatusName != \'Obsolete\')');
    }
    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }
    query += ' ORDER BY si.Id';
    
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/submittals error:', err);
    res.status(500).json({ error: 'Failed to fetch submittals' });
  }
});

// GET single
router.get('/:id', requirePermission('submittals', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT si.Id, si.ProjectId, si.SubmittalNumber, si.SubmittalType, si.ItemNumber,
               si.SubmittalRevision, si.Description, si.ContractSection, si.ParagraphName,
               si.ParagraphDescription, si.Priority, si.BaselineRequiredDate, si.ActualRequiredDate,
               si.SubmittedDate, si.ReviewDueDate, si.Predecessor, si.Lag, si.Remarks,
               si.CreatedBy, si.ModifiedBy, si.CreatedDate, si.ModifiedDate,
               si.DateReleased, si.ReleasedBy, si.DateRevised, si.RevisedBy,
               si.DateTransmitted, si.TransmittedBy,
               rs.StatusName AS ReturnStatus,
               si.ReturnStatusDate, si.ReturnStatusComments, si.ReturnStatusDocLink, si.ReturnStatusBy,
               si.OriginalSubmittalItemId, si.IsActive, si.SubmittalStatusId,
               si.HasVariance, si.VarianceRemarks, si.ReviewIntent, si.PdfUrl, si.TransmittalNumber,
               si.ReturnStatusId, si.FunctionId,
               fn.FunctionName,
               ss.StatusName AS SubmittalStatus, 
               ss.Color AS SubmittalStatusColor,
               rs.Color AS ReturnStatusColor,
               p.ContractNumber AS ProjectContractNumber,
               p.Plant AS ProjectPlant,
               p.Customer AS ProjectCustomer,
               p.ProjectNumber AS ProjectNumber,
               p.DocumentNumberPrefix AS ProjectDocumentPrefix
        FROM dbo.SubmittalItems si
        LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
        LEFT JOIN dbo.SubmittalReturnStatus rs ON si.ReturnStatusId = rs.Id
        LEFT JOIN dbo.Functions fn ON si.FunctionId = fn.Id
        LEFT JOIN dbo.Projects p ON si.ProjectId = p.Id
        WHERE si.Id = @id
      `);
    if (result.recordset.length === 0) return res.status(404).json({ error: 'Submittal not found' });
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/submittals/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch submittal' });
  }
});

// GET revision history for a submittal
router.get('/:id/revisions', requirePermission('submittals', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const item = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id, OriginalSubmittalItemId FROM dbo.SubmittalItems WHERE Id = @id');
    if (item.recordset.length === 0) return res.status(404).json({ error: 'Submittal not found' });

    const originalId = item.recordset[0].OriginalSubmittalItemId || item.recordset[0].Id;
    const result = await pool.request()
      .input('originalId', sql.Int, originalId)
      .query(`
        SELECT si.Id, si.ProjectId, si.SubmittalNumber, si.SubmittalType, si.ItemNumber,
               si.SubmittalRevision, si.Description, si.ContractSection, si.ParagraphName,
               si.ParagraphDescription, si.Priority, si.BaselineRequiredDate, si.ActualRequiredDate,
               si.SubmittedDate, si.ReviewDueDate, si.Predecessor, si.Lag, si.Remarks,
               si.CreatedBy, si.ModifiedBy, si.CreatedDate, si.ModifiedDate,
               si.DateReleased, si.ReleasedBy, si.DateRevised, si.RevisedBy,
               si.DateTransmitted, si.TransmittedBy,
               rs.StatusName AS ReturnStatus,
               si.ReturnStatusDate, si.ReturnStatusComments, si.ReturnStatusDocLink, si.ReturnStatusBy,
               si.OriginalSubmittalItemId, si.IsActive, si.SubmittalStatusId,
               si.HasVariance, si.VarianceRemarks, si.ReviewIntent, si.PdfUrl, si.TransmittalNumber,
               si.ReturnStatusId, si.FunctionId,
               fn.FunctionName,
               ss.StatusName AS SubmittalStatus, ss.Color AS SubmittalStatusColor,
               rs.Color AS ReturnStatusColor
        FROM dbo.SubmittalItems si
        LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
        LEFT JOIN dbo.SubmittalReturnStatus rs ON si.ReturnStatusId = rs.Id
        LEFT JOIN dbo.Functions fn ON si.FunctionId = fn.Id
        WHERE si.Id = @originalId OR si.OriginalSubmittalItemId = @originalId
        ORDER BY si.SubmittalRevision
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/submittals/:id/revisions error:', err);
    res.status(500).json({ error: 'Failed to fetch revisions' });
  }
});

// Helper: resolve a status name to its SubmittalStatus Id
async function resolveSubmittalStatusId(pool, statusNameOrId) {
  if (statusNameOrId == null) {
    // Default to 'Pending'
    const r = await pool.request().query(`SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Pending'`);
    return r.recordset.length > 0 ? r.recordset[0].Id : null;
  }
  // If it's already an integer ID, return it
  if (typeof statusNameOrId === 'number' || /^\d+$/.test(String(statusNameOrId))) {
    return parseInt(statusNameOrId, 10);
  }
  // Otherwise look up by name
  const r = await pool.request()
    .input('StatusName', sql.NVarChar(150), statusNameOrId)
    .query(`SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = @StatusName`);
  return r.recordset.length > 0 ? r.recordset[0].Id : null;
}

// Helper: fetch full submittal with all joined data (status names, colors, project info)
async function getFullSubmittalById(pool, id) {
  const result = await pool.request()
    .input('id', sql.Int, id)
    .query(`
      SELECT si.Id, si.ProjectId, si.SubmittalNumber, si.SubmittalType, si.ItemNumber,
             si.SubmittalRevision, si.Description, si.ContractSection, si.ParagraphName,
             si.ParagraphDescription, si.Priority, si.BaselineRequiredDate, si.ActualRequiredDate,
             si.SubmittedDate, si.ReviewDueDate, si.Predecessor, si.Lag, si.Remarks,
             si.CreatedBy, si.ModifiedBy, si.CreatedDate, si.ModifiedDate,
             si.DateReleased, si.ReleasedBy, si.DateRevised, si.RevisedBy,
             si.DateTransmitted, si.TransmittedBy,
             rs.StatusName AS ReturnStatus,
             si.ReturnStatusDate, si.ReturnStatusComments, si.ReturnStatusDocLink, si.ReturnStatusBy,
             si.OriginalSubmittalItemId, si.IsActive, si.SubmittalStatusId,
             si.HasVariance, si.VarianceRemarks, si.ReviewIntent, si.PdfUrl, si.TransmittalNumber,
             si.ReturnStatusId, si.FunctionId,
             fn.FunctionName,
             ss.StatusName AS SubmittalStatus, 
             ss.Color AS SubmittalStatusColor,
             rs.Color AS ReturnStatusColor,
             p.ContractNumber AS ProjectContractNumber,
             p.Plant AS ProjectPlant,
             p.Customer AS ProjectCustomer,
             p.ProjectNumber AS ProjectNumber,
             p.DocumentNumberPrefix AS ProjectDocumentPrefix
      FROM dbo.SubmittalItems si
      LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
      LEFT JOIN dbo.SubmittalReturnStatus rs ON si.ReturnStatusId = rs.Id
      LEFT JOIN dbo.Functions fn ON si.FunctionId = fn.Id
      LEFT JOIN dbo.Projects p ON si.ProjectId = p.Id
      WHERE si.Id = @id
    `);
  return result.recordset.length > 0 ? result.recordset[0] : null;
}

// Helper: check if submittal has changes compared to previous revision
// Returns { hasChanges: boolean, reason: string } - reason explains what changed or why identical
async function checkSubmittalHasChanges(pool, currentSubmittal) {
  const currentRevision = currentSubmittal.SubmittalRevision || 0;
  
  // Revision 0 is the original - no previous to compare
  if (currentRevision === 0) {
    return { hasChanges: true, reason: 'Original submittal' };
  }
  
  // Find the previous revision (Obsolete submittal with same number and previous revision)
  const previousRevision = currentRevision - 1;
  const previousItem = await pool.request()
    .input('submittalNumber', sql.NVarChar(50), currentSubmittal.SubmittalNumber)
    .input('projectId', sql.Int, currentSubmittal.ProjectId)
    .input('previousRevision', sql.Int, previousRevision)
    .query(`
      SELECT si.Id, si.Remarks, si.HasVariance, si.VarianceRemarks, si.ReviewIntent
      FROM dbo.SubmittalItems si
      LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
      WHERE si.SubmittalNumber = @submittalNumber
        AND si.ProjectId = @projectId
        AND si.SubmittalRevision = @previousRevision
        AND ss.StatusName = 'Obsolete'
    `);
  
  // No previous revision found - could be first revision after in-place update
  if (previousItem.recordset.length === 0) {
    return { hasChanges: true, reason: 'No previous revision to compare' };
  }
  
  const prev = previousItem.recordset[0];
  const changes = [];
  
  // Compare text fields (normalize empty/null)
  const normalizeText = (val) => (val || '').trim();
  
  if (normalizeText(currentSubmittal.Remarks) !== normalizeText(prev.Remarks)) {
    changes.push('Remarks');
  }
  if (normalizeText(currentSubmittal.ReviewIntent) !== normalizeText(prev.ReviewIntent)) {
    changes.push('Review Intent');
  }
  if (normalizeText(currentSubmittal.VarianceRemarks) !== normalizeText(prev.VarianceRemarks)) {
    changes.push('Variance Remarks');
  }
  
  // Compare boolean fields
  const currentHasVariance = currentSubmittal.HasVariance ? true : false;
  const prevHasVariance = prev.HasVariance ? true : false;
  if (currentHasVariance !== prevHasVariance) {
    changes.push('Variance Flag');
  }
  
  // Compare documents - get active (non-removed) documents for both submittals
  const currentDocs = await pool.request()
    .input('siId', sql.Int, currentSubmittal.Id)
    .query(`
      SELECT DocumentId FROM dbo.SubmittalDocuments 
      WHERE SubmittalItemId = @siId AND (IsRemoved IS NULL OR IsRemoved = 0)
      ORDER BY DocumentId
    `);
  
  const prevDocs = await pool.request()
    .input('siId', sql.Int, prev.Id)
    .query(`
      SELECT DocumentId FROM dbo.SubmittalDocuments 
      WHERE SubmittalItemId = @siId AND (IsRemoved IS NULL OR IsRemoved = 0)
      ORDER BY DocumentId
    `);
  
  const currentDocIds = currentDocs.recordset.map(d => d.DocumentId).sort((a, b) => a - b);
  const prevDocIds = prevDocs.recordset.map(d => d.DocumentId).sort((a, b) => a - b);
  
  // Check if document lists are different
  const docsIdentical = currentDocIds.length === prevDocIds.length && 
    currentDocIds.every((id, idx) => id === prevDocIds[idx]);
  
  if (!docsIdentical) {
    changes.push('Documents');
  }
  
  // Compare attachments - get attachment filenames for both submittals
  const currentAttachments = await pool.request()
    .input('siId', sql.Int, currentSubmittal.Id)
    .query(`
      SELECT FileName FROM dbo.SubmittalAttachments 
      WHERE SubmittalItemId = @siId
      ORDER BY FileName
    `);
  
  const prevAttachments = await pool.request()
    .input('siId', sql.Int, prev.Id)
    .query(`
      SELECT FileName FROM dbo.SubmittalAttachments 
      WHERE SubmittalItemId = @siId
      ORDER BY FileName
    `);
  
  const currentAttachmentNames = currentAttachments.recordset.map(a => a.FileName).sort();
  const prevAttachmentNames = prevAttachments.recordset.map(a => a.FileName).sort();
  
  // Check if attachment lists are different
  const attachmentsIdentical = currentAttachmentNames.length === prevAttachmentNames.length && 
    currentAttachmentNames.every((name, idx) => name === prevAttachmentNames[idx]);
  
  if (!attachmentsIdentical) {
    changes.push('Attachments');
  }
  
  if (changes.length > 0) {
    return { hasChanges: true, reason: `Changed: ${changes.join(', ')}` };
  }
  
  return { 
    hasChanges: false, 
    reason: 'This submittal is identical to the previous revision. No changes have been made to documents, attachments, remarks, variance, or review intent.'
  };
}

// POST create
router.post('/', requirePermission('submittals', 'create'), async (req, res) => {
  try {
    const {
      ProjectId, SubmittalType, ItemNumber, SubmittalRevision,
      SubmittalStatusId, Description, ContractSection, ParagraphName, ParagraphDescription,
      Priority, BaselineRequiredDate, ActualRequiredDate, SubmittedDate, ReviewDueDate,
      Predecessor, Lag, Remarks, ReviewIntent, HasVariance, VarianceRemarks, TransmittalNumber,
      FunctionId
    } = req.body;
    const username = getUsername(req);

    if (!ProjectId) return res.status(400).json({ error: 'ProjectId is required' });
    if (!ContractSection) return res.status(400).json({ error: 'Contract Section is required' });
    if (!ParagraphName) return res.status(400).json({ error: 'Paragraph is required' });
    if (!ReviewIntent) return res.status(400).json({ error: 'Review Intent is required' });

    const pool = await getPool();

    // Auto-generate SubmittalNumber as SUB-001, SUB-002, etc.
    const maxNumResult = await pool.request()
      .input('ProjectId', sql.Int, ProjectId)
      .query(`
        SELECT MAX(
          CASE 
            WHEN SubmittalNumber LIKE 'SUB-%' AND ISNUMERIC(SUBSTRING(SubmittalNumber, 5, LEN(SubmittalNumber)-4)) = 1
            THEN CAST(SUBSTRING(SubmittalNumber, 5, LEN(SubmittalNumber)-4) AS INT)
            ELSE 0
          END
        ) AS MaxNum
        FROM dbo.SubmittalItems
        WHERE ProjectId = @ProjectId
      `);
    const maxNum = maxNumResult.recordset[0]?.MaxNum || 0;
    const nextNum = maxNum + 1;
    const generatedSubmittalNumber = 'SUB-' + String(nextNum).padStart(3, '0');

    // Resolve status from SubmittalStatusId, default to Pending
    const resolvedStatusId = await resolveSubmittalStatusId(pool, SubmittalStatusId || null);

    // Get "Pending" return status ID
    const pendingReturnStatusLookup = await pool.request()
      .input('ProjectId', sql.Int, ProjectId)
      .query(`SELECT Id FROM dbo.SubmittalReturnStatus WHERE StatusName = 'Pending' AND ProjectId = @ProjectId`);
    const pendingReturnStatusId = pendingReturnStatusLookup.recordset.length > 0 ? pendingReturnStatusLookup.recordset[0].Id : null;

    const normBaselineReq = toWeekdayDate(BaselineRequiredDate);
    const normActualReq = toWeekdayDate(ActualRequiredDate);

    const result = await pool.request()
      .input('ProjectId', sql.Int, ProjectId)
      .input('SubmittalNumber', sql.NVarChar(50), generatedSubmittalNumber)
      .input('SubmittalType', sql.NVarChar(200), SubmittalType || '')
      .input('ItemNumber', sql.NVarChar(50), ItemNumber || '')
      .input('SubmittalRevision', sql.Int, SubmittalRevision || 0)
      .input('SubmittalStatusId', sql.Int, resolvedStatusId)
      .input('Description', sql.NVarChar(sql.MAX), Description || '')
      .input('ContractSection', sql.NVarChar(250), ContractSection || '')
      .input('ParagraphName', sql.NVarChar(100), ParagraphName || '')
      .input('ParagraphDescription', sql.NVarChar(sql.MAX), ParagraphDescription || '')
      .input('Priority', sql.NVarChar(50), Priority || '')
      .input('BaselineRequiredDate', sql.Date, normBaselineReq != null ? normBaselineReq : (BaselineRequiredDate || null))
      .input('ActualRequiredDate', sql.Date, normActualReq != null ? normActualReq : (ActualRequiredDate || null))
      .input('SubmittedDate', sql.Date, SubmittedDate || null)
      .input('ReviewDueDate', sql.Date, ReviewDueDate || null)
      .input('Predecessor', sql.NVarChar(100), Predecessor || '')
      .input('Lag', sql.NVarChar(50), Lag || '')
      .input('Remarks', sql.NVarChar(sql.MAX), Remarks || '')
      .input('ReviewIntent', sql.NVarChar(100), ReviewIntent || '')
      .input('HasVariance', sql.Bit, HasVariance || false)
      .input('VarianceRemarks', sql.NVarChar(sql.MAX), VarianceRemarks || '')
      .input('TransmittalNumber', sql.NVarChar(100), TransmittalNumber || '')
      .input('ReturnStatusId', sql.Int, pendingReturnStatusId)
      .input('FunctionId', sql.Int, FunctionId || null)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.SubmittalItems 
        (ProjectId, SubmittalNumber, SubmittalType, ItemNumber, SubmittalRevision, SubmittalStatusId,
         Description, ContractSection, ParagraphName, ParagraphDescription, Priority,
         BaselineRequiredDate, ActualRequiredDate, SubmittedDate, ReviewDueDate,
         Predecessor, Lag, Remarks, ReviewIntent, HasVariance, VarianceRemarks, TransmittalNumber, ReturnStatusId, FunctionId, IsActive, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES 
        (@ProjectId, @SubmittalNumber, @SubmittalType, @ItemNumber, @SubmittalRevision, @SubmittalStatusId,
         @Description, @ContractSection, @ParagraphName, @ParagraphDescription, @Priority,
         @BaselineRequiredDate, @ActualRequiredDate, @SubmittedDate, @ReviewDueDate,
         @Predecessor, @Lag, @Remarks, @ReviewIntent, @HasVariance, @VarianceRemarks, @TransmittalNumber, @ReturnStatusId, @FunctionId, 1, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/submittals error:', err);
    res.status(500).json({ error: 'Failed to create submittal' });
  }
});

// Helper: get SubmittalStatus Id by StatusName (e.g. Transmitted)
async function getSubmittalStatusIdByName(pool, statusName) {
  const r = await pool.request()
    .input('StatusName', sql.NVarChar(150), statusName)
    .query('SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = @StatusName');
  return r.recordset.length > 0 ? r.recordset[0].Id : null;
}

// PUT update
router.put('/:id', requirePermission('submittals', 'edit'), async (req, res) => {
  try {
    let {
      ProjectId, SubmittalNumber, SubmittalType, ItemNumber, SubmittalRevision,
      SubmittalStatusId, Description, ContractSection, ParagraphName, ParagraphDescription,
      Priority, BaselineRequiredDate, ActualRequiredDate, SubmittedDate, ReviewDueDate,
      Predecessor, Lag, Remarks, HasVariance, VarianceRemarks, ReviewIntent, TransmittalNumber,
      ReturnStatusId, ReturnStatusDate, ReturnStatusBy, ReturnStatusComments, FunctionId
    } = req.body;
    const username = getUsername(req);

    const pool = await getPool();

    // Fetch current row with status name for Section I lock when not Pending
    const currentRow = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT si.ProjectId, si.SubmittalNumber, si.SubmittalType, si.ItemNumber, si.SubmittalRevision,
               si.SubmittalStatusId, si.Description, si.ContractSection, si.ParagraphName, si.ParagraphDescription,
               si.Priority, si.BaselineRequiredDate, si.ActualRequiredDate, si.SubmittedDate, si.ReviewDueDate,
               si.Predecessor, si.Lag, si.Remarks, si.HasVariance, si.VarianceRemarks, si.ReviewIntent, si.TransmittalNumber,
               si.ReturnStatusId, si.ReturnStatusDate, si.ReturnStatusBy, si.ReturnStatusComments, si.FunctionId,
               ss.StatusName AS SubmittalStatus
        FROM dbo.SubmittalItems si
        LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
        WHERE si.Id = @id
      `);
    if (currentRow.recordset.length === 0) return res.status(404).json({ error: 'Submittal not found' });
    const current = currentRow.recordset[0];
    const isSectionILocked = current.SubmittalStatus && current.SubmittalStatus !== 'Pending';

    const normBaselineReq = toWeekdayDate(BaselineRequiredDate);
    const normActualReq = toWeekdayDate(ActualRequiredDate);
    if (normBaselineReq != null) BaselineRequiredDate = normBaselineReq;
    if (normActualReq != null) ActualRequiredDate = normActualReq;

    if (isSectionILocked) {
      // When Released/Transmitted/Obsolete: only Remarks, HasVariance, VarianceRemarks (and return fields) may change
      ProjectId = current.ProjectId;
      SubmittalNumber = current.SubmittalNumber;
      SubmittalType = current.SubmittalType;
      ItemNumber = current.ItemNumber;
      SubmittalRevision = current.SubmittalRevision;
      Description = current.Description;
      ContractSection = current.ContractSection;
      ParagraphName = current.ParagraphName;
      ParagraphDescription = current.ParagraphDescription;
      Priority = current.Priority;
      BaselineRequiredDate = current.BaselineRequiredDate;
      ActualRequiredDate = current.ActualRequiredDate;
      SubmittedDate = current.SubmittedDate;
      ReviewDueDate = current.ReviewDueDate;
      Predecessor = current.Predecessor;
      Lag = current.Lag;
      ReviewIntent = current.ReviewIntent;
      TransmittalNumber = current.TransmittalNumber;
      FunctionId = current.FunctionId;
    } else {
      if (!ReviewIntent) return res.status(400).json({ error: 'Review Intent is required' });
    }

    const transmittedStatusId = await getSubmittalStatusIdByName(pool, 'Transmitted');
    if (transmittedStatusId == null) return res.status(500).json({ error: 'Transmitted status not found in SubmittalStatus.' });
    const maySetReturnStatus = current.SubmittalStatusId === transmittedStatusId;
    const resolvedReturnStatusId = maySetReturnStatus ? (ReturnStatusId ?? current.ReturnStatusId) : current.ReturnStatusId;
    const returnStatusDate = maySetReturnStatus ? (ReturnStatusDate ?? current.ReturnStatusDate) : current.ReturnStatusDate;
    const returnStatusBy = maySetReturnStatus ? (ReturnStatusBy ?? current.ReturnStatusBy) : current.ReturnStatusBy;
    const returnStatusComments = maySetReturnStatus ? (ReturnStatusComments ?? current.ReturnStatusComments) : current.ReturnStatusComments;

    const resolvedStatusId = await resolveSubmittalStatusId(pool, SubmittalStatusId || null);

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ProjectId', sql.Int, ProjectId)
      .input('SubmittalNumber', sql.NVarChar(50), SubmittalNumber || '')
      .input('SubmittalType', sql.NVarChar(200), SubmittalType || '')
      .input('ItemNumber', sql.NVarChar(50), ItemNumber || '')
      .input('SubmittalRevision', sql.Int, SubmittalRevision != null ? SubmittalRevision : 0)
      .input('SubmittalStatusId', sql.Int, resolvedStatusId)
      .input('Description', sql.NVarChar(sql.MAX), Description || '')
      .input('ContractSection', sql.NVarChar(250), ContractSection || '')
      .input('ParagraphName', sql.NVarChar(100), ParagraphName || '')
      .input('ParagraphDescription', sql.NVarChar(sql.MAX), ParagraphDescription || '')
      .input('Priority', sql.NVarChar(50), Priority || '')
      .input('BaselineRequiredDate', sql.Date, BaselineRequiredDate || null)
      .input('ActualRequiredDate', sql.Date, ActualRequiredDate || null)
      .input('SubmittedDate', sql.Date, SubmittedDate || null)
      .input('ReviewDueDate', sql.Date, ReviewDueDate || null)
      .input('Predecessor', sql.NVarChar(100), Predecessor || '')
      .input('Lag', sql.NVarChar(50), Lag || '')
      .input('Remarks', sql.NVarChar(sql.MAX), Remarks || '')
      .input('HasVariance', sql.Bit, HasVariance || false)
      .input('VarianceRemarks', sql.NVarChar(sql.MAX), VarianceRemarks || '')
      .input('ReviewIntent', sql.NVarChar(50), ReviewIntent || '')
      .input('TransmittalNumber', sql.NVarChar(100), TransmittalNumber || '')
      .input('ReturnStatusId', sql.Int, resolvedReturnStatusId)
      .input('ReturnStatusDate', sql.DateTime, returnStatusDate || null)
      .input('ReturnStatusBy', sql.NVarChar(100), returnStatusBy || '')
      .input('ReturnStatusComments', sql.NVarChar(sql.MAX), returnStatusComments || '')
      .input('FunctionId', sql.Int, FunctionId || null)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.SubmittalItems
        SET ProjectId = @ProjectId, SubmittalNumber = @SubmittalNumber, SubmittalType = @SubmittalType,
            ItemNumber = @ItemNumber, SubmittalRevision = @SubmittalRevision, SubmittalStatusId = @SubmittalStatusId,
            Description = @Description, ContractSection = @ContractSection, ParagraphName = @ParagraphName,
            ParagraphDescription = @ParagraphDescription, Priority = @Priority,
            BaselineRequiredDate = @BaselineRequiredDate, ActualRequiredDate = @ActualRequiredDate,
            SubmittedDate = @SubmittedDate, ReviewDueDate = @ReviewDueDate,
            Predecessor = @Predecessor, Lag = @Lag, Remarks = @Remarks,
            HasVariance = @HasVariance, VarianceRemarks = @VarianceRemarks,
            ReviewIntent = @ReviewIntent, TransmittalNumber = @TransmittalNumber,
            ReturnStatusId = @ReturnStatusId, ReturnStatusDate = @ReturnStatusDate,
            ReturnStatusBy = @ReturnStatusBy, ReturnStatusComments = @ReturnStatusComments,
            FunctionId = @FunctionId,
            ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        WHERE Id = @id
      `);

    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: 'Submittal not found' });
    
    // Fetch the full updated record with all joined data
    const fullRecord = await getFullSubmittalById(pool, req.params.id);
    res.json(fullRecord);
  } catch (err) {
    console.error('PUT /api/submittals/:id error:', err);
    res.status(500).json({ error: 'Failed to update submittal' });
  }
});

// PATCH - update specific fields (used by toolbar buttons like Release, Revise, Transmit)
router.patch('/:id', requirePermission('submittals', 'edit'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    const fields = req.body;

    // Fetch current item with its status name
    const currentItem = await pool.request()
      .input('checkId', sql.Int, req.params.id)
      .query(`
        SELECT si.*, ss.StatusName AS SubmittalStatus
        FROM dbo.SubmittalItems si
        LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
        WHERE si.Id = @checkId
      `);
    if (currentItem.recordset.length === 0) return res.status(404).json({ error: 'Submittal not found' });
    const currentStatus = currentItem.recordset[0].SubmittalStatus;

    // Resolve the target status name (from either SubmittalStatus string or SubmittalStatusId)
    let targetStatusName = fields.SubmittalStatus;
    let targetStatusId = fields.SubmittalStatusId;
    if (targetStatusId && !targetStatusName) {
      const lookup = await pool.request()
        .input('sid', sql.Int, targetStatusId)
        .query('SELECT StatusName FROM dbo.SubmittalStatus WHERE Id = @sid');
      if (lookup.recordset.length > 0) targetStatusName = lookup.recordset[0].StatusName;
    }
    if (targetStatusName && !targetStatusId) {
      targetStatusId = await resolveSubmittalStatusId(pool, targetStatusName);
    }

    // Validate status transitions
    if (targetStatusName !== undefined) {
      if (targetStatusName === 'Released' && currentStatus === 'Transmitted') {
        return res.status(400).json({ error: 'Cannot release a transmitted submittal. Please revise it first.' });
      }
      if (targetStatusName === 'Transmitted' && currentStatus === 'Transmitted') {
        return res.status(400).json({ error: 'This submittal has already been transmitted.' });
      }

      // Validate: submittal cannot be Released without Baseline Required Date
      if (targetStatusName === 'Released') {
        const si = currentItem.recordset[0];
        if (si.BaselineRequiredDate == null || si.BaselineRequiredDate === '') {
          return res.status(400).json({ error: 'Submittal cannot be released without a Baseline Required Date.' });
        }
      }

      // Validate: all documents must be Released before submittal can be Released or Transmitted
      if (targetStatusName === 'Released' || targetStatusName === 'Transmitted') {
        const docsCheck = await pool.request()
          .input('siId', sql.Int, req.params.id)
          .query(`
            SELECT d.DocNumber, d.RevInternal, ds.StatusName AS DocumentStatus
            FROM dbo.SubmittalDocuments sd
            JOIN dbo.Documents d ON sd.DocumentId = d.Id
            LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
            WHERE sd.SubmittalItemId = @siId AND (sd.IsRemoved IS NULL OR sd.IsRemoved = 0)
          `);
        const nonReleased = docsCheck.recordset.filter(d => d.DocumentStatus !== 'Released');
        if (nonReleased.length > 0) {
          const docList = nonReleased.map(d => `${d.DocNumber} Rev ${d.RevInternal} (${d.DocumentStatus || 'Unknown'})`).join(', ');
          return res.status(400).json({
            error: `Cannot ${targetStatusName === 'Released' ? 'release' : 'transmit'} submittal: the following documents are not Released: ${docList}`
          });
        }
        if (docsCheck.recordset.length === 0) {
          return res.status(400).json({ error: `Cannot ${targetStatusName === 'Released' ? 'release' : 'transmit'} submittal: no documents are assigned.` });
        }
        
        // Check if submittal has changes compared to previous revision (unless user confirmed)
        const skipIdenticalCheck = req.body.confirmIdentical === true;
        if (!skipIdenticalCheck) {
          const currentSubmittal = await getFullSubmittalById(pool, req.params.id);
          const changeCheck = await checkSubmittalHasChanges(pool, currentSubmittal);
          if (!changeCheck.hasChanges) {
            // Return a warning that requires confirmation, not an error
            return res.status(200).json({ 
              requiresConfirmation: true,
              isIdenticalWarning: true,
              message: changeCheck.reason
            });
          }
        }
      }
    }

    // Validate revise: only allowed if status is Released or Transmitted
    if (fields.SubmittalRevision !== undefined && targetStatusName === 'Pending') {
      if (currentStatus !== 'Released' && currentStatus !== 'Transmitted') {
        return res.status(400).json({ error: 'Revise is only allowed when the submittal status is Released or Transmitted.' });
      }
    }

    let setClauses = ['ModifiedBy = @ModifiedBy', 'ModifiedDate = GETDATE()'];
    const request = pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ModifiedBy', sql.NVarChar(100), username);

    if (targetStatusId !== undefined && targetStatusId !== null) {
      setClauses.push('SubmittalStatusId = @SubmittalStatusId');
      request.input('SubmittalStatusId', sql.Int, targetStatusId);

      if (targetStatusName === 'Released') {
        setClauses.push('DateReleased = GETDATE()');
        setClauses.push('ReleasedBy = @ReleasedBy');
        request.input('ReleasedBy', sql.NVarChar(100), username);
      } else if (targetStatusName === 'Transmitted') {
        setClauses.push('DateTransmitted = GETDATE()');
        setClauses.push('TransmittedBy = @TransmittedBy');
        request.input('TransmittedBy', sql.NVarChar(100), username);
      }
    }
    if (fields.SubmittalRevision !== undefined) {
      setClauses.push('SubmittalRevision = @SubmittalRevision');
      request.input('SubmittalRevision', sql.Int, fields.SubmittalRevision);
      setClauses.push('DateRevised = GETDATE()');
      setClauses.push('RevisedBy = @RevisedBy');
      request.input('RevisedBy', sql.NVarChar(100), username);
    }
    // Return status may only be set when current submittal status is Transmitted (by Id)
    const transmittedStatusId = await getSubmittalStatusIdByName(pool, 'Transmitted');
    const currentSubmittalStatusId = currentItem.recordset[0].SubmittalStatusId;
    const maySetReturnStatus = transmittedStatusId != null && currentSubmittalStatusId === transmittedStatusId;

    if (fields.ReturnStatusId !== undefined || fields.ReturnStatusComments !== undefined || fields.ReturnStatusDocLink !== undefined) {
      if (!maySetReturnStatus) {
        return res.status(400).json({ error: 'Return status can only be set when submittal status is Transmitted.' });
      }
    }
    if (fields.ReturnStatusId !== undefined) {
      setClauses.push('ReturnStatusId = @ReturnStatusId');
      request.input('ReturnStatusId', sql.Int, fields.ReturnStatusId);
      setClauses.push('ReturnStatusDate = @ReturnStatusDate');
      request.input('ReturnStatusDate', sql.DateTime, fields.ReturnStatusDate ? new Date(fields.ReturnStatusDate) : new Date());
      setClauses.push('ReturnStatusBy = @ReturnStatusBy');
      request.input('ReturnStatusBy', sql.NVarChar(100), username);
    }
    if (fields.ReturnStatusComments !== undefined) {
      if (!maySetReturnStatus) return res.status(400).json({ error: 'Return status can only be set when submittal status is Transmitted.' });
      setClauses.push('ReturnStatusComments = @ReturnStatusComments');
      request.input('ReturnStatusComments', sql.NVarChar(sql.MAX), fields.ReturnStatusComments || '');
    }
    if (fields.ReturnStatusDocLink !== undefined) {
      if (!maySetReturnStatus) return res.status(400).json({ error: 'Return status can only be set when submittal status is Transmitted.' });
      setClauses.push('ReturnStatusDocLink = @ReturnStatusDocLink');
      request.input('ReturnStatusDocLink', sql.NVarChar(500), fields.ReturnStatusDocLink);
    }

    const result = await request.query(`
      UPDATE dbo.SubmittalItems SET ${setClauses.join(', ')} WHERE Id = @id
    `);
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: 'Submittal not found' });
    
    // Fetch the full updated record with all joined data
    const fullRecord = await getFullSubmittalById(pool, req.params.id);
    res.json(fullRecord);
  } catch (err) {
    console.error('PATCH /api/submittals/:id error:', err);
    res.status(500).json({ error: 'Failed to patch submittal' });
  }
});

// POST - Transmit a submittal
router.post('/:id/transmit', requirePermission('submittals', 'edit'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    const { TransmittalNumber } = req.body;

    if (!TransmittalNumber || !TransmittalNumber.trim()) {
      return res.status(400).json({ error: 'Transmittal Number is required' });
    }

    // 1. Fetch the current submittal with its status
    const currentItem = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT si.*, ss.StatusName AS SubmittalStatus
        FROM dbo.SubmittalItems si
        LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
        WHERE si.Id = @id
      `);
    if (currentItem.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal not found' });
    }
    const si = currentItem.recordset[0];
    const currentStatus = si.SubmittalStatus;

    if (currentStatus === 'Transmitted') {
      return res.status(400).json({ error: 'This submittal has already been transmitted.' });
    }

    if (currentStatus !== 'Released') {
      return res.status(400).json({ error: 'Submittal must be in "Released" status before it can be transmitted.' });
    }

    // 2. Validate: all documents must be Released before transmitting
    const docsCheck = await pool.request()
      .input('siId', sql.Int, req.params.id)
      .query(`
        SELECT d.DocNumber, d.RevInternal, ds.StatusName AS DocumentStatus
        FROM dbo.SubmittalDocuments sd
        JOIN dbo.Documents d ON sd.DocumentId = d.Id
        LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
        WHERE sd.SubmittalItemId = @siId AND (sd.IsRemoved IS NULL OR sd.IsRemoved = 0)
      `);
    const nonReleased = docsCheck.recordset.filter(d => d.DocumentStatus !== 'Released');
    if (nonReleased.length > 0) {
      const docList = nonReleased.map(d => `${d.DocNumber} Rev ${d.RevInternal} (${d.DocumentStatus || 'Unknown'})`).join(', ');
      return res.status(400).json({ error: `Cannot transmit: the following documents are not Released: ${docList}` });
    }
    if (docsCheck.recordset.length === 0) {
      return res.status(400).json({ error: 'Cannot transmit submittal: no documents are assigned.' });
    }

    // 3. Check if submittal has changes compared to previous revision (unless user confirmed)
    const skipIdenticalCheck = req.body.confirmIdentical === true;
    if (!skipIdenticalCheck) {
      const currentSubmittal = await getFullSubmittalById(pool, req.params.id);
      const changeCheck = await checkSubmittalHasChanges(pool, currentSubmittal);
      if (!changeCheck.hasChanges) {
        // Return a warning that requires confirmation, not an error
        return res.status(200).json({ 
          requiresConfirmation: true,
          isIdenticalWarning: true,
          message: changeCheck.reason
        });
      }
    }

    // 4. Get the project's ReviewTime to calculate ReviewDueDate
    const projectResult = await pool.request()
      .input('projectId', sql.Int, si.ProjectId)
      .query(`SELECT ReviewTime FROM dbo.Projects WHERE Id = @projectId`);
    const reviewDays = projectResult.recordset.length > 0 ? (projectResult.recordset[0].ReviewTime || 14) : 14;

    // 5. Get Transmitted status ID
    const transmittedStatusLookup = await pool.request()
      .query(`SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Transmitted'`);
    const transmittedStatusId = transmittedStatusLookup.recordset.length > 0 ? transmittedStatusLookup.recordset[0].Id : null;

    // 6. Update the submittal with transmittal info
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('TransmittalNumber', sql.NVarChar(100), TransmittalNumber.trim())
      .input('SubmittalStatusId', sql.Int, transmittedStatusId)
      .input('TransmittedBy', sql.NVarChar(100), username)
      .input('ReviewDays', sql.Int, reviewDays)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.SubmittalItems
        SET TransmittalNumber = @TransmittalNumber,
            SubmittalStatusId = @SubmittalStatusId,
            DateTransmitted = GETDATE(),
            TransmittedBy = @TransmittedBy,
            ReviewDueDate = DATEADD(DAY, @ReviewDays, GETDATE()),
            ModifiedBy = @ModifiedBy,
            ModifiedDate = GETDATE()
        WHERE Id = @id
      `);

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Submittal not found' });
    }

    // NOTE: IsRemoved records are intentionally KEPT - needed for revision history and PDF display

    // Fetch the full updated record with all joined data
    const fullRecord = await getFullSubmittalById(pool, req.params.id);
    res.json(fullRecord);
  } catch (err) {
    console.error('POST /api/submittals/:id/transmit error:', err);
    res.status(500).json({ error: 'Failed to transmit submittal' });
  }
});

// POST - Revise a submittal (handles both Released and Transmitted)
router.post('/:id/revise', requirePermission('submittals', 'edit'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();

    // Parse revision options from request body
    const { 
      copyRemarks = false, 
      copyVariance = true, 
      copyVarianceRemarks = true, 
      copyReviewIntent = true 
    } = req.body || {};

    // 1. Fetch the current submittal with its status
    const currentItem = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT si.*, ss.StatusName AS SubmittalStatus, rs.StatusName AS ReturnStatusName
        FROM dbo.SubmittalItems si
        LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
        LEFT JOIN dbo.SubmittalReturnStatus rs ON si.ReturnStatusId = rs.Id
        WHERE si.Id = @id
      `);
    if (currentItem.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal not found' });
    }
    const si = currentItem.recordset[0];
    const currentStatus = si.SubmittalStatus;
    const returnStatus = si.ReturnStatusName;

    if (currentStatus !== 'Released' && currentStatus !== 'Transmitted') {
      return res.status(400).json({ error: 'Revise is only allowed when the submittal status is "Released" or "Transmitted".' });
    }

    // Only check return status for Transmitted submittals (they were sent out for review)
    if (currentStatus === 'Transmitted' && returnStatus === 'Pending') {
      return res.status(400).json({ error: 'Cannot revise transmitted submittal while return status is "Pending". A return status must be assigned first.' });
    }

    const pendingStatusLookup = await pool.request()
      .query(`SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Pending'`);
    const pendingStatusId = pendingStatusLookup.recordset.length > 0 ? pendingStatusLookup.recordset[0].Id : null;
    const newRevision = (si.SubmittalRevision || 0) + 1;

    // Get "Pending" return status ID for revisions
    const pendingReturnStatusLookup = await pool.request()
      .input('ProjectId', sql.Int, si.ProjectId)
      .query(`SELECT Id FROM dbo.SubmittalReturnStatus WHERE StatusName = 'Pending' AND ProjectId = @ProjectId`);
    const pendingReturnStatusId = pendingReturnStatusLookup.recordset.length > 0 ? pendingReturnStatusLookup.recordset[0].Id : null;

    // Determine values based on revision options
    const newRemarks = copyRemarks ? (si.Remarks || '') : '';
    const newHasVariance = copyVariance ? (si.HasVariance || false) : false;
    const newVarianceRemarks = (copyVariance && copyVarianceRemarks) ? (si.VarianceRemarks || '') : '';
    const newReviewIntent = copyReviewIntent ? (si.ReviewIntent || '') : '';

    if (currentStatus === 'Released') {
      // --- Released: update in place (increment revision, set to Pending, reset ReturnStatus) ---
      // Also apply revision options
      const result = await pool.request()
        .input('id', sql.Int, si.Id)
        .input('SubmittalRevision', sql.Int, newRevision)
        .input('SubmittalStatusId', sql.Int, pendingStatusId)
        .input('ReturnStatusId', sql.Int, pendingReturnStatusId)
        .input('Remarks', sql.NVarChar(sql.MAX), newRemarks)
        .input('HasVariance', sql.Bit, newHasVariance)
        .input('VarianceRemarks', sql.NVarChar(sql.MAX), newVarianceRemarks)
        .input('ReviewIntent', sql.NVarChar(100), newReviewIntent)
        .input('ModifiedBy', sql.NVarChar(100), username)
        .input('RevisedBy', sql.NVarChar(100), username)
        .query(`
          UPDATE dbo.SubmittalItems
          SET SubmittalRevision = @SubmittalRevision,
              SubmittalStatusId = @SubmittalStatusId,
              ReturnStatusId = @ReturnStatusId,
              Remarks = @Remarks,
              HasVariance = @HasVariance,
              VarianceRemarks = @VarianceRemarks,
              ReviewIntent = @ReviewIntent,
              ReturnStatusDate = NULL,
              ReturnStatusBy = NULL,
              ReturnStatusComments = NULL,
              ReturnStatusDocLink = NULL,
              DateRevised = GETDATE(),
              RevisedBy = @RevisedBy,
              ModifiedBy = @ModifiedBy,
              ModifiedDate = GETDATE()
          WHERE Id = @id
        `);
      
      // Fetch the full updated record with all joined data
      const fullRecord = await getFullSubmittalById(pool, si.Id);
      return res.json({
        type: 'in_place',
        submittalItem: fullRecord,
        newRevision
      });

    } else {
      // --- Transmitted: create a new submittal revision and carry documents ---
      const origSubmittalId = si.OriginalSubmittalItemId || si.Id;

      // Look up Obsolete status ID
      const obsoleteStatusLookup = await pool.request()
        .query(`SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Obsolete'`);
      const obsoleteStatusId = obsoleteStatusLookup.recordset.length > 0 ? obsoleteStatusLookup.recordset[0].Id : null;

      // Mark old submittal as Obsolete
      await pool.request()
        .input('id', sql.Int, si.Id)
        .input('ObsoleteStatusId', sql.Int, obsoleteStatusId)
        .input('ModifiedBy', sql.NVarChar(100), username)
        .query(`UPDATE dbo.SubmittalItems SET SubmittalStatusId = @ObsoleteStatusId, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @id`);

      // Create new submittal revision with ReturnStatusId = Pending
      // Apply revision options for which fields to carry over
      const newSi = await pool.request()
        .input('ProjectId', sql.Int, si.ProjectId)
        .input('SubmittalNumber', sql.NVarChar(50), si.SubmittalNumber)
        .input('SubmittalType', sql.NVarChar(200), si.SubmittalType)
        .input('ItemNumber', sql.NVarChar(50), si.ItemNumber)
        .input('SubmittalRevision', sql.Int, newRevision)
        .input('SubmittalStatusId', sql.Int, pendingStatusId)
        .input('ReturnStatusId', sql.Int, pendingReturnStatusId)
        .input('Description', sql.NVarChar(sql.MAX), si.Description || '')
        .input('ContractSection', sql.NVarChar(250), si.ContractSection)
        .input('ParagraphName', sql.NVarChar(100), si.ParagraphName)
        .input('ParagraphDescription', sql.NVarChar(sql.MAX), si.ParagraphDescription || '')
        .input('Priority', sql.NVarChar(50), si.Priority)
        .input('BaselineRequiredDate', sql.Date, si.BaselineRequiredDate)
        .input('ActualRequiredDate', sql.Date, si.ActualRequiredDate)
        .input('Predecessor', sql.NVarChar(100), si.Predecessor)
        .input('Lag', sql.NVarChar(50), si.Lag)
        .input('Remarks', sql.NVarChar(sql.MAX), newRemarks)
        .input('HasVariance', sql.Bit, newHasVariance)
        .input('VarianceRemarks', sql.NVarChar(sql.MAX), newVarianceRemarks)
        .input('ReviewIntent', sql.NVarChar(100), newReviewIntent)
        .input('FunctionId', sql.Int, si.FunctionId || null)
        .input('OriginalSubmittalItemId', sql.Int, origSubmittalId)
        .input('CreatedBy', sql.NVarChar(100), username)
        .input('RevisedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.SubmittalItems (ProjectId, SubmittalNumber, SubmittalType, ItemNumber,
            SubmittalRevision, SubmittalStatusId, ReturnStatusId, Description, ContractSection, ParagraphName, ParagraphDescription,
            Priority, BaselineRequiredDate, ActualRequiredDate, Predecessor, Lag, Remarks,
            HasVariance, VarianceRemarks, ReviewIntent, FunctionId,
            OriginalSubmittalItemId, IsActive, DateRevised, RevisedBy, CreatedBy, ModifiedBy)
          OUTPUT INSERTED.*
          VALUES (@ProjectId, @SubmittalNumber, @SubmittalType, @ItemNumber,
            @SubmittalRevision, @SubmittalStatusId, @ReturnStatusId, @Description, @ContractSection, @ParagraphName, @ParagraphDescription,
            @Priority, @BaselineRequiredDate, @ActualRequiredDate, @Predecessor, @Lag, @Remarks,
            @HasVariance, @VarianceRemarks, @ReviewIntent, @FunctionId,
            @OriginalSubmittalItemId, 1, GETDATE(), @RevisedBy, @CreatedBy, @CreatedBy)
        `);
      const newSubmittalId = newSi.recordset[0].Id;

      // Get all document links from the old submittal (exclude removed documents - they don't carry to new revision)
      const allLinks = await pool.request()
        .input('siId', sql.Int, si.Id)
        .query('SELECT * FROM dbo.SubmittalDocuments WHERE SubmittalItemId = @siId AND (IsRemoved = 0 OR IsRemoved IS NULL)');

      let carriedCount = 0;
      for (const oldLink of allLinks.recordset) {
        // Find the most current revision of this document
        // OriginalDocumentId links revisions together; if null, the doc IS the original
        const docLookup = await pool.request()
          .input('docId', sql.Int, oldLink.DocumentId)
          .query('SELECT Id, OriginalDocumentId FROM dbo.Documents WHERE Id = @docId');

        let mostCurrentDocId = oldLink.DocumentId;
        if (docLookup.recordset.length > 0) {
          const docRec = docLookup.recordset[0];
          const originalDocId = docRec.OriginalDocumentId || docRec.Id;

          // Find latest non-Obsolete, non-Cancelled revision
          const latestRev = await pool.request()
            .input('originalDocId', sql.Int, originalDocId)
            .query(`
              SELECT TOP 1 d.Id
              FROM dbo.Documents d
              LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
              WHERE (d.Id = @originalDocId OR d.OriginalDocumentId = @originalDocId)
                AND (ds.StatusName IS NULL OR ds.StatusName NOT IN ('Obsolete', 'Cancelled'))
              ORDER BY d.Id DESC
            `);
          if (latestRev.recordset.length > 0) {
            mostCurrentDocId = latestRev.recordset[0].Id;
          }
        }

        // Link the most current revision to the new submittal
        await pool.request()
          .input('SubmittalItemId', sql.Int, newSubmittalId)
          .input('DocumentId', sql.Int, mostCurrentDocId)
          .input('IsRevised', sql.Bit, mostCurrentDocId !== oldLink.DocumentId ? 1 : 0)
          .input('CarriedForward', sql.Bit, 1)
          .input('ReplacedDocumentId', sql.Int, mostCurrentDocId !== oldLink.DocumentId ? oldLink.DocumentId : null)
          .input('PreviousSubmittalStatus', sql.NVarChar(100), currentStatus)
          .input('AddedBy', sql.NVarChar(100), username)
          .query(`INSERT INTO dbo.SubmittalDocuments (SubmittalItemId, DocumentId, IsRevised, CarriedForward, ReplacedDocumentId, PreviousSubmittalStatus, AddedBy)
                  VALUES (@SubmittalItemId, @DocumentId, @IsRevised, @CarriedForward, @ReplacedDocumentId, @PreviousSubmittalStatus, @AddedBy)`);
        carriedCount++;
      }

      // Fetch the full new record with all joined data
      const fullRecord = await getFullSubmittalById(pool, newSubmittalId);
      return res.json({
        type: 'new_revision',
        submittalItem: fullRecord,
        oldSubmittalId: si.Id,
        newSubmittalId,
        newRevision,
        documentsCarried: carriedCount
      });
    }
  } catch (err) {
    console.error('POST /api/submittals/:id/revise error:', err);
    res.status(500).json({ error: 'Failed to revise submittal' });
  }
});

// GET cancel revision info - check if cancel is possible and what will be impacted
router.get('/:id/cancel-revision-info', requirePermission('submittals', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    
    // Get current submittal
    const currentItem = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT si.*, ss.StatusName AS SubmittalStatus
        FROM dbo.SubmittalItems si
        LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
        WHERE si.Id = @id
      `);
    
    if (currentItem.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal not found' });
    }
    
    const si = currentItem.recordset[0];
    const currentStatus = si.SubmittalStatus;
    const currentRevision = si.SubmittalRevision || 0;
    
    // Basic validation - allow Pending or Released status
    if (currentStatus !== 'Pending' && currentStatus !== 'Released') {
      return res.json({
        canCancel: false,
        reason: 'Cancel Revision is only available for submittals with "Pending" or "Released" status.',
        currentRevision
      });
    }
    
    if (currentRevision === 0) {
      return res.json({
        canCancel: false,
        reason: 'Cannot cancel the original submittal (Revision 0). Use delete instead.',
        currentRevision
      });
    }
    
    // Count document links for this submittal
    const docCount = await pool.request()
      .input('siId', sql.Int, si.Id)
      .query('SELECT COUNT(*) AS cnt FROM dbo.SubmittalDocuments WHERE SubmittalItemId = @siId');
    const documentCount = docCount.recordset[0].cnt;
    
    // Count attachments for this submittal
    const attCount = await pool.request()
      .input('siId', sql.Int, si.Id)
      .query('SELECT COUNT(*) AS cnt FROM dbo.SubmittalAttachments WHERE SubmittalItemId = @siId');
    const attachmentCount = attCount.recordset[0].cnt;
    
    // Find the previous Obsolete revision in the same chain
    // The previous revision would have the same SubmittalNumber and be Obsolete
    const previousRevision = currentRevision - 1;
    const origId = si.OriginalSubmittalItemId || si.Id;
    
    const previousItem = await pool.request()
      .input('submittalNumber', sql.NVarChar(50), si.SubmittalNumber)
      .input('projectId', sql.Int, si.ProjectId)
      .input('previousRevision', sql.Int, previousRevision)
      .input('origId', sql.Int, origId)
      .query(`
        SELECT si.Id, si.SubmittalRevision, ss.StatusName AS SubmittalStatus
        FROM dbo.SubmittalItems si
        LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
        WHERE si.SubmittalNumber = @submittalNumber
          AND si.ProjectId = @projectId
          AND si.SubmittalRevision = @previousRevision
          AND ss.StatusName = 'Obsolete'
          AND (si.Id = @origId OR si.OriginalSubmittalItemId = @origId OR si.OriginalSubmittalItemId IS NULL)
      `);
    
    if (previousItem.recordset.length > 0) {
      // Transmitted case - previous Obsolete revision exists, can restore
      const prev = previousItem.recordset[0];
      return res.json({
        canCancel: true,
        type: 'transmitted',
        currentRevision,
        currentStatus,
        previousRevision: prev.SubmittalRevision,
        previousSubmittalId: prev.Id,
        previousStatus: 'Transmitted', // Will be restored to Transmitted
        documentCount,
        attachmentCount,
        warning: null
      });
    } else {
      // In-place revision case - no previous Obsolete revision to restore
      // Still allow cancel but warn about data loss
      return res.json({
        canCancel: true,
        type: 'in_place',
        currentRevision,
        currentStatus,
        previousRevision: currentRevision - 1,
        previousSubmittalId: null,
        previousStatus: currentStatus === 'Pending' ? 'Released' : 'Released', // Will decrement revision and set to Released
        documentCount,
        attachmentCount,
        warning: 'This revision was created from a Released submittal (in-place update). Cancelling will decrement the revision number and set status back to Released. However, any Return Status data, and changes to Remarks or Variance settings made before this revision CANNOT be recovered.'
      });
    }
  } catch (err) {
    console.error('GET /api/submittals/:id/cancel-revision-info error:', err);
    res.status(500).json({ error: 'Failed to get cancel revision info' });
  }
});

// POST cancel revision - actually cancel the revision
router.post('/:id/cancel-revision', requirePermission('submittals', 'edit'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    
    // Get current submittal
    const currentItem = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT si.*, ss.StatusName AS SubmittalStatus
        FROM dbo.SubmittalItems si
        LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
        WHERE si.Id = @id
      `);
    
    if (currentItem.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal not found' });
    }
    
    const si = currentItem.recordset[0];
    const currentStatus = si.SubmittalStatus;
    const currentRevision = si.SubmittalRevision || 0;
    
    // Validation - allow Pending or Released status
    if (currentStatus !== 'Pending' && currentStatus !== 'Released') {
      return res.status(400).json({ error: 'Cancel Revision is only available for submittals with "Pending" or "Released" status.' });
    }
    
    if (currentRevision === 0) {
      return res.status(400).json({ error: 'Cannot cancel the original submittal (Revision 0).' });
    }
    
    // Find the previous Obsolete revision
    const previousRevision = currentRevision - 1;
    const origId = si.OriginalSubmittalItemId || si.Id;
    
    const previousItem = await pool.request()
      .input('submittalNumber', sql.NVarChar(50), si.SubmittalNumber)
      .input('projectId', sql.Int, si.ProjectId)
      .input('previousRevision', sql.Int, previousRevision)
      .input('origId', sql.Int, origId)
      .query(`
        SELECT si.Id, si.SubmittalRevision, ss.StatusName AS SubmittalStatus
        FROM dbo.SubmittalItems si
        LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
        WHERE si.SubmittalNumber = @submittalNumber
          AND si.ProjectId = @projectId
          AND si.SubmittalRevision = @previousRevision
          AND ss.StatusName = 'Obsolete'
          AND (si.Id = @origId OR si.OriginalSubmittalItemId = @origId OR si.OriginalSubmittalItemId IS NULL)
      `);
    
    if (previousItem.recordset.length > 0) {
      // TRANSMITTED CASE: Previous Obsolete revision exists - delete current and restore previous
      const prevSubmittal = previousItem.recordset[0];
      
      // Get "Transmitted" status ID to restore the previous submittal
      const transmittedStatusLookup = await pool.request()
        .query(`SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Transmitted'`);
      const transmittedStatusId = transmittedStatusLookup.recordset.length > 0 ? transmittedStatusLookup.recordset[0].Id : null;
      
      if (!transmittedStatusId) {
        return res.status(500).json({ error: 'Could not find Transmitted status in database.' });
      }
      
      // 1. Delete document links for current submittal
      const docDeleteResult = await pool.request()
        .input('siId', sql.Int, si.Id)
        .query('DELETE FROM dbo.SubmittalDocuments WHERE SubmittalItemId = @siId');
      
      // 2. Delete attachments for current submittal (files on disk would need separate cleanup)
      await pool.request()
        .input('siId', sql.Int, si.Id)
        .query('DELETE FROM dbo.SubmittalAttachments WHERE SubmittalItemId = @siId');
      
      // 3. Delete the current submittal
      await pool.request()
        .input('id', sql.Int, si.Id)
        .query('DELETE FROM dbo.SubmittalItems WHERE Id = @id');
      
      // 4. Cleanup any orphaned SubmittalDocuments (links to non-existent submittals)
      const orphanCleanup = await pool.request()
        .query(`DELETE FROM dbo.SubmittalDocuments 
                WHERE SubmittalItemId NOT IN (SELECT Id FROM dbo.SubmittalItems)`);

      
      // 5. Restore the previous submittal to "Transmitted" status
      await pool.request()
        .input('id', sql.Int, prevSubmittal.Id)
        .input('transmittedStatusId', sql.Int, transmittedStatusId)
        .input('ModifiedBy', sql.NVarChar(100), username)
        .query(`
          UPDATE dbo.SubmittalItems 
          SET SubmittalStatusId = @transmittedStatusId,
              ModifiedBy = @ModifiedBy,
              ModifiedDate = GETDATE()
          WHERE Id = @id
        `);
      
      // NOTE: IsRemoved records are intentionally KEPT - needed for revision history and PDF display
      
      res.json({
        success: true,
        type: 'transmitted',
        message: `Revision ${currentRevision} cancelled. Previous revision (Rev ${prevSubmittal.SubmittalRevision}) has been restored to "Transmitted" status.`,
        restoredSubmittalId: prevSubmittal.Id,
        deletedSubmittalId: si.Id
      });
    } else {
      // IN-PLACE CASE: No previous Obsolete - decrement revision and set to Released
      // Get "Released" status ID
      const releasedStatusLookup = await pool.request()
        .query(`SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Released'`);
      const releasedStatusId = releasedStatusLookup.recordset.length > 0 ? releasedStatusLookup.recordset[0].Id : null;
      
      if (!releasedStatusId) {
        return res.status(500).json({ error: 'Could not find Released status in database.' });
      }
      
      // Update the submittal: decrement revision, set to Released
      await pool.request()
        .input('id', sql.Int, si.Id)
        .input('newRevision', sql.Int, previousRevision)
        .input('releasedStatusId', sql.Int, releasedStatusId)
        .input('ModifiedBy', sql.NVarChar(100), username)
        .query(`
          UPDATE dbo.SubmittalItems 
          SET SubmittalRevision = @newRevision,
              SubmittalStatusId = @releasedStatusId,
              ModifiedBy = @ModifiedBy,
              ModifiedDate = GETDATE()
          WHERE Id = @id
        `);
      
      res.json({
        success: true,
        type: 'in_place',
        message: `Revision cancelled. Submittal reverted to Rev ${previousRevision} with "Released" status. Note: Some data from before the revision may have been lost.`,
        submittalId: si.Id,
        newRevision: previousRevision
      });
    }
    
  } catch (err) {
    console.error('POST /api/submittals/:id/cancel-revision error:', err);
    res.status(500).json({ error: 'Failed to cancel revision' });
  }
});

// DELETE - only allowed when status is Pending and revision is 0
router.delete('/:id', requirePermission('submittals', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    const row = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT si.Id, si.SubmittalRevision, ss.StatusName AS SubmittalStatus
        FROM dbo.SubmittalItems si
        LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
        WHERE si.Id = @id
      `);
    if (row.recordset.length === 0) return res.status(404).json({ error: 'Submittal not found' });
    const current = row.recordset[0];
    if ((current.SubmittalStatus || '').toLowerCase() !== 'pending') {
      return res.status(400).json({ error: 'Only submittals with status Pending can be deleted.' });
    }
    if (current.SubmittalRevision != null && current.SubmittalRevision !== 0) {
      return res.status(400).json({ error: 'Only submittals with revision 0 can be deleted.' });
    }
    // Remove document links
    await pool.request().input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.SubmittalDocuments WHERE SubmittalItemId = @id');
    // Remove attachments
    await pool.request().input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.SubmittalAttachments WHERE SubmittalItemId = @id');
    // Delete the submittal
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.SubmittalItems WHERE Id = @id');
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: 'Submittal not found' });
    
    // Cleanup any orphaned SubmittalDocuments (links to non-existent submittals)
    await pool.request()
      .query(`DELETE FROM dbo.SubmittalDocuments 
              WHERE SubmittalItemId NOT IN (SELECT Id FROM dbo.SubmittalItems)`);
    
    res.json({ message: 'Submittal deleted successfully' });
  } catch (err) {
    console.error('DELETE /api/submittals/:id error:', err);
    res.status(500).json({ error: 'Failed to delete submittal' });
  }
});

// GET all document links - diagnostic endpoint
router.get('/admin/all-doc-links', requirePermission('submittals', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    
    // Get ALL SubmittalDocuments with related info
    const result = await pool.request().query(`
      SELECT 
        sd.Id AS LinkId,
        sd.DocumentId,
        sd.SubmittalItemId,
        sd.IsRemoved,
        d.DocNumber,
        d.DocTitle,
        si.SubmittalNumber,
        si.SubmittalRevision,
        ss.StatusName AS SubmittalStatus
      FROM dbo.SubmittalDocuments sd
      LEFT JOIN dbo.Documents d ON sd.DocumentId = d.Id
      LEFT JOIN dbo.SubmittalItems si ON sd.SubmittalItemId = si.Id
      LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
      ORDER BY sd.DocumentId, si.SubmittalRevision
    `);
    
    res.json({
      count: result.recordset.length,
      links: result.recordset
    });
  } catch (err) {
    console.error('GET /api/submittals/admin/all-doc-links error:', err);
    res.status(500).json({ error: 'Failed to fetch doc links' });
  }
});

// GET data integrity report - diagnostic (only truly orphaned records)
router.get('/admin/data-integrity', requirePermission('submittals', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    
    // 1. Orphaned SubmittalDocuments (link to non-existent submittal)
    const orphanedLinks = await pool.request().query(`
      SELECT sd.*, d.DocNumber, d.DocTitle
      FROM dbo.SubmittalDocuments sd
      LEFT JOIN dbo.Documents d ON sd.DocumentId = d.Id
      WHERE sd.SubmittalItemId NOT IN (SELECT Id FROM dbo.SubmittalItems)
    `);
    
    // 2. Documents linked to deleted documents
    const orphanedDocLinks = await pool.request().query(`
      SELECT sd.*
      FROM dbo.SubmittalDocuments sd
      WHERE sd.DocumentId NOT IN (SELECT Id FROM dbo.Documents)
    `);
    
    res.json({
      orphanedSubmittalLinks: {
        count: orphanedLinks.recordset.length,
        records: orphanedLinks.recordset
      },
      orphanedDocumentLinks: {
        count: orphanedDocLinks.recordset.length,
        records: orphanedDocLinks.recordset
      },
      totalIssues: orphanedLinks.recordset.length + orphanedDocLinks.recordset.length
    });
  } catch (err) {
    console.error('GET /api/submittals/admin/data-integrity error:', err);
    res.status(500).json({ error: 'Failed to check data integrity' });
  }
});

// POST cleanup truly orphaned records only (NOT IsRemoved - those are needed for revision history)
router.post('/admin/cleanup', requirePermission('submittals', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    const results = {
      orphanedSubmittalLinks: 0,
      orphanedDocumentLinks: 0
    };
    
    // 1. Delete orphaned SubmittalDocuments (link to non-existent submittal)
    const orphanResult = await pool.request().query(`
      DELETE FROM dbo.SubmittalDocuments 
      WHERE SubmittalItemId NOT IN (SELECT Id FROM dbo.SubmittalItems)
    `);
    results.orphanedSubmittalLinks = orphanResult.rowsAffected[0];
    
    // 2. Delete links to non-existent documents
    const docLinkResult = await pool.request().query(`
      DELETE FROM dbo.SubmittalDocuments 
      WHERE DocumentId NOT IN (SELECT Id FROM dbo.Documents)
    `);
    results.orphanedDocumentLinks = docLinkResult.rowsAffected[0];
    
    // NOTE: IsRemoved=true records are intentionally KEPT - needed for revision history and PDF strikethrough
    
    const totalCleaned = results.orphanedSubmittalLinks + results.orphanedDocumentLinks;
    

    
    res.json({
      success: true,
      results,
      totalCleaned,
      message: `Data cleanup complete. Removed ${totalCleaned} orphaned records.`
    });
  } catch (err) {
    console.error('POST /api/submittals/admin/cleanup error:', err);
    res.status(500).json({ error: 'Failed to cleanup data' });
  }
});

module.exports = router;
