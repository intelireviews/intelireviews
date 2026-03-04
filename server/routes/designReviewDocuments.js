const express = require('express');
const multer = require('multer');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');
const { uploadFile, downloadFileBuffer, deleteFile, streamFileToResponse } = require('../services/blobStorage');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

function getOid(req) {
  return req.user && req.user.oid;
}

async function getCurrentMember(pool, oid) {
  if (!oid) return null;
  const r = await pool.request()
    .input('oid', sql.NVarChar(100), oid)
    .query('SELECT Id, DisplayName, Email FROM dbo.Members WHERE AzureAdOid = @oid');
  return r.recordset.length > 0 ? r.recordset[0] : null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') cb(null, true);
    else cb(new Error('Only PDF files are allowed'), false);
  },
});

// GET documents for a review (standalone uploads, no link to Documents table)
router.get('/by-review/:reviewId', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('reviewId', sql.Int, req.params.reviewId)
      .query(`
        SELECT drd.Id, drd.DesignReviewId, drd.FileName, drd.PdfBlobUrl, drd.PdfVersionId,
               drd.SortOrder, drd.AddedDate, drd.AddedBy
        FROM dbo.DesignReviewDocuments drd
        WHERE drd.DesignReviewId = @reviewId
        ORDER BY drd.SortOrder, drd.AddedDate
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/design-review-documents/by-review/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch review documents' });
  }
});

// POST upload new document (PDF) to a review
router.post('/upload/:reviewId', requirePermission('designreviews', 'edit'), upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const pool = await getPool();
    const username = getUsername(req);
    const { reviewId } = req.params;

    const reviewInfo = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query(`
        SELECT dr.ProjectId, p.CompanyId
        FROM dbo.DesignReviews dr
        JOIN dbo.Projects p ON dr.ProjectId = p.Id
        WHERE dr.Id = @reviewId
      `);

    if (reviewInfo.recordset.length === 0) {
      return res.status(404).json({ error: 'Design review not found' });
    }

    const statusCheck = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query('SELECT Status FROM dbo.DesignReviews WHERE Id = @reviewId');

    if (['Closed', 'Cancelled', 'Obsolete'].includes(statusCheck.recordset[0]?.Status || '')) {
      return res.status(400).json({ error: 'Cannot add documents to a closed, cancelled, or obsolete review' });
    }

    const { ProjectId, CompanyId } = reviewInfo.recordset[0];
    const folderPath = `companies/${CompanyId}/projects/${ProjectId}/design-reviews/${reviewId}`;
    const baseName = (req.file.originalname || 'document.pdf').replace(/\.pdf$/i, '') || 'document';
    const fileName = `${baseName}.pdf`;
    const result = await uploadFile(req.file.buffer, fileName, req.file.mimetype, folderPath, true);

    const maxSort = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query('SELECT ISNULL(MAX(SortOrder), 0) AS mx FROM dbo.DesignReviewDocuments WHERE DesignReviewId = @reviewId');
    const sortOrder = (maxSort.recordset[0].mx || 0) + 1;

    const insertResult = await pool.request()
      .input('DesignReviewId', sql.Int, reviewId)
      .input('FileName', sql.NVarChar(500), baseName + '.pdf')
      .input('PdfBlobUrl', sql.NVarChar(500), result.url)
      .input('PdfVersionId', sql.NVarChar(100), result.versionId || null)
      .input('SortOrder', sql.Int, sortOrder)
      .input('AddedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.DesignReviewDocuments (DesignReviewId, FileName, PdfBlobUrl, PdfVersionId, SortOrder, AddedBy)
        OUTPUT INSERTED.*
        VALUES (@DesignReviewId, @FileName, @PdfBlobUrl, @PdfVersionId, @SortOrder, @AddedBy)
      `);

    res.status(201).json(insertResult.recordset[0]);
  } catch (err) {
    console.error('POST /api/design-review-documents/upload error:', err);
    res.status(500).json({ error: err.message || 'Failed to upload document' });
  }
});

