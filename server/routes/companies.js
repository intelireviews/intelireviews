const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const guestUsers = require('./guestUsers');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// GET all companies
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT Id, CompanyName, CompanyCode, Address, City, State, ZipCode, Country, Phone, Email, Website, IsActive, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate
      FROM dbo.Companies
      ORDER BY CompanyName
    `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/companies error:', err);
    res.status(500).json({ error: 'Failed to fetch companies' });
  }
});

// GET single company by ID
router.get('/:id', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT Id, CompanyName, CompanyCode, Address, City, State, ZipCode, Country, Phone, Email, Website, IsActive, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate
        FROM dbo.Companies
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Company not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('GET /api/companies/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch company' });
  }
});

// POST create new company
router.post('/', async (req, res) => {
  try {
    const { CompanyName, CompanyCode, Address, City, State, ZipCode, Country, Phone, Email, Website, IsActive } = req.body;
    const username = getUsername(req);

    if (!CompanyName) {
      return res.status(400).json({ error: 'CompanyName is required' });
    }

    const pool = await getPool();

    // Check for duplicate company name
    const dupCheck = await pool.request()
      .input('CompanyName', sql.NVarChar(200), CompanyName)
      .query('SELECT Id FROM dbo.Companies WHERE CompanyName = @CompanyName');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Company '${CompanyName}' already exists` });
    }

    // Check for duplicate company code if provided
    if (CompanyCode) {
      const codeCheck = await pool.request()
        .input('CompanyCode', sql.NVarChar(50), CompanyCode)
        .query('SELECT Id FROM dbo.Companies WHERE CompanyCode = @CompanyCode');
      if (codeCheck.recordset.length > 0) {
        return res.status(409).json({ error: `Company code '${CompanyCode}' already exists` });
      }
    }

    const result = await pool.request()
      .input('CompanyName', sql.NVarChar(200), CompanyName)
      .input('CompanyCode', sql.NVarChar(50), CompanyCode || null)
      .input('Address', sql.NVarChar(500), Address || null)
      .input('City', sql.NVarChar(100), City || null)
      .input('State', sql.NVarChar(50), State || null)
      .input('ZipCode', sql.NVarChar(20), ZipCode || null)
      .input('Country', sql.NVarChar(100), Country || null)
      .input('Phone', sql.NVarChar(50), Phone || null)
      .input('Email', sql.NVarChar(200), Email || null)
      .input('Website', sql.NVarChar(200), Website || null)
      .input('IsActive', sql.Bit, IsActive !== false ? 1 : 0)
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.Companies (CompanyName, CompanyCode, Address, City, State, ZipCode, Country, Phone, Email, Website, IsActive, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@CompanyName, @CompanyCode, @Address, @City, @State, @ZipCode, @Country, @Phone, @Email, @Website, @IsActive, @CreatedBy, @CreatedBy)
      `);

    const company = result.recordset[0];
    try {
      await guestUsers.provisionNewCompany(company.Id, company.CompanyName, req.user && req.user.oid);
    } catch (provisionErr) {
      console.error('Company provisioning (AD group + admin) failed for company', company.Id, provisionErr.message);
    }

    res.status(201).json(company);
  } catch (err) {
    console.error('POST /api/companies error:', err);
    res.status(500).json({ error: 'Failed to create company' });
  }
});

// PUT update company
router.put('/:id', async (req, res) => {
  try {
    const { CompanyName, CompanyCode, Address, City, State, ZipCode, Country, Phone, Email, Website, IsActive } = req.body;
    const username = getUsername(req);

    if (!CompanyName) {
      return res.status(400).json({ error: 'CompanyName is required' });
    }

    const pool = await getPool();

    // Check for duplicate company name (excluding current)
    const dupCheck = await pool.request()
      .input('CompanyName', sql.NVarChar(200), CompanyName)
      .input('id', sql.Int, req.params.id)
      .query('SELECT Id FROM dbo.Companies WHERE CompanyName = @CompanyName AND Id != @id');
    if (dupCheck.recordset.length > 0) {
      return res.status(409).json({ error: `Company '${CompanyName}' already exists` });
    }

    // Check for duplicate company code if provided (excluding current)
    if (CompanyCode) {
      const codeCheck = await pool.request()
        .input('CompanyCode', sql.NVarChar(50), CompanyCode)
        .input('id', sql.Int, req.params.id)
        .query('SELECT Id FROM dbo.Companies WHERE CompanyCode = @CompanyCode AND Id != @id');
      if (codeCheck.recordset.length > 0) {
        return res.status(409).json({ error: `Company code '${CompanyCode}' already exists` });
      }
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('CompanyName', sql.NVarChar(200), CompanyName)
      .input('CompanyCode', sql.NVarChar(50), CompanyCode || null)
      .input('Address', sql.NVarChar(500), Address || null)
      .input('City', sql.NVarChar(100), City || null)
      .input('State', sql.NVarChar(50), State || null)
      .input('ZipCode', sql.NVarChar(20), ZipCode || null)
      .input('Country', sql.NVarChar(100), Country || null)
      .input('Phone', sql.NVarChar(50), Phone || null)
      .input('Email', sql.NVarChar(200), Email || null)
      .input('Website', sql.NVarChar(200), Website || null)
      .input('IsActive', sql.Bit, IsActive !== false ? 1 : 0)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.Companies
        SET CompanyName = @CompanyName,
            CompanyCode = @CompanyCode,
            Address = @Address,
            City = @City,
            State = @State,
            ZipCode = @ZipCode,
            Country = @Country,
            Phone = @Phone,
            Email = @Email,
            Website = @Website,
            IsActive = @IsActive,
            ModifiedBy = @ModifiedBy,
            ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Company not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/companies/:id error:', err);
    res.status(500).json({ error: 'Failed to update company' });
  }
});

// DELETE company
router.delete('/:id', async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();

    // Check if company has associated projects
    const projectCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT COUNT(*) as count FROM dbo.Projects WHERE CompanyId = @id');
    
    if (projectCheck.recordset[0].count > 0) {
      return res.status(400).json({ error: 'Cannot delete company with associated projects. Remove or reassign projects first.' });
    }

    // Check if company has associated users
    const userCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT COUNT(*) as count FROM dbo.Users WHERE CompanyId = @id');
    
    if (userCheck.recordset[0].count > 0) {
      return res.status(400).json({ error: 'Cannot delete company with associated users. Remove or reassign users first.' });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('DELETE FROM dbo.Companies WHERE Id = @id');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Company not found' });
    }
    res.json({ message: 'Company deleted successfully', deletedBy: username });
  } catch (err) {
    console.error('DELETE /api/companies/:id error:', err);
    res.status(500).json({ error: 'Failed to delete company' });
  }
});

module.exports = router;
