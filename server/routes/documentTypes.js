const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// GET all document types
router.get('/', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(
      'SELECT Id, Type, TypeDescription, ADMSType, ADMSTypeDescription, State, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.DocumentTypes ORDER BY Id'
    );
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/document-types error:', err);
    res.status(500).json({ error: 'Failed to fetch document types' });
  }
});

// GET single document type by ID
router.get('/:id', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id, Type, TypeDescription, ADMSType, ADMSTypeDescription, State, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.DocumentTypes WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Document type not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/document-types/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch document type' });
  }
});

// POST create new document type
router.post('/', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { Type, TypeDescription, ADMSType, ADMSTypeDescription, State } = req.body;
    const username = getUsername(req);

    if (!Type || !TypeDescription || !ADMSType || !ADMSTypeDescription) {
      return res.status(400).json({ error: 'Type, TypeDescription, ADMSType, and ADMSTypeDescription are required' });
    }

    const pool = await getPool();

    // Check for duplicate Type
    const dupCheck = await pool.request()
      .input('Type', sql.NVarChar(150), Type)
      .query('SELECT Id FROM dbo.DocumentTypes WHERE Type = @Type');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Document type '${Type}' already exists` });
    }

    const result = await pool.request()
      .input('Type', sql.NVarChar(150), Type)
      .input('TypeDescription', sql.NVarChar(255), TypeDescription)
      .input('ADMSType', sql.NVarChar(120), ADMSType)
      .input('ADMSTypeDescription', sql.NVarChar(255), ADMSTypeDescription)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.DocumentTypes (Type, TypeDescription, ADMSType, ADMSTypeDescription, State, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@Type, @TypeDescription, @ADMSType, @ADMSTypeDescription, @State, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/document-types error:', err);
    res.status(500).json({ error: 'Failed to create document type' });
  }
});

// PUT update document type
router.put('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { Type, TypeDescription, ADMSType, ADMSTypeDescription, State } = req.body;
    const username = getUsername(req);

    if (!Type || !TypeDescription || !ADMSType || !ADMSTypeDescription) {
      return res.status(400).json({ error: 'Type, TypeDescription, ADMSType, and ADMSTypeDescription are required' });
    }

    const pool = await getPool();

    // Check for duplicate Type (excluding current)
    const dupCheck = await pool.request()
      .input('Type', sql.NVarChar(150), Type)
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id FROM dbo.DocumentTypes WHERE Type = @Type AND Id != @id');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Document type '${Type}' already exists` });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('Type', sql.NVarChar(150), Type)
      .input('TypeDescription', sql.NVarChar(255), TypeDescription)
      .input('ADMSType', sql.NVarChar(120), ADMSType)
      .input('ADMSTypeDescription', sql.NVarChar(255), ADMSTypeDescription)
      .input('State', sql.NVarChar(50), State || 'Active')
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.DocumentTypes 
        SET Type = @Type, 
            TypeDescription = @TypeDescription, 
            ADMSType = @ADMSType, 
            ADMSTypeDescription = @ADMSTypeDescription, 
            State = @State,
            ModifiedBy = @ModifiedBy,
            ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Document type not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/document-types/:id error:', err);
    res.status(500).json({ error: 'Failed to update document type' });
  }
});

// DELETE document type
router.delete('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();

    // Check if any documents reference this document type
    const typeResult = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT [Type] FROM dbo.DocumentTypes WHERE Id = @id');

    if (typeResult.recordset.length === 0) {
      return res.status(404).json({ error: 'Document type not found' });
    }

    const typeName = typeResult.recordset[0].Type;
    const usageCheck = await pool.request()
      .input('typeName', sql.NVarChar(150), typeName)
      .query('SELECT COUNT(*) AS cnt FROM dbo.Documents WHERE DocTypeId = @typeName');
    const usageCount = usageCheck.recordset[0].cnt;
    if (usageCount > 0) {
      return res.status(409).json({
        error: `Cannot delete document type "${typeName}" — it is assigned to ${usageCount} document(s). Set its State to 'Inactive' instead.`
      });
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query('UPDATE dbo.DocumentTypes SET ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @id');

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.DocumentTypes WHERE Id = @id');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Document type not found' });
    }
    res.json({ message: 'Document type deleted successfully', deletedBy: username });
  } catch (err) {
    console.error('DELETE /api/document-types/:id error:', err);
    res.status(500).json({ error: 'Failed to delete document type' });
  }
});

module.exports = router;
