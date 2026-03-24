const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// Ensure SubmittalDocuments junction table exists
async function ensureTableExists() {
  try {
    const pool = await getPool();
    const tableCheck = await pool.request().query(`
      SELECT COUNT(*) as cnt FROM sys.tables WHERE name = 'SubmittalDocuments'
    `);

    if (tableCheck.recordset[0].cnt === 0) {
      await pool.request().query(`
        CREATE TABLE dbo.SubmittalDocuments (
          Id INT IDENTITY(1,1) PRIMARY KEY,
          SubmittalItemId INT NOT NULL,
          DocumentId INT NOT NULL,
          IsRevised BIT DEFAULT 0,
          CarriedForward BIT DEFAULT 0,
          ReplacedDocumentId INT NULL,
          PreviousSubmittalStatus NVARCHAR(100) NULL,
          AddedDate DATETIME DEFAULT GETDATE(),
          AddedBy NVARCHAR(100)
        )
      `);
      console.log('SubmittalDocuments junction table created');
    } else {
      console.log('SubmittalDocuments table already exists');
    }
  } catch (err) {
    console.error('Failed to ensure SubmittalDocuments table exists:', err);
  }
}

ensureTableExists();

// GET all links for a submittal item (includes removed docs for history)
router.get('/by-submittal/:submittalItemId', requirePermission('submittals', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const includeRemoved = req.query.includeRemoved === 'true';
    const whereClause = includeRemoved 
      ? 'WHERE sd.SubmittalItemId = @submittalItemId'
      : 'WHERE sd.SubmittalItemId = @submittalItemId AND (sd.IsRemoved = 0 OR sd.IsRemoved IS NULL)';
    
    const result = await pool.request()
      .input('submittalItemId', sql.Int, req.params.submittalItemId)
      .query(`
        SELECT sd.Id, sd.SubmittalItemId, sd.DocumentId, sd.IsRevised,
               sd.CarriedForward, sd.ReplacedDocumentId, sd.PreviousSubmittalStatus,
               sd.AddedDate, sd.AddedBy, ISNULL(sd.IsRemoved, 0) AS IsRemoved,
               d.DocNumber, d.DocTitle, d.RevInternal, d.DocTypeId,
               ds.StatusName AS DocumentStatus, ds.Color AS DocumentStatusColor, ds.Icon AS DocumentStatusIcon,
               d.ReleaseDocLink, d.ReleaseDocVersionId,
               COALESCE(g.GroupNumber, d.[Group]) AS [Group],
               d.DateReleased, d.DateRevised,
               d.ReleasedBy, d.RevisedBy, d.PlannedHours,
               d.BaselineStartDate, d.BaselineFinishDate,
               d.ActualStartDate, d.ActualFinishDate,
               p.DocumentNumberPrefix
        FROM dbo.SubmittalDocuments sd
        JOIN dbo.Documents d ON sd.DocumentId = d.Id
        LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
        LEFT JOIN dbo.Groups g ON d.[Group] = g.GroupNumber
        LEFT JOIN dbo.Projects p ON d.ProjectId = p.Id
        ${whereClause}
        ORDER BY sd.AddedDate
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/submittal-documents/by-submittal/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch submittal documents' });
  }
});

// GET all links for a document
router.get('/by-document/:documentId', requirePermission('submittals', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('documentId', sql.Int, req.params.documentId)
      .query(`
        SELECT sd.*, si.SubmittalNumber, sst.StatusName AS SubmittalStatus, si.SubmittalRevision, si.Description
        FROM dbo.SubmittalDocuments sd
        JOIN dbo.SubmittalItems si ON sd.SubmittalItemId = si.Id
        LEFT JOIN dbo.SubmittalStatus sst ON si.SubmittalStatusId = sst.Id
        WHERE sd.DocumentId = @documentId
        ORDER BY sd.AddedDate
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/submittal-documents/by-document/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch document submittals' });
  }
});