// PUT replace PDF for an existing document
router.put('/replace/:docId', requirePermission('designreviews', 'edit'), upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const pool = await getPool();
    const { docId } = req.params;

    const doc = await pool.request()
      .input('docId', sql.Int, docId)
      .query(`
        SELECT drd.*, dr.ProjectId, dr.Status AS ReviewStatus, p.CompanyId
        FROM dbo.DesignReviewDocuments drd
        JOIN dbo.DesignReviews dr ON drd.DesignReviewId = dr.Id
        JOIN dbo.Projects p ON dr.ProjectId = p.Id
        WHERE drd.Id = @docId
      `);

    if (doc.recordset.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const dr = doc.recordset[0];
    if (['Closed', 'Cancelled', 'Obsolete'].includes(dr.ReviewStatus || '')) {
      return res.status(400).json({ error: 'Cannot replace document in a closed, cancelled, or obsolete review' });
    }

    const folderPath = `companies/${dr.CompanyId}/projects/${dr.ProjectId}/design-reviews/${dr.DesignReviewId}`;
    const result = await uploadFile(req.file.buffer, `doc-${docId}.pdf`, req.file.mimetype, folderPath, true);

    await pool.request()
      .input('docId', sql.Int, docId)
      .input('PdfBlobUrl', sql.NVarChar(500), result.url)
      .input('PdfVersionId', sql.NVarChar(100), result.versionId || null)
      .query(`
        UPDATE dbo.DesignReviewDocuments
        SET PdfBlobUrl = @PdfBlobUrl, PdfVersionId = @PdfVersionId
        WHERE Id = @docId
      `);

    const updated = await pool.request()
      .input('docId', sql.Int, docId)
      .query('SELECT * FROM dbo.DesignReviewDocuments WHERE Id = @docId');

    res.json(updated.recordset[0]);
  } catch (err) {
    console.error('PUT /api/design-review-documents/replace error:', err);
    res.status(500).json({ error: err.message || 'Failed to replace document' });
  }
});

// DELETE document (and its PDF + annotation blobs) from a review
router.delete('/:docId', requirePermission('designreviews', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    const { docId } = req.params;

    const doc = await pool.request()
      .input('docId', sql.Int, docId)
      .query(`
        SELECT drd.*, dr.Status AS ReviewStatus
        FROM dbo.DesignReviewDocuments drd
        JOIN dbo.DesignReviews dr ON drd.DesignReviewId = dr.Id
        WHERE drd.Id = @docId
      `);

    if (doc.recordset.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }

    if (['Closed', 'Cancelled', 'Obsolete'].includes(doc.recordset[0].ReviewStatus || '')) {
      return res.status(400).json({ error: 'Cannot delete document from a closed, cancelled, or obsolete review' });
    }

    // Delete PDF blob from storage
    const PdfBlobUrl = doc.recordset[0].PdfBlobUrl;
    if (PdfBlobUrl) {
      try { await deleteFile(PdfBlobUrl); } catch (_) { /* ignore */ }
    }

    // Delete annotation blob(s) for this document before removing the row (CASCADE removes DB record)
    const annotRows = await pool.request()
      .input('docId', sql.Int, docId)
      .query('SELECT AnnotationBlobLink FROM dbo.DesignReviewAnnotations WHERE DesignReviewDocumentId = @docId');
    for (const row of annotRows.recordset) {
      if (row.AnnotationBlobLink) {
        try { await deleteFile(row.AnnotationBlobLink); } catch (_) { /* ignore */ }
      }
    }

    await pool.request()
      .input('docId', sql.Int, docId)
      .query('DELETE FROM dbo.DesignReviewDocuments WHERE Id = @docId');

    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/design-review-documents/:docId error:', err);
    res.status(500).json({ error: 'Failed to delete document' });
  }
});

// ─── Annotation routes (use DesignReviewDocumentId) — same merge logic as workflows ───

function mergeAnnotationsByAuthor(existing, incoming, authorName) {
  const merged = { pdfAnnotation: {} };
  const allPageKeys = new Set([
    ...Object.keys(existing.pdfAnnotation || {}),
    ...Object.keys(incoming.pdfAnnotation || {}),
  ]);
  for (const pageKey of allPageKeys) {
    const existingAnnots = existing.pdfAnnotation?.[pageKey]?.shapeAnnotation || [];
    const incomingAnnots = incoming.pdfAnnotation?.[pageKey]?.shapeAnnotation || [];
    const authorOf = (a) => (a && (a.title || a.author || a.Author)) || '';
    const others = (Array.isArray(existingAnnots) ? existingAnnots : Object.values(existingAnnots))
      .filter(a => authorOf(a) !== authorName);
    const mine = (Array.isArray(incomingAnnots) ? incomingAnnots : Object.values(incomingAnnots))
      .filter(a => authorOf(a) === authorName);
    const combined = [...others, ...mine];
    if (combined.length > 0) {
      merged.pdfAnnotation[pageKey] = { shapeAnnotation: combined };
    }
  }
  return merged;
}

