const express = require('express');
const router = express.Router();
const multer = require('multer');
const { uploadFile, deleteFile, checkConnection, generateSasUrl, downloadFileBuffer, streamFileToResponse } = require('../services/blobStorage');
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

// Configure multer for memory storage (files stored in memory as Buffer)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 200 * 1024 * 1024, // 200MB max file size
  },
  fileFilter: (req, file, cb) => {
    // Only allow PDF files
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'), false);
    }
  }
});

// Allowed MIME types for attachments (PDF, images, common office docs)
const ALLOWED_ATTACHMENT_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/tiff',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/csv',
]);

// Multer config for RFI/Submittal attachments with file type whitelist
const rfiAttachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 200 * 1024 * 1024,
  },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_ATTACHMENT_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('File type not allowed. Accepted: PDF, images, Word, Excel, text/CSV.'), false);
    }
  }
});

// Multer for design-of-record (PDF + PowerPoint)
const designOfRecordMulter = multer({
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
  }
});

// Check blob storage connection status (auth-only; any authenticated user may check)
router.get('/status', requirePermission('documents', 'view'), async (req, res) => {
  const status = await checkConnection();
  res.json(status);
});


// ===== RFI PDF (generated form) — placed early to avoid route conflicts =====

// Get a SAS URL to view an RFI PDF
router.get('/rfi-pdf/:rfiId/view', requirePermission('rfis', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.rfiId)
      .query('SELECT PdfUrl FROM dbo.RFIs WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'RFI not found' });
    }

    const pdfUrl = result.recordset[0].PdfUrl;
    if (!pdfUrl) {
      return res.status(404).json({ error: 'No PDF generated for this RFI' });
    }

    const sasUrl = await generateSasUrl(pdfUrl, 60);
    if (!sasUrl) {
      return res.status(500).json({ error: 'Failed to generate secure URL' });
    }

    res.json({ success: true, url: sasUrl, expiresIn: '60 minutes' });
  } catch (error) {
    console.error('RFI PDF view error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Upload or replace the generated RFI PDF
router.post('/rfi-pdf/:rfiId', requirePermission('rfis', 'create'), upload.single('file'), async (req, res) => {
  try {
    const rfiId = req.params.rfiId;
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const pool = await getPool();

    // Get RFI including ProjectId and CompanyId, and check if it has an existing PDF
    const existing = await pool.request()
      .input('id', sql.Int, rfiId)
      .query(`SELECT r.PdfUrl, r.ProjectId, p.CompanyId 
              FROM dbo.RFIs r 
              JOIN dbo.Projects p ON r.ProjectId = p.Id 
              WHERE r.Id = @id`);

    if (existing.recordset.length === 0) {
      return res.status(404).json({ error: 'RFI not found' });
    }

    const { PdfUrl: oldUrl, ProjectId: projectId, CompanyId: companyId } = existing.recordset[0];
    if (oldUrl) {
      await deleteFile(oldUrl);
    }

    // Upload new PDF to blob with company/project folder structure
    const folderPath = `companies/${companyId}/projects/${projectId}/rfis`;
    const result = await uploadFile(
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
      folderPath
    );

    if (!result.success) {
      return res.status(500).json({ error: result.error });
    }

    // Save URL to RFIs table
    await pool.request()
      .input('id', sql.Int, rfiId)
      .input('PdfUrl', sql.NVarChar(500), result.url)
      .query('UPDATE dbo.RFIs SET PdfUrl = @PdfUrl, ModifiedDate = GETDATE() WHERE Id = @id');

    res.json({ success: true, url: result.url, message: 'RFI PDF uploaded successfully' });
  } catch (error) {
    console.error('RFI PDF upload error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ===== Submittal PDF Routes =====

// Get a SAS URL to view a Submittal PDF
router.get('/submittal-pdf/:submittalId/view', requirePermission('submittals', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.submittalId)
      .query('SELECT PdfUrl FROM dbo.SubmittalItems WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal not found' });
    }

    const pdfUrl = result.recordset[0].PdfUrl;
    if (!pdfUrl) {
      return res.status(404).json({ error: 'No PDF generated for this Submittal' });
    }

    const sasUrl = await generateSasUrl(pdfUrl, 60);
    if (!sasUrl) {
      return res.status(500).json({ error: 'Failed to generate secure URL' });
    }

    res.json({ success: true, url: sasUrl, expiresIn: '60 minutes' });
  } catch (error) {
    console.error('Submittal PDF view error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Upload or replace the generated Submittal PDF
router.post('/submittal-pdf/:submittalId', requirePermission('submittals', 'create'), upload.single('file'), async (req, res) => {
  try {
    const submittalId = req.params.submittalId;
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const pool = await getPool();

    // Get Submittal including ProjectId and CompanyId, and check if it has an existing PDF
    const existing = await pool.request()
      .input('id', sql.Int, submittalId)
      .query(`SELECT s.PdfUrl, s.ProjectId, p.CompanyId 
              FROM dbo.SubmittalItems s 
              JOIN dbo.Projects p ON s.ProjectId = p.Id 
              WHERE s.Id = @id`);

    if (existing.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal not found' });
    }

    const { PdfUrl: oldUrl, ProjectId: projectId, CompanyId: companyId } = existing.recordset[0];
    if (oldUrl) {
      await deleteFile(oldUrl);
    }

    // Upload new PDF to blob with company/project folder structure
    const folderPath = `companies/${companyId}/projects/${projectId}/submittals`;
    const result = await uploadFile(
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
      folderPath
    );

    if (!result.success) {
      return res.status(500).json({ error: result.error });
    }

    // Save URL to SubmittalItems table
    await pool.request()
      .input('id', sql.Int, submittalId)
      .input('PdfUrl', sql.NVarChar(500), result.url)
      .query('UPDATE dbo.SubmittalItems SET PdfUrl = @PdfUrl, ModifiedDate = GETDATE() WHERE Id = @id');

    res.json({ success: true, url: result.url, message: 'Submittal PDF uploaded successfully' });
  } catch (error) {
    console.error('Submittal PDF upload error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Apply an existing PDF URL to multiple contract section IDs (same blob, multiple records)
// MUST be before /:id route so Express doesn't match "apply-to-siblings" as :id
router.post('/contract-section/apply-to-siblings', requirePermission('project_config', 'edit'), async (req, res) => {
  try {
    const { pdfUrl, sectionIds } = req.body;
    if (!sectionIds || !Array.isArray(sectionIds) || sectionIds.length === 0) {
      return res.status(400).json({ error: 'sectionIds[] is required' });
    }
    const pool = await getPool();
    for (const id of sectionIds) {
      await pool.request()
        .input('id', sql.Int, id)
        .input('PdfUrl', sql.NVarChar(500), pdfUrl || null)
        .query('UPDATE dbo.ContractSections SET PdfUrl = @PdfUrl WHERE Id = @id');
    }
    res.json({ success: true, updatedCount: sectionIds.length });
  } catch (error) {
    console.error('Apply PDF to siblings error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Upload PDF for a contract section
router.post('/contract-section/:id', requirePermission('project_config', 'edit'), upload.single('file'), async (req, res) => {
  try {
    const contractSectionId = req.params.id;
    
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    // Get the ProjectId and CompanyId for this contract section
    const pool = await getPool();
    const csResult = await pool.request()
      .input('id', sql.Int, contractSectionId)
      .query(`SELECT cs.ProjectId, p.CompanyId 
              FROM dbo.ContractSections cs 
              JOIN dbo.Projects p ON cs.ProjectId = p.Id 
              WHERE cs.Id = @id`);

    if (csResult.recordset.length === 0) {
      return res.status(404).json({ error: 'Contract section not found' });
    }

    const { ProjectId: projectId, CompanyId: companyId } = csResult.recordset[0];

    // Upload to blob storage with company/project folder structure
    const folderPath = `companies/${companyId}/projects/${projectId}/contract-sections`;
    const result = await uploadFile(
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
      folderPath
    );

    if (!result.success) {
      return res.status(500).json({ error: result.error });
    }

    // Update the contract section with the PDF URL
    await pool.request()
      .input('id', sql.Int, contractSectionId)
      .input('PdfUrl', sql.NVarChar(500), result.url)
      .query('UPDATE dbo.ContractSections SET PdfUrl = @PdfUrl WHERE Id = @id');

    res.json({
      success: true,
      url: result.url,
      message: 'PDF uploaded successfully'
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get a secure SAS URL to view a PDF (valid for 60 minutes)
router.get('/contract-section/:id/view', requirePermission('project_config', 'view'), async (req, res) => {
  try {
    const contractSectionId = req.params.id;

    // Get the PDF URL from database
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, contractSectionId)
      .query('SELECT PdfUrl FROM dbo.ContractSections WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Contract section not found' });
    }

    const pdfUrl = result.recordset[0].PdfUrl;
    
    if (!pdfUrl) {
      return res.status(404).json({ error: 'No PDF attached to this contract section' });
    }

    // Generate a SAS URL with 60 minute expiry
    const sasUrl = await generateSasUrl(pdfUrl, 60);
    
    if (!sasUrl) {
      return res.status(500).json({ error: 'Failed to generate secure URL' });
    }

    res.json({ 
      success: true, 
      url: sasUrl,
      expiresIn: '60 minutes'
    });
  } catch (error) {
    console.error('View URL error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete PDF from a contract section
router.delete('/contract-section/:id', requirePermission('project_config', 'admin'), async (req, res) => {
  try {
    const contractSectionId = req.params.id;

    // Get the current PDF URL
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, contractSectionId)
      .query('SELECT PdfUrl FROM dbo.ContractSections WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Contract section not found' });
    }

    const pdfUrl = result.recordset[0].PdfUrl;
    
    if (pdfUrl) {
      // Delete from blob storage
      await deleteFile(pdfUrl);
    }

    // Clear the PDF URL in database
    await pool.request()
      .input('id', sql.Int, contractSectionId)
      .query('UPDATE dbo.ContractSections SET PdfUrl = NULL WHERE Id = @id');

    res.json({ success: true, message: 'PDF deleted successfully' });
  } catch (error) {
    console.error('Delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ===== SUBMITTALS Document Upload =====

// Upload PDF for a submittal item (return status document)
router.post('/submittal-item/:id', requirePermission('submittals', 'create'), upload.single('file'), async (req, res) => {
  try {
    const itemId = req.params.id;
    
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const pool = await getPool();
    const projectResult = await pool.request()
      .input('id', sql.Int, itemId)
      .query(`SELECT si.ProjectId, p.CompanyId 
              FROM dbo.SubmittalItems si
              JOIN dbo.Projects p ON si.ProjectId = p.Id
              WHERE si.Id = @id`);

    if (projectResult.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal item not found' });
    }

    const { ProjectId: projectId, CompanyId: companyId } = projectResult.recordset[0];

    // Upload to blob storage with company/project folder structure
    const folderPath = `companies/${companyId}/projects/${projectId}/submittals`;
    const result = await uploadFile(
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
      folderPath
    );

    if (!result.success) {
      return res.status(500).json({ error: result.error });
    }

    // Update the submittal item with the document URL
    await pool.request()
      .input('id', sql.Int, itemId)
      .input('ReturnStatusDocLink', sql.NVarChar(500), result.url)
      .query('UPDATE dbo.SubmittalItems SET ReturnStatusDocLink = @ReturnStatusDocLink WHERE Id = @id');

    res.json({
      success: true,
      url: result.url,
      message: 'Document uploaded successfully'
    });
  } catch (error) {
    console.error('Submittal item upload error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get a secure SAS URL to view a submittal item document
router.get('/submittal-item/:id/view', requirePermission('submittals', 'view'), async (req, res) => {
  try {
    const itemId = req.params.id;

    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, itemId)
      .query('SELECT ReturnStatusDocLink FROM dbo.SubmittalItems WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal item not found' });
    }

    const docUrl = result.recordset[0].ReturnStatusDocLink;
    
    if (!docUrl) {
      return res.status(404).json({ error: 'No document attached to this submittal item' });
    }

    const sasUrl = await generateSasUrl(docUrl, 60);
    
    if (!sasUrl) {
      return res.status(500).json({ error: 'Failed to generate secure URL' });
    }

    res.json({ 
      success: true, 
      url: sasUrl,
      expiresIn: '60 minutes'
    });
  } catch (error) {
    console.error('Submittal item view URL error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete document from a submittal item
router.delete('/submittal-item/:id', requirePermission('submittals', 'admin'), async (req, res) => {
  try {
    const itemId = req.params.id;

    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, itemId)
      .query('SELECT ReturnStatusDocLink FROM dbo.SubmittalItems WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal item not found' });
    }

    const docUrl = result.recordset[0].ReturnStatusDocLink;
    
    if (docUrl) {
      await deleteFile(docUrl);
    }

    await pool.request()
      .input('id', sql.Int, itemId)
      .query('UPDATE dbo.SubmittalItems SET ReturnStatusDocLink = NULL WHERE Id = @id');

    res.json({ success: true, message: 'Document deleted successfully' });
  } catch (error) {
    console.error('Submittal item delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ---- Document Release PDF routes ----

// Upload PDF for a document release or for approval (pending)
// Query/body: submitForApproval=true -> upload to pending path, set Pending Approval status; else -> release path, set Released
router.post('/document/:id', requirePermission('documents', 'edit'), upload.single('file'), async (req, res) => {
  try {
    const docId = req.params.id;
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    const submitForApproval = req.body?.submitForApproval === true || req.body?.submitForApproval === 'true' || req.query?.submitForApproval === 'true';

    const pool = await getPool();

    // Get document details including project info for filename construction
    const docResult = await pool.request()
      .input('id', sql.Int, docId)
      .query(`SELECT d.ProjectId, d.DocNumber, d.[Group], d.RevInternal, d.DocTypeId, d.DocTitle, p.CompanyId, p.ProjectNumber, p.DocumentNumberPrefix 
              FROM dbo.Documents d 
              JOIN dbo.Projects p ON d.ProjectId = p.Id 
              WHERE d.Id = @id`);

    if (docResult.recordset.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const { ProjectId: projectId, CompanyId: companyId, DocumentNumberPrefix: docPrefix, Group: group, DocNumber: docNumber, DocTypeId: docType } = docResult.recordset[0];

    const fileExtension = req.file.originalname.split('.').pop() || 'pdf';
    const sanitize = (str) => (str || '').replace(/[^a-zA-Z0-9-]/g, '');

    if (submitForApproval) {
      // Pending approval: upload to documents/{docId}/pending.pdf
      const folderPath = `companies/${companyId}/projects/${projectId}/documents/${docId}`;
      const result = await uploadFile(req.file.buffer, 'pending.pdf', req.file.mimetype, folderPath, true);
      if (!result.success) {
        return res.status(500).json({ error: result.error });
      }
      const pendingStatusLookup = await pool.request()
        .input('StatusName', sql.NVarChar(150), 'Pending Approval')
        .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
      const pendingStatusId = pendingStatusLookup.recordset.length > 0 ? pendingStatusLookup.recordset[0].Id : null;
      await pool.request()
        .input('id', sql.Int, docId)
        .input('PendingApprovalDocLink', sql.NVarChar(500), result.url)
        .input('PendingApprovalVersionId', sql.NVarChar(100), result.versionId || null)
        .input('DocumentStatusId', sql.Int, pendingStatusId)
        .query(`UPDATE dbo.Documents SET PendingApprovalDocLink = @PendingApprovalDocLink, PendingApprovalVersionId = @PendingApprovalVersionId, DocumentStatusId = @DocumentStatusId, ModifiedDate = GETDATE() WHERE Id = @id`);
      return res.json({ success: true, url: result.url, versionId: result.versionId || null, fileName: 'pending.pdf', message: 'PDF uploaded for approval', submitForApproval: true });
    }

    // Release path: upload to documents/{stableName}.pdf and set Released
    const releaseFileName = `${sanitize(docPrefix)}-${sanitize(group)}-${sanitize(docNumber)}-${sanitize(docType)}.${fileExtension}`;
    const folderPath = `companies/${companyId}/projects/${projectId}/documents`;
    const result = await uploadFile(req.file.buffer, releaseFileName, req.file.mimetype, folderPath, true);
    if (!result.success) {
      return res.status(500).json({ error: result.error });
    }
    const releasedStatusLookup = await pool.request()
      .input('StatusName', sql.NVarChar(150), 'Released')
      .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
    const releasedStatusId = releasedStatusLookup.recordset.length > 0 ? releasedStatusLookup.recordset[0].Id : null;
    await pool.request()
      .input('id', sql.Int, docId)
      .input('ReleaseDocLink', sql.NVarChar(500), result.url)
      .input('ReleaseDocVersionId', sql.NVarChar(100), result.versionId || null)
      .input('ReleasedBy', sql.NVarChar(100), (req.user && req.user.username) || 'system')
      .input('DocumentStatusId', sql.Int, releasedStatusId)
      .query(`UPDATE dbo.Documents SET ReleaseDocLink = @ReleaseDocLink, ReleaseDocVersionId = @ReleaseDocVersionId, DocumentStatusId = @DocumentStatusId, DateReleased = GETDATE(), ReleasedBy = @ReleasedBy, ModifiedDate = GETDATE() WHERE Id = @id`);
    res.json({ success: true, url: result.url, versionId: result.versionId || null, fileName: releaseFileName, message: 'Document released and PDF uploaded successfully' });
  } catch (error) {
    console.error('Document upload error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Replace document PDF with modified version from PageOrganizer (base64 body)
router.post('/document/:id/replace', requirePermission('documents', 'edit'), express.json({ limit: '100mb' }), async (req, res) => {
  try {
    const docId = req.params.id;
    const { pdfBase64 } = req.body;
    if (!pdfBase64) {
      return res.status(400).json({ error: 'No PDF data provided' });
    }
    const usePending = req.query?.usePending === 'true';

    const raw = pdfBase64.includes(',') ? pdfBase64.split(',')[1] : pdfBase64;
    const pdfBuffer = Buffer.from(raw, 'base64');

    const pool = await getPool();
    const docResult = await pool.request()
      .input('id', sql.Int, docId)
      .query(`SELECT d.ProjectId, d.DocNumber, d.[Group], d.DocTypeId,
                     d.ReleaseDocLink, d.PendingApprovalDocLink,
                     p.CompanyId, p.DocumentNumberPrefix
              FROM dbo.Documents d
              JOIN dbo.Projects p ON d.ProjectId = p.Id
              WHERE d.Id = @id`);

    if (docResult.recordset.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const doc = docResult.recordset[0];
    const currentBlobUrl = usePending ? doc.PendingApprovalDocLink : doc.ReleaseDocLink;
    if (!currentBlobUrl) {
      return res.status(404).json({ error: usePending ? 'No pending PDF to replace' : 'No released PDF to replace' });
    }

    const sanitize = (str) => (str || '').replace(/[^a-zA-Z0-9-]/g, '');
    let folderPath, fileName;
    if (usePending) {
      folderPath = `companies/${doc.CompanyId}/projects/${doc.ProjectId}/documents/${docId}`;
      fileName = 'pending.pdf';
    } else {
      folderPath = `companies/${doc.CompanyId}/projects/${doc.ProjectId}/documents`;
      fileName = `${sanitize(doc.DocumentNumberPrefix)}-${sanitize(doc.Group)}-${sanitize(doc.DocNumber)}-${sanitize(doc.DocTypeId)}.pdf`;
    }

    const result = await uploadFile(pdfBuffer, fileName, 'application/pdf', folderPath, true);
    if (!result.success) {
      return res.status(500).json({ error: result.error });
    }

    if (usePending) {
      await pool.request()
        .input('id', sql.Int, docId)
        .input('PendingApprovalDocLink', sql.NVarChar(500), result.url)
        .input('PendingApprovalVersionId', sql.NVarChar(100), result.versionId || null)
        .query('UPDATE dbo.Documents SET PendingApprovalDocLink = @PendingApprovalDocLink, PendingApprovalVersionId = @PendingApprovalVersionId, ModifiedDate = GETDATE() WHERE Id = @id');
    } else {
      await pool.request()
        .input('id', sql.Int, docId)
        .input('ReleaseDocLink', sql.NVarChar(500), result.url)
        .input('ReleaseDocVersionId', sql.NVarChar(100), result.versionId || null)
        .query('UPDATE dbo.Documents SET ReleaseDocLink = @ReleaseDocLink, ReleaseDocVersionId = @ReleaseDocVersionId, ModifiedDate = GETDATE() WHERE Id = @id');
    }

    res.json({
      success: true,
      versionId: result.versionId || null,
      message: 'Document PDF replaced successfully',
    });
  } catch (error) {
    console.error('Document replace error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Download pending PDF (for approval workflow: approvers and requester view current submission)
router.get('/document/:id/pending/download', requirePermission('documents', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT PendingApprovalDocLink, PendingApprovalVersionId FROM dbo.Documents WHERE Id = @id');
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const docUrl = result.recordset[0].PendingApprovalDocLink;
    const versionId = result.recordset[0].PendingApprovalVersionId || null;
    if (!docUrl) {
      return res.status(404).json({ error: 'No pending PDF for this document' });
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline');
    await streamFileToResponse(docUrl, res, versionId);
  } catch (error) {
    console.error('Document pending download error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// View document release PDF
router.get('/document/:id/view', requirePermission('documents', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT ReleaseDocLink, ReleaseDocVersionId FROM dbo.Documents WHERE Id = @id');
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const docUrl = result.recordset[0].ReleaseDocLink;
    const versionId = result.recordset[0].ReleaseDocVersionId || null;
    if (!docUrl) {
      return res.status(404).json({ error: 'No release PDF attached to this document' });
    }
    const sasUrl = await generateSasUrl(docUrl, 60, versionId);
    if (!sasUrl) {
      return res.status(500).json({ error: 'Failed to generate secure URL' });
    }
    res.json({ success: true, url: sasUrl, versionId, expiresIn: '60 minutes' });
  } catch (error) {
    console.error('Document view URL error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Proxy-download document release PDF (avoids CORS issues with direct blob access)
router.get('/document/:id/download', requirePermission('documents', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT ReleaseDocLink, ReleaseDocVersionId FROM dbo.Documents WHERE Id = @id');
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const docUrl = result.recordset[0].ReleaseDocLink;
    const versionId = result.recordset[0].ReleaseDocVersionId || null;
    if (!docUrl) {
      return res.status(404).json({ error: 'No release PDF attached to this document' });
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline');
    await streamFileToResponse(docUrl, res, versionId);
  } catch (error) {
    console.error('Document proxy download error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete document release PDF (restores status based on RevInternal)
router.delete('/document/:id', requirePermission('documents', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT ReleaseDocLink, RevInternal FROM dbo.Documents WHERE Id = @id');
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const docUrl = result.recordset[0].ReleaseDocLink;
    if (docUrl) {
      await deleteFile(docUrl);
    }
    const rev = (result.recordset[0].RevInternal || '').toUpperCase().trim();
    const isRevision = rev.length > 0 && rev !== 'A';
    const statusLookup = await pool.request()
      .input('StatusName', sql.NVarChar(150), isRevision ? 'In Revision' : 'In Progress')
      .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
    const rollbackStatusId = statusLookup.recordset.length > 0 ? statusLookup.recordset[0].Id : null;
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('DocumentStatusId', sql.Int, rollbackStatusId)
      .query('UPDATE dbo.Documents SET ReleaseDocLink = NULL, ReleaseDocVersionId = NULL, DocumentStatusId = @DocumentStatusId, ModifiedDate = GETDATE() WHERE Id = @id');
    res.json({ success: true, message: 'Release PDF deleted successfully' });
  } catch (error) {
    console.error('Document delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete pending PDF (clear PendingApprovalDocLink so user can re-upload; restores status based on RevInternal)
router.delete('/document/:id/pending', requirePermission('documents', 'edit'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT PendingApprovalDocLink, RevInternal FROM dbo.Documents WHERE Id = @id');
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const docUrl = result.recordset[0].PendingApprovalDocLink;
    if (docUrl) {
      await deleteFile(docUrl);
    }
    const rev = (result.recordset[0].RevInternal || '').toUpperCase().trim();
    const isRevision = rev.length > 0 && rev !== 'A';
    const statusLookup = await pool.request()
      .input('StatusName', sql.NVarChar(150), isRevision ? 'In Revision' : 'In Progress')
      .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
    const rollbackStatusId = statusLookup.recordset.length > 0 ? statusLookup.recordset[0].Id : null;
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('DocumentStatusId', sql.Int, rollbackStatusId)
      .query('UPDATE dbo.Documents SET PendingApprovalDocLink = NULL, PendingApprovalVersionId = NULL, DocumentStatusId = @DocumentStatusId, ModifiedDate = GETDATE() WHERE Id = @id');
    res.json({ success: true, message: 'Pending PDF removed' });
  } catch (error) {
    console.error('Document pending delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ===== RFI Attachments =====

// Upload attachment for an RFI
router.post('/rfi-attachment/:rfiId', requirePermission('rfis', 'create'), rfiAttachmentUpload.single('file'), async (req, res) => {
  try {
    const rfiId = req.params.rfiId;
    const attachmentType = req.body.attachmentType || 'Requestor';

    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    // Get the ProjectId, CompanyId, and Status for this RFI
    const pool = await getPool();
    const rfiResult = await pool.request()
      .input('rfiId', sql.Int, rfiId)
      .query(`SELECT r.ProjectId, p.CompanyId, r.Status 
              FROM dbo.RFIs r 
              JOIN dbo.Projects p ON r.ProjectId = p.Id 
              WHERE r.Id = @rfiId`);

    if (rfiResult.recordset.length === 0) {
      return res.status(404).json({ error: 'RFI not found' });
    }

    const rfiRow = rfiResult.recordset[0];
    if (rfiRow.Status === 'Closed') {
      return res.status(403).json({ error: 'Cannot add attachments to a Closed RFI.' });
    }

    const { ProjectId: projectId, CompanyId: companyId } = rfiRow;

    // Upload to blob storage with company/project folder structure
    const folderPath = `companies/${companyId}/projects/${projectId}/rfi-attachments`;
    const result = await uploadFile(
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
      folderPath
    );

    if (!result.success) {
      return res.status(500).json({ error: result.error });
    }

    // Insert into RFIAttachments table
    const insertResult = await pool.request()
      .input('RFIId', sql.Int, rfiId)
      .input('AttachmentType', sql.NVarChar(50), attachmentType)
      .input('FileName', sql.NVarChar(500), req.file.originalname)
      .input('FileUrl', sql.NVarChar(1000), result.url)
      .input('UploadedBy', sql.NVarChar(100), (req.user && req.user.username) || 'system')
      .query(`
        INSERT INTO dbo.RFIAttachments (RFIId, AttachmentType, FileName, FileUrl, UploadedBy)
        OUTPUT INSERTED.*
        VALUES (@RFIId, @AttachmentType, @FileName, @FileUrl, @UploadedBy)
      `);

    res.status(201).json({
      success: true,
      attachment: insertResult.recordset[0],
      message: 'Attachment uploaded successfully'
    });
  } catch (error) {
    console.error('RFI attachment upload error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get all attachments for an RFI
router.get('/rfi-attachment/:rfiId', requirePermission('rfis', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('RFIId', sql.Int, req.params.rfiId)
      .query('SELECT * FROM dbo.RFIAttachments WHERE RFIId = @RFIId ORDER BY AttachmentType, Id');

    res.json(result.recordset);
  } catch (error) {
    console.error('Get RFI attachments error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// View (get SAS URL for) a specific RFI attachment
router.get('/rfi-attachment/view/:id', requirePermission('rfis', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT FileUrl, FileName FROM dbo.RFIAttachments WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Attachment not found' });
    }

    const fileUrl = result.recordset[0].FileUrl;
    const sasUrl = await generateSasUrl(fileUrl, 60);

    if (!sasUrl) {
      return res.status(500).json({ error: 'Failed to generate secure URL' });
    }

    res.json({ success: true, url: sasUrl, fileName: result.recordset[0].FileName, expiresIn: '60 minutes' });
  } catch (error) {
    console.error('RFI attachment view error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Download/proxy an RFI attachment (serves file bytes through server to avoid CORS)
router.get('/rfi-attachment/download/:id', requirePermission('rfis', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT FileUrl, FileName FROM dbo.RFIAttachments WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Attachment not found' });
    }

    const fileUrl = result.recordset[0].FileUrl;
    const fileName = result.recordset[0].FileName;

    // Download file bytes directly from Azure using SDK (no CORS issues)
    const buffer = await downloadFileBuffer(fileUrl);

    // Set appropriate headers
    const ext = (fileName || '').toLowerCase().split('.').pop();
    const mimeMap = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif' };
    const contentType = mimeMap[ext] || 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(fileName)}"`);

    res.send(buffer);
  } catch (error) {
    console.error('RFI attachment download error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete an RFI attachment
router.delete('/rfi-attachment/:id', requirePermission('rfis', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`SELECT a.FileUrl, r.Status AS RfiStatus 
              FROM dbo.RFIAttachments a 
              JOIN dbo.RFIs r ON a.RFIId = r.Id 
              WHERE a.Id = @id`);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Attachment not found' });
    }

    if (result.recordset[0].RfiStatus === 'Closed') {
      return res.status(403).json({ error: 'Cannot delete attachments from a Closed RFI.' });
    }

    const fileUrl = result.recordset[0].FileUrl;
    if (fileUrl) {
      await deleteFile(fileUrl);
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.RFIAttachments WHERE Id = @id');

    res.json({ success: true, message: 'Attachment deleted successfully' });
  } catch (error) {
    console.error('RFI attachment delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ===== Submittal Attachments =====

// Upload attachment for a Submittal
router.post('/submittal-attachment/:submittalId', requirePermission('submittals', 'create'), rfiAttachmentUpload.single('file'), async (req, res) => {
  try {
    const submittalId = req.params.submittalId;
    const attachmentType = req.body.attachmentType || 'Response';

    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    // Get the ProjectId and CompanyId for this Submittal
    const pool = await getPool();
    const submittalResult = await pool.request()
      .input('submittalId', sql.Int, submittalId)
      .query(`SELECT s.ProjectId, p.CompanyId 
              FROM dbo.SubmittalItems s 
              JOIN dbo.Projects p ON s.ProjectId = p.Id 
              WHERE s.Id = @submittalId`);

    if (submittalResult.recordset.length === 0) {
      return res.status(404).json({ error: 'Submittal not found' });
    }

    const { ProjectId: projectId, CompanyId: companyId } = submittalResult.recordset[0];

    // Upload to blob storage with company/project folder structure
    const folderPath = `companies/${companyId}/projects/${projectId}/submittal-attachments`;
    const result = await uploadFile(
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
      folderPath
    );

    if (!result.success) {
      return res.status(500).json({ error: result.error });
    }

    // Insert into SubmittalAttachments table
    const insertResult = await pool.request()
      .input('SubmittalItemId', sql.Int, submittalId)
      .input('AttachmentType', sql.NVarChar(50), attachmentType)
      .input('FileName', sql.NVarChar(500), req.file.originalname)
      .input('BlobUrl', sql.NVarChar(1000), result.url)
      .input('CreatedBy', sql.NVarChar(100), (req.user && req.user.username) || 'system')
      .query(`
        INSERT INTO dbo.SubmittalAttachments (SubmittalItemId, AttachmentType, FileName, BlobUrl, CreatedBy)
        OUTPUT INSERTED.*
        VALUES (@SubmittalItemId, @AttachmentType, @FileName, @BlobUrl, @CreatedBy)
      `);

    res.status(201).json({
      success: true,
      attachment: insertResult.recordset[0],
      message: 'Attachment uploaded successfully'
    });
  } catch (error) {
    console.error('Submittal attachment upload error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get all attachments for a Submittal
router.get('/submittal-attachment/:submittalId', requirePermission('submittals', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('SubmittalItemId', sql.Int, req.params.submittalId)
      .query('SELECT * FROM dbo.SubmittalAttachments WHERE SubmittalItemId = @SubmittalItemId ORDER BY AttachmentType, Id');

    res.json(result.recordset);
  } catch (error) {
    console.error('Get Submittal attachments error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Download/proxy a Submittal attachment (serves file bytes through server to avoid CORS)
router.get('/submittal-attachment/download/:id', requirePermission('submittals', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT BlobUrl, FileName FROM dbo.SubmittalAttachments WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Attachment not found' });
    }

    const fileUrl = result.recordset[0].BlobUrl;
    const fileName = result.recordset[0].FileName;

    // Download file bytes directly from Azure using SDK (no CORS issues)
    const buffer = await downloadFileBuffer(fileUrl);

    // Set appropriate headers
    const ext = (fileName || '').toLowerCase().split('.').pop();
    const mimeMap = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif' };
    const contentType = mimeMap[ext] || 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(fileName)}"`);

    res.send(buffer);
  } catch (error) {
    console.error('Submittal attachment download error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// View (get SAS URL for) a specific Submittal attachment
router.get('/submittal-attachment/view/:id', requirePermission('submittals', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT BlobUrl, FileName FROM dbo.SubmittalAttachments WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Attachment not found' });
    }

    const fileUrl = result.recordset[0].BlobUrl;
    const sasUrl = await generateSasUrl(fileUrl, 60);

    if (!sasUrl) {
      return res.status(500).json({ error: 'Failed to generate secure URL' });
    }

    res.json({ success: true, url: sasUrl, fileName: result.recordset[0].FileName, expiresIn: '60 minutes' });
  } catch (error) {
    console.error('Submittal attachment view error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete a Submittal attachment
router.delete('/submittal-attachment/:id', requirePermission('submittals', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT BlobUrl FROM dbo.SubmittalAttachments WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Attachment not found' });
    }

    const fileUrl = result.recordset[0].BlobUrl;
    if (fileUrl) {
      await deleteFile(fileUrl);
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.SubmittalAttachments WHERE Id = @id');

    res.json({ success: true, message: 'Attachment deleted successfully' });
  } catch (error) {
    console.error('Submittal attachment delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ===== Letter Content (SFDT) =====

// Save SFDT document content for a letter
router.post('/letter-content/:letterId', requirePermission('letters', 'edit'), express.json({ limit: '50mb' }), async (req, res) => {
  try {
    const letterId = req.params.letterId;
    const sfdtContent = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    const pool = await getPool();

    const letterResult = await pool.request()
      .input('id', sql.Int, letterId)
      .query(`SELECT l.ProjectId, p.CompanyId FROM dbo.Letters l JOIN dbo.Projects p ON l.ProjectId = p.Id WHERE l.Id = @id`);
    if (letterResult.recordset.length === 0) {
      return res.status(404).json({ error: 'Letter not found' });
    }
    const { ProjectId: projectId, CompanyId: companyId } = letterResult.recordset[0];

    const folderPath = `companies/${companyId}/projects/${projectId}/letters/content`;
    const fileName = `letter-${letterId}.sfdt`;
    const buffer = Buffer.from(sfdtContent, 'utf-8');
    const result = await uploadFile(buffer, fileName, 'application/json', folderPath, true);
    if (!result.success) {
      return res.status(500).json({ error: result.error });
    }

    await pool.request()
      .input('id', sql.Int, letterId)
      .input('ContentBlobUrl', sql.NVarChar(500), result.url)
      .input('ModifiedBy', sql.NVarChar(100), (req.user && req.user.username) || 'system')
      .query('UPDATE dbo.Letters SET ContentBlobUrl = @ContentBlobUrl, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @id');

    res.json({ success: true, url: result.url });
  } catch (error) {
    console.error('Letter content save error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get SAS URL for letter SFDT content
router.get('/letter-content/:letterId/view', requirePermission('letters', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.letterId)
      .query('SELECT ContentBlobUrl FROM dbo.Letters WHERE Id = @id');
    if (result.recordset.length === 0) return res.status(404).json({ error: 'Letter not found' });
    const url = result.recordset[0].ContentBlobUrl;
    if (!url) return res.status(404).json({ error: 'No content saved for this letter' });
    const sasUrl = await generateSasUrl(url, 60);
    if (!sasUrl) return res.status(500).json({ error: 'Failed to generate secure URL' });
    res.json({ success: true, url: sasUrl, expiresIn: '60 minutes' });
  } catch (error) {
    console.error('Letter content view error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ===== Letter Attachments =====

router.post('/letter-attachment/:letterId', requirePermission('letters', 'create'), rfiAttachmentUpload.single('file'), async (req, res) => {
  try {
    const letterId = req.params.letterId;
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const pool = await getPool();
    const letterResult = await pool.request()
      .input('id', sql.Int, letterId)
      .query(`SELECT l.ProjectId, p.CompanyId FROM dbo.Letters l JOIN dbo.Projects p ON l.ProjectId = p.Id WHERE l.Id = @id`);
    if (letterResult.recordset.length === 0) return res.status(404).json({ error: 'Letter not found' });

    const { ProjectId: projectId, CompanyId: companyId } = letterResult.recordset[0];
    const folderPath = `companies/${companyId}/projects/${projectId}/letters/attachments`;
    const result = await uploadFile(req.file.buffer, req.file.originalname, req.file.mimetype, folderPath);
    if (!result.success) return res.status(500).json({ error: result.error });

    const attachmentType = req.body.attachmentType || 'Attachment';
    const insertResult = await pool.request()
      .input('LetterId', sql.Int, letterId)
      .input('FileName', sql.NVarChar(500), req.file.originalname)
      .input('FileSize', sql.Int, req.file.size)
      .input('ContentType', sql.NVarChar(100), req.file.mimetype)
      .input('BlobUrl', sql.NVarChar(500), result.url)
      .input('AttachmentType', sql.NVarChar(50), attachmentType)
      .input('CreatedBy', sql.NVarChar(100), (req.user && req.user.username) || 'system')
      .query(`
        INSERT INTO dbo.LetterAttachments (LetterId, FileName, FileSize, ContentType, BlobUrl, AttachmentType, CreatedBy)
        OUTPUT INSERTED.*
        VALUES (@LetterId, @FileName, @FileSize, @ContentType, @BlobUrl, @AttachmentType, @CreatedBy)
      `);

    res.status(201).json({ success: true, attachment: insertResult.recordset[0] });
  } catch (error) {
    console.error('Letter attachment upload error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/letter-attachment/:letterId', requirePermission('letters', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('LetterId', sql.Int, req.params.letterId)
      .query('SELECT * FROM dbo.LetterAttachments WHERE LetterId = @LetterId ORDER BY Id');
    res.json(result.recordset);
  } catch (error) {
    console.error('Get letter attachments error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/letter-attachment/view/:id', requirePermission('letters', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT BlobUrl, FileName FROM dbo.LetterAttachments WHERE Id = @id');
    if (result.recordset.length === 0) return res.status(404).json({ error: 'Attachment not found' });
    const sasUrl = await generateSasUrl(result.recordset[0].BlobUrl, 60);
    if (!sasUrl) return res.status(500).json({ error: 'Failed to generate secure URL' });
    res.json({ success: true, url: sasUrl, fileName: result.recordset[0].FileName, expiresIn: '60 minutes' });
  } catch (error) {
    console.error('Letter attachment view error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/letter-attachment/:id', requirePermission('letters', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT BlobUrl FROM dbo.LetterAttachments WHERE Id = @id');
    if (result.recordset.length === 0) return res.status(404).json({ error: 'Attachment not found' });
    if (result.recordset[0].BlobUrl) await deleteFile(result.recordset[0].BlobUrl);
    await pool.request().input('id', sql.Int, req.params.id).query('DELETE FROM dbo.LetterAttachments WHERE Id = @id');
    res.json({ success: true });
  } catch (error) {
    console.error('Letter attachment delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ===== Letter PDF (main document) =====

router.post('/letter/:letterId', requirePermission('letters', 'edit'), upload.single('file'), async (req, res) => {
  try {
    const letterId = req.params.letterId;
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const pool = await getPool();
    const letterResult = await pool.request()
      .input('id', sql.Int, letterId)
      .query(`SELECT l.ProjectId, l.ContentBlobUrl, p.CompanyId FROM dbo.Letters l JOIN dbo.Projects p ON l.ProjectId = p.Id WHERE l.Id = @id`);
    if (letterResult.recordset.length === 0) return res.status(404).json({ error: 'Letter not found' });

    const { ProjectId: projectId, CompanyId: companyId, ContentBlobUrl: oldUrl } = letterResult.recordset[0];
    if (oldUrl) await deleteFile(oldUrl);

    const folderPath = `companies/${companyId}/projects/${projectId}/letters/documents`;
    const result = await uploadFile(req.file.buffer, req.file.originalname, req.file.mimetype, folderPath);
    if (!result.success) return res.status(500).json({ error: result.error });

    await pool.request()
      .input('id', sql.Int, letterId)
      .input('ContentBlobUrl', sql.NVarChar(500), result.url)
      .input('ModifiedBy', sql.NVarChar(100), (req.user && req.user.username) || 'system')
      .query('UPDATE dbo.Letters SET ContentBlobUrl = @ContentBlobUrl, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @id');

    res.json({ success: true, url: result.url });
  } catch (error) {
    console.error('Letter PDF upload error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/letter/:letterId/view', requirePermission('letters', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.letterId)
      .query('SELECT ContentBlobUrl FROM dbo.Letters WHERE Id = @id');
    if (result.recordset.length === 0) return res.status(404).json({ error: 'Letter not found' });
    const url = result.recordset[0].ContentBlobUrl;
    if (!url) return res.status(404).json({ error: 'No document uploaded for this letter' });
    const sasUrl = await generateSasUrl(url, 60);
    if (!sasUrl) return res.status(500).json({ error: 'Failed to generate secure URL' });
    res.json({ success: true, url: sasUrl, expiresIn: '60 minutes' });
  } catch (error) {
    console.error('Letter view error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/letter/:letterId', requirePermission('letters', 'admin'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.letterId)
      .query('SELECT ContentBlobUrl FROM dbo.Letters WHERE Id = @id');
    if (result.recordset.length === 0) return res.status(404).json({ error: 'Letter not found' });
    const url = result.recordset[0].ContentBlobUrl;
    if (url) await deleteFile(url);
    await pool.request()
      .input('id', sql.Int, req.params.letterId)
      .input('ModifiedBy', sql.NVarChar(100), (req.user && req.user.username) || 'system')
      .query('UPDATE dbo.Letters SET ContentBlobUrl = NULL, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @id');
    res.json({ success: true });
  } catch (error) {
    console.error('Letter PDF delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ===== User Signatures =====

const signatureUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed for signatures'), false);
  }
});

router.post('/user-signature', requirePermission('users', 'view'), signatureUpload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const username = (req.user && req.user.username) || 'system';

    const pool = await getPool();
    const userRow = await pool.request()
      .input('uname', sql.NVarChar(256), username)
      .query("SELECT TOP 1 Id FROM dbo.Users WHERE Username = @uname OR Email = @uname");
    if (userRow.recordset.length === 0) return res.status(400).json({ error: 'User not found' });
    const userId = userRow.recordset[0].Id;

    // Delete old signature blob if exists
    const existing = await pool.request()
      .input('userId', sql.Int, userId)
      .query('SELECT BlobUrl FROM dbo.UserSignatures WHERE UserId = @userId');
    if (existing.recordset.length > 0 && existing.recordset[0].BlobUrl) {
      await deleteFile(existing.recordset[0].BlobUrl);
    }

    const folderPath = 'signatures';
    const result = await uploadFile(req.file.buffer, `sig-${userId}.png`, req.file.mimetype, folderPath, true);
    if (!result.success) return res.status(500).json({ error: result.error });

    if (existing.recordset.length > 0) {
      await pool.request()
        .input('userId', sql.Int, userId)
        .input('BlobUrl', sql.NVarChar(500), result.url)
        .query('UPDATE dbo.UserSignatures SET BlobUrl = @BlobUrl, IsActive = 1, CreatedDate = GETDATE() WHERE UserId = @userId');
    } else {
      await pool.request()
        .input('UserId', sql.Int, userId)
        .input('BlobUrl', sql.NVarChar(500), result.url)
        .input('CreatedBy', sql.NVarChar(100), username)
        .query('INSERT INTO dbo.UserSignatures (UserId, BlobUrl, CreatedBy) VALUES (@UserId, @BlobUrl, @CreatedBy)');
    }

    res.json({ success: true, url: result.url });
  } catch (error) {
    console.error('User signature upload error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/user-signature/:userId/view', requirePermission('users', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('userId', sql.Int, req.params.userId)
      .query('SELECT BlobUrl FROM dbo.UserSignatures WHERE UserId = @userId AND IsActive = 1');
    if (result.recordset.length === 0) return res.status(404).json({ error: 'No signature found' });
    const sasUrl = await generateSasUrl(result.recordset[0].BlobUrl, 60);
    if (!sasUrl) return res.status(500).json({ error: 'Failed to generate secure URL' });
    res.json({ success: true, url: sasUrl, expiresIn: '60 minutes' });
  } catch (error) {
    console.error('User signature view error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── Design of Record (PowerPoint/PDF on DesignReviews) ───

// Upload design of record file (POST at same base path as download for consistency)
router.post('/design-review/:reviewId/design-of-record/upload', requirePermission('designreviews', 'edit'), designOfRecordMulter.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const pool = await getPool();
    const username = (req.user && req.user.username) || 'system';
    const id = parseInt(req.params.reviewId, 10);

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
    console.error('POST /api/upload/design-review/:reviewId/design-of-record/upload error:', err);
    res.status(500).json({ error: err.message || 'Failed to upload design of record' });
  }
});

// Download/stream design of record file for a design review
router.get('/design-review/:reviewId/design-of-record/download', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const { reviewId } = req.params;

    const result = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .query('SELECT DesignOfRecordFileName, DesignOfRecordBlobUrl, DesignOfRecordVersionId FROM dbo.DesignReviews WHERE Id = @reviewId');

    if (result.recordset.length === 0 || !result.recordset[0].DesignOfRecordBlobUrl) {
      return res.status(404).json({ error: 'No design of record file found for this review' });
    }

    const row = result.recordset[0];
    const ext = (row.DesignOfRecordFileName || '').toLowerCase();
    let contentType = 'application/octet-stream';
    if (ext.endsWith('.pdf')) contentType = 'application/pdf';
    else if (ext.endsWith('.pptx')) contentType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    else if (ext.endsWith('.ppt')) contentType = 'application/vnd.ms-powerpoint';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(row.DesignOfRecordFileName || 'design-of-record')}"`);
    await streamFileToResponse(row.DesignOfRecordBlobUrl, res, row.DesignOfRecordVersionId);
  } catch (error) {
    console.error('Design of record download error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── Design Review Document PDFs (drDocId = DesignReviewDocuments.Id) ───

// Download/stream PDF for a document in a design review
router.get('/design-review-document/:reviewId/:drDocId/download', requirePermission('designreviews', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const { reviewId, drDocId } = req.params;

    const result = await pool.request()
      .input('reviewId', sql.Int, reviewId)
      .input('drDocId', sql.Int, drDocId)
      .query('SELECT PdfBlobUrl, PdfVersionId FROM dbo.DesignReviewDocuments WHERE DesignReviewId = @reviewId AND Id = @drDocId');

    if (result.recordset.length === 0 || !result.recordset[0].PdfBlobUrl) {
      return res.status(404).json({ error: 'No PDF found for this document in this review' });
    }

    const pdfUrl = result.recordset[0].PdfBlobUrl;
    const pdfVersionId = result.recordset[0].PdfVersionId || null;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline');
    await streamFileToResponse(pdfUrl, res, pdfVersionId);
  } catch (error) {
    console.error('Design review document download error:', error?.message || error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to load document. The file may be missing or storage is unavailable.' });
    }
  }
});

module.exports = router;
