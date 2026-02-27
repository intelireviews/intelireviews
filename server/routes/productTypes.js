const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// Ensure "General" product type exists (needed for groups starting with 0)
async function ensureMigrations() {
  try {
    const pool = await getPool();
    const check = await pool.request()
      .query("SELECT 1 AS found FROM dbo.ProductTypes WHERE Name = 'General'");
    if (check.recordset.length === 0) {
      await pool.request().query(`
        INSERT INTO dbo.ProductTypes (ProductTypeCode, Name, WBSNumber, Status, CreatedBy, ModifiedBy)
        VALUES ('GEN0', 'General', '00-000', 'Active', 'system', 'system')
      `);
      console.log('ProductTypes: seeded General (00-000)');
    }
  } catch (err) {
    console.error('ProductTypes ensureMigrations error:', err);
  }
}
ensureMigrations();

// GET all product types
router.get('/', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(
      'SELECT Id, ProductTypeCode, Name, WBSNumber, Status, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.ProductTypes ORDER BY ProductTypeCode'
    );
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/product-types error:', err);
    res.status(500).json({ error: 'Failed to fetch product types' });
  }
});

// GET single product type by ID
router.get('/:id', requirePermission('reference_data', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id, ProductTypeCode, Name, WBSNumber, Status, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate FROM dbo.ProductTypes WHERE Id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Product type not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/product-types/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch product type' });
  }
});

// POST create new product type
router.post('/', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { ProductTypeCode, Name, WBSNumber, Status } = req.body;
    const username = getUsername(req);

    if (!ProductTypeCode || !Name || !WBSNumber) {
      return res.status(400).json({ error: 'ProductTypeCode, Name, and WBSNumber are required' });
    }

    const pool = await getPool();

    // Check for duplicate ProductTypeCode
    const dupCode = await pool.request()
      .input('ProductTypeCode', sql.NVarChar(10), ProductTypeCode)
      .query('SELECT Id FROM dbo.ProductTypes WHERE ProductTypeCode = @ProductTypeCode');
    if (dupCode.recordset.length > 0) {
      return res.status(409).json({ error: `Product type code '${ProductTypeCode}' already exists` });
    }

    // Check for duplicate Name
    const dupName = await pool.request()
      .input('Name', sql.NVarChar(100), Name)
      .query('SELECT Id FROM dbo.ProductTypes WHERE Name = @Name');
    if (dupName.recordset.length > 0) {
      return res.status(409).json({ error: `Product type name '${Name}' already exists` });
    }

    const result = await pool.request()
      .input('ProductTypeCode', sql.NVarChar(10), ProductTypeCode)
      .input('Name', sql.NVarChar(100), Name)
      .input('WBSNumber', sql.NVarChar(20), WBSNumber)
      .input('Status', sql.NVarChar(50), Status || 'Active')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.ProductTypes (ProductTypeCode, Name, WBSNumber, Status, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@ProductTypeCode, @Name, @WBSNumber, @Status, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/product-types error:', err);
    res.status(500).json({ error: 'Failed to create product type' });
  }
});

// PUT update product type
router.put('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const { ProductTypeCode, Name, WBSNumber, Status } = req.body;
    const username = getUsername(req);

    if (!ProductTypeCode || !Name || !WBSNumber) {
      return res.status(400).json({ error: 'ProductTypeCode, Name, and WBSNumber are required' });
    }

    const pool = await getPool();

    // Check for duplicate ProductTypeCode (excluding current)
    const dupCode = await pool.request()
      .input('ProductTypeCode', sql.NVarChar(10), ProductTypeCode)
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id FROM dbo.ProductTypes WHERE ProductTypeCode = @ProductTypeCode AND Id != @id');
    if (dupCode.recordset.length > 0) {
      return res.status(409).json({ error: `Product type code '${ProductTypeCode}' already exists` });
    }

    // Check for duplicate Name (excluding current)
    const dupName = await pool.request()
      .input('Name', sql.NVarChar(100), Name)
      .input('id2', sql.Int, req.params.id)
      .query('SELECT Id FROM dbo.ProductTypes WHERE Name = @Name AND Id != @id2');
    if (dupName.recordset.length > 0) {
      return res.status(409).json({ error: `Product type name '${Name}' already exists` });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ProductTypeCode', sql.NVarChar(10), ProductTypeCode)
      .input('Name', sql.NVarChar(100), Name)
      .input('WBSNumber', sql.NVarChar(20), WBSNumber)
      .input('Status', sql.NVarChar(50), Status || 'Active')
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.ProductTypes 
        SET ProductTypeCode = @ProductTypeCode, 
            Name = @Name, 
            WBSNumber = @WBSNumber,
            Status = @Status,
            ModifiedBy = @ModifiedBy,
            ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Product type not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/product-types/:id error:', err);
    res.status(500).json({ error: 'Failed to update product type' });
  }
});

// DELETE product type
router.delete('/:id', requirePermission('reference_data', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();

    // Check if any WBS items or tasks reference this product type
    const usageCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT 
          (SELECT COUNT(*) FROM dbo.WBSItems WHERE ProductTypeId = @id) +
          (SELECT COUNT(*) FROM dbo.ProjectTasks WHERE ProductTypeId = @id) AS cnt
      `);
    const usageCount = usageCheck.recordset[0].cnt;
    if (usageCount > 0) {
      return res.status(409).json({
        error: `Cannot delete product type — it is assigned to ${usageCount} WBS item(s) or task(s). Set its Status to 'Inactive' instead.`
      });
    }

    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query('UPDATE dbo.ProductTypes SET ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @id');

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.ProductTypes WHERE Id = @id');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Product type not found' });
    }
    res.json({ message: 'Product type deleted successfully', deletedBy: username });
  } catch (err) {
    console.error('DELETE /api/product-types/:id error:', err);
    res.status(500).json({ error: 'Failed to delete product type' });
  }
});

module.exports = router;