// GET annotations/exists for a document in a review (same as workflows)
router.get('/:reviewId/documents/:drDocId/annotations/exists', async (req, res) => {
  try {
    const pool = await getPool();
    const { reviewId, drDocId } = req.params;

    const result = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .input('drDocId', sql.Int, drDocId)
      .query('SELECT AnnotationBlobLink, AnnotationBlobVersionId FROM dbo.DesignReviewAnnotations WHERE DesignReviewId = @reviewId AND DesignReviewDocumentId = @drDocId');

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

// GET annotations for a document in a review (no requirePermission — same as approval workflow)
router.get('/:reviewId/documents/:drDocId/annotations', async (req, res) => {
  try {
    const pool = await getPool();
    const { reviewId, drDocId } = req.params;

    const result = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .input('drDocId', sql.Int, drDocId)
      .query('SELECT Id, AnnotationBlobLink, AnnotationBlobVersionId FROM dbo.DesignReviewAnnotations WHERE DesignReviewId = @reviewId AND DesignReviewDocumentId = @drDocId');

    if (result.recordset.length === 0) {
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

// POST save annotations for a document in a review (no requirePermission — same as approval workflow)
router.post('/:reviewId/documents/:drDocId/annotations', async (req, res) => {
  try {
    const pool = await getPool();
    const oid = getOid(req);
    const { reviewId, drDocId } = req.params;
    const { annotations } = req.body;

    if (!annotations) {
      return res.status(400).json({ error: 'annotations payload is required' });
    }

    const currentMember = await getCurrentMember(pool, oid);
    const authorName = currentMember ? currentMember.Email : getUsername(req);

    let incoming;
    try {
      incoming = typeof annotations === 'string' ? JSON.parse(annotations) : annotations;
    } catch (_) {
      return res.status(400).json({ error: 'annotations must be valid JSON' });
    }

    const reviewInfo = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query(`
        SELECT dr.ProjectId, p.CompanyId
        FROM dbo.DesignReviews dr
        JOIN dbo.Projects p ON dr.ProjectId = p.Id
        WHERE dr.Id = @reviewId
      `);

    if (reviewInfo.recordset.length === 0) {
      return res.status(404).json({ error: 'Review not found' });
    }

    const { ProjectId, CompanyId } = reviewInfo.recordset[0];

    const existingRow = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .input('drDocId', sql.Int, drDocId)
      .query('SELECT Id, AnnotationBlobLink, AnnotationBlobVersionId FROM dbo.DesignReviewAnnotations WHERE DesignReviewId = @reviewId AND DesignReviewDocumentId = @drDocId');

    let existing = { pdfAnnotation: {} };
    if (existingRow.recordset.length > 0 && existingRow.recordset[0].AnnotationBlobLink) {
      try {
        const buf = await downloadFileBuffer(existingRow.recordset[0].AnnotationBlobLink, existingRow.recordset[0].AnnotationBlobVersionId);
        existing = JSON.parse(buf.toString('utf-8'));
      } catch (_) { /* start fresh if blob read fails */ }
    }

    const merged = mergeAnnotationsByAuthor(existing, incoming, authorName);
    const buffer = Buffer.from(JSON.stringify(merged), 'utf-8');
    const blobPath = `companies/${CompanyId}/projects/${ProjectId}/design-reviews/${reviewId}`;
    const fileName = `doc-${drDocId}-annotations.json`;
    const uploadResult = await uploadFile(buffer, fileName, 'application/json', blobPath, true);

    if (!uploadResult.success) {
      return res.status(500).json({ error: 'Failed to upload annotation blob' });
    }

    if (existingRow.recordset.length > 0) {
      await pool.request()
        .input('id', sql.Int, existingRow.recordset[0].Id)
        .input('blobLink', sql.NVarChar(500), uploadResult.url)
        .input('versionId', sql.NVarChar(100), uploadResult.versionId || null)
        .query('UPDATE dbo.DesignReviewAnnotations SET AnnotationBlobLink = @blobLink, AnnotationBlobVersionId = @versionId, ModifiedDate = GETDATE() WHERE Id = @id');
    } else {
      await pool.request()
        .input('reviewId', sql.Int, reviewId)
        .input('drDocId', sql.Int, drDocId)
        .input('blobLink', sql.NVarChar(500), uploadResult.url)
        .input('versionId', sql.NVarChar(100), uploadResult.versionId || null)
        .query(`
          INSERT INTO dbo.DesignReviewAnnotations (DesignReviewId, DesignReviewDocumentId, AnnotationBlobLink, AnnotationBlobVersionId)
          VALUES (@reviewId, @drDocId, @blobLink, @versionId)
        `);
    }

    res.json({ success: true });
  } catch (err) {
    console.error('POST annotations error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