// POST - assign a document to a submittal item
router.post('/', requirePermission('submittals', 'create'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();
    const { SubmittalItemId, DocumentId } = req.body;

    if (!SubmittalItemId || !DocumentId) {
      return res.status(400).json({ error: 'SubmittalItemId and DocumentId are required' });
    }

    // Block submittal assignment for non-linkable TASK documents
    const docTypeCheck = await pool.request()
      .input('docId', sql.Int, DocumentId)
      .query('SELECT DocTypeId FROM dbo.Documents WHERE Id = @docId');
    if (docTypeCheck.recordset.length > 0 && docTypeCheck.recordset[0].DocTypeId === 'TASK') {
      return res.status(400).json({ error: 'Cannot assign submittals to non-linkable task type documents.' });
    }

    // Check if link already exists
    const existing = await pool.request()
      .input('SubmittalItemId', sql.Int, SubmittalItemId)
      .input('DocumentId', sql.Int, DocumentId)
      .query('SELECT Id, ISNULL(IsRemoved, 0) AS IsRemoved FROM dbo.SubmittalDocuments WHERE SubmittalItemId = @SubmittalItemId AND DocumentId = @DocumentId');
    
    if (existing.recordset.length > 0) {
      const record = existing.recordset[0];
      if (record.IsRemoved) {
        // Document was previously removed — restore it instead of creating a duplicate
        await pool.request()
          .input('id', sql.Int, record.Id)
          .input('AddedBy', sql.NVarChar(100), username)
          .query('UPDATE dbo.SubmittalDocuments SET IsRemoved = 0, AddedBy = @AddedBy, AddedDate = GETDATE() WHERE Id = @id');
        
        // Return the restored record
        const restored = await pool.request()
          .input('id', sql.Int, record.Id)
          .query('SELECT * FROM dbo.SubmittalDocuments WHERE Id = @id');
        return res.status(201).json(restored.recordset[0]);
      }
      return res.status(400).json({ error: 'This document is already assigned to this submittal item.' });
    }

    // Check submittal status - can only assign to Pending submittals
    const submittal = await pool.request()
      .input('SubmittalItemId', sql.Int, SubmittalItemId)
      .query(`
        SELECT sst.StatusName AS SubmittalStatus
        FROM dbo.SubmittalItems si
        LEFT JOIN dbo.SubmittalStatus sst ON si.SubmittalStatusId = sst.Id
        WHERE si.Id = @SubmittalItemId
      `);
    if (submittal.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal item not found' });
    }
    if (submittal.recordset[0].SubmittalStatus === 'Transmitted') {
      return res.status(400).json({ error: 'Cannot assign documents to a transmitted submittal.' });
    }

    const result = await pool.request()
      .input('SubmittalItemId', sql.Int, SubmittalItemId)
      .input('DocumentId', sql.Int, DocumentId)
      .input('AddedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.SubmittalDocuments (SubmittalItemId, DocumentId, AddedBy)
        OUTPUT INSERTED.*
        VALUES (@SubmittalItemId, @DocumentId, @AddedBy)
      `);
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/submittal-documents error:', err);
    res.status(500).json({ error: 'Failed to assign document' });
  }
});

// DELETE - remove a document from a submittal item
// Smart delete: hard-deletes if doc was added fresh to current revision, soft-deletes if carried forward
router.delete('/:id', requirePermission('submittals', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    const forceHard = req.query.hard === 'true';
    
    // Look up the record to decide hard vs soft delete
    const record = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id, CarriedForward FROM dbo.SubmittalDocuments WHERE Id = @id');
    
    if (record.recordset.length === 0) {
      return res.status(404).json({ error: 'Link not found' });
    }
    
    // Hard delete if: forced, OR document was NOT carried forward (freshly added to this revision)
    const shouldHardDelete = forceHard || !record.recordset[0].CarriedForward;
    
    let result;
    if (shouldHardDelete) {
      result = await pool.request()
        .input('id', sql.Int, req.params.id)
        .query('DELETE FROM dbo.SubmittalDocuments WHERE Id = @id');
    } else {
      // Soft delete - mark as removed (doc existed in previous revision, keep for history)
      result = await pool.request()
        .input('id', sql.Int, req.params.id)
        .query('UPDATE dbo.SubmittalDocuments SET IsRemoved = 1 WHERE Id = @id');
    }
    
    res.json({ success: true, hardDeleted: shouldHardDelete });
  } catch (err) {
    console.error('DELETE /api/submittal-documents/:id error:', err);
    res.status(500).json({ error: 'Failed to remove assignment' });
  }
});

// DELETE by submittal+document pair
// Smart delete: hard-deletes if doc was added fresh, soft-deletes if carried forward
router.delete('/unlink/:submittalItemId/:documentId', requirePermission('submittals', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    const forceHard = req.query.hard === 'true';
    
    // Look up the record to decide hard vs soft delete
    const record = await pool.request()
      .input('submittalItemId', sql.Int, req.params.submittalItemId)
      .input('documentId', sql.Int, req.params.documentId)
      .query('SELECT Id, CarriedForward FROM dbo.SubmittalDocuments WHERE SubmittalItemId = @submittalItemId AND DocumentId = @documentId');
    
    if (record.recordset.length === 0) {
      return res.status(404).json({ error: 'Link not found' });
    }
    
    const shouldHardDelete = forceHard || !record.recordset[0].CarriedForward;
    
    let result;
    if (shouldHardDelete) {
      result = await pool.request()
        .input('submittalItemId', sql.Int, req.params.submittalItemId)
        .input('documentId', sql.Int, req.params.documentId)
        .query('DELETE FROM dbo.SubmittalDocuments WHERE SubmittalItemId = @submittalItemId AND DocumentId = @documentId');
    } else {
      result = await pool.request()
        .input('submittalItemId', sql.Int, req.params.submittalItemId)
        .input('documentId', sql.Int, req.params.documentId)
        .query('UPDATE dbo.SubmittalDocuments SET IsRemoved = 1 WHERE SubmittalItemId = @submittalItemId AND DocumentId = @documentId');
    }
    
    res.json({ success: true, hardDeleted: shouldHardDelete });
  } catch (err) {
    console.error('DELETE /api/submittal-documents/unlink error:', err);
    res.status(500).json({ error: 'Failed to unlink' });
  }
});

// PUT - restore a removed document
router.put('/restore/:id', requirePermission('submittals', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('UPDATE dbo.SubmittalDocuments SET IsRemoved = 0 WHERE Id = @id');
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Link not found' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('PUT /api/submittal-documents/restore/:id error:', err);
    res.status(500).json({ error: 'Failed to restore document' });
  }
});

// PUT - mark document as revised
router.put('/mark-revised/:id', requirePermission('submittals', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    const { isRevised } = req.body;
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('isRevised', sql.Bit, isRevised ? 1 : 0)
      .query('UPDATE dbo.SubmittalDocuments SET IsRevised = @isRevised WHERE Id = @id');
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Link not found' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('PUT /api/submittal-documents/mark-revised/:id error:', err);
    res.status(500).json({ error: 'Failed to update revision status' });
  }
});

module.exports = router;
