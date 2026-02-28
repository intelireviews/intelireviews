const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const guestUsers = require('./guestUsers');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

// GET all companies (scoped to caller's company unless admin)
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    const request = pool.request();
    let query = `
      SELECT Id, CompanyName, CompanyCode, Address, City, State, ZipCode, Country, Phone, Email, Website, IsActive, CreatedBy, ModifiedBy, CreatedDate, ModifiedDate
      FROM dbo.Companies`;
    if (!req.isAdmin && req.companyId) {
      query += ' WHERE Id = @companyId';
      request.input('companyId', sql.Int, req.companyId);
    }
    query += ' ORDER BY CompanyName';
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/companies error:', err);
    res.status(500).json({ error: 'Failed to fetch companies' });
  }
});

// GET all marketplace events (admin only) -- must be before /:id to avoid matching
router.get('/marketplace-events/all', async (req, res) => {
  try {
    if (!req.isAdmin) return res.status(403).json({ error: 'Admin required' });
    const pool = await getPool();
    const result = await pool.request()
      .query(`
        SELECT TOP 200 Id, SubscriptionId, EventType, Success, ErrorMessage, ProcessedAt
        FROM dbo.MarketplaceEvents
        ORDER BY ProcessedAt DESC
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/companies/marketplace-events/all error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET single company by ID (non-admins can only access their own company)
router.get('/:id', async (req, res) => {
  try {
    if (!req.isAdmin && req.companyId && parseInt(req.params.id, 10) !== req.companyId) {
      return res.status(403).json({ error: 'Access denied to this company' });
    }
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

const SUBSCRIPTION_STATUSES = ['active', 'past_due', 'cancelled', 'suspended'];

// GET company subscription(s). Auth: app admin or company admin for this company.
router.get('/:id/subscription', async (req, res) => {
  try {
    const companyId = parseInt(req.params.id, 10);
    if (isNaN(companyId)) return res.status(400).json({ error: 'Invalid company ID' });
    const pool = await getPool();
    const companyCheck = await pool.request().input('id', sql.Int, companyId).query('SELECT Id FROM dbo.Companies WHERE Id = @id');
    if (!companyCheck.recordset || companyCheck.recordset.length === 0) {
      return res.status(404).json({ error: 'Company not found' });
    }
    const can = await guestUsers.canManageCompany(req, companyId);
    if (!can) {
      return res.status(403).json({ error: 'You do not have permission to view this company\'s subscription.' });
    }
    const rows = await pool.request()
      .input('companyId', sql.Int, companyId)
      .query(`
        SELECT Id, CompanyId, PlanCode, SeatLimit, StartsAt, ExpiresAt, Status,
               ExternalSubscriptionId, AzureMarketplaceSubId, AzureMarketplacePlanId,
               PurchaserTenantId, PurchaserOid, BeneficiaryTenantId, CreatedAt
        FROM dbo.CompanySubscription
        WHERE CompanyId = @companyId
        ORDER BY ExpiresAt DESC
      `);
    const subscriptions = (rows.recordset || []).map((r) => ({
      id: r.Id,
      companyId: r.CompanyId,
      planCode: r.PlanCode,
      seatLimit: r.SeatLimit,
      startsAt: r.StartsAt,
      expiresAt: r.ExpiresAt,
      status: r.Status,
      externalSubscriptionId: r.ExternalSubscriptionId,
      azureMarketplaceSubId: r.AzureMarketplaceSubId || null,
      azureMarketplacePlanId: r.AzureMarketplacePlanId || null,
      purchaserTenantId: r.PurchaserTenantId || null,
      purchaserOid: r.PurchaserOid || null,
      beneficiaryTenantId: r.BeneficiaryTenantId || null,
      createdAt: r.CreatedAt,
    }));
    const active = subscriptions.filter((s) => s.status === 'active' && (s.expiresAt == null || new Date(s.expiresAt) > new Date()));
    res.json({ subscriptions, active: active[0] || null });
  } catch (err) {
    console.error('GET /api/companies/:id/subscription error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST create subscription. Auth: app admin only.
router.post('/:id/subscription', async (req, res) => {
  try {
    if (!(await guestUsers.isAdmin(req))) {
      return res.status(403).json({ error: 'App admin only.' });
    }
    const companyId = parseInt(req.params.id, 10);
    if (isNaN(companyId)) return res.status(400).json({ error: 'Invalid company ID' });
    const { PlanCode, SeatLimit, StartsAt, ExpiresAt, Status, ExternalSubscriptionId } = req.body;
    if (!PlanCode || typeof PlanCode !== 'string' || !PlanCode.trim()) {
      return res.status(400).json({ error: 'PlanCode is required and must be non-empty' });
    }
    if (SeatLimit != null && (typeof SeatLimit !== 'number' || SeatLimit < 0)) {
      return res.status(400).json({ error: 'SeatLimit must be null (unlimited) or a non-negative number' });
    }
    const status = (Status && Status.trim()) || 'active';
    if (!SUBSCRIPTION_STATUSES.includes(status)) {
      return res.status(400).json({ error: `Status must be one of: ${SUBSCRIPTION_STATUSES.join(', ')}` });
    }
    const startsAt = StartsAt ? new Date(StartsAt) : new Date();
    if (isNaN(startsAt.getTime())) return res.status(400).json({ error: 'StartsAt must be a valid date' });
    const expiresAt = ExpiresAt != null && ExpiresAt !== '' ? new Date(ExpiresAt) : null;
    if (expiresAt !== null && isNaN(expiresAt.getTime())) return res.status(400).json({ error: 'ExpiresAt must be a valid date or null' });
    if (expiresAt && startsAt && expiresAt < startsAt) {
      return res.status(400).json({ error: 'ExpiresAt must be >= StartsAt' });
    }
    const pool = await getPool();
    const companyCheck = await pool.request().input('id', sql.Int, companyId).query('SELECT Id FROM dbo.Companies WHERE Id = @id');
    if (!companyCheck.recordset || companyCheck.recordset.length === 0) {
      return res.status(404).json({ error: 'Company not found' });
    }
    const result = await pool.request()
      .input('CompanyId', sql.Int, companyId)
      .input('PlanCode', sql.NVarChar(50), PlanCode.trim())
      .input('SeatLimit', sql.Int, SeatLimit == null ? null : SeatLimit)
      .input('StartsAt', sql.DateTime2, startsAt)
      .input('ExpiresAt', sql.DateTime2, expiresAt)
      .input('Status', sql.NVarChar(50), status)
      .input('ExternalSubscriptionId', sql.NVarChar(256), (ExternalSubscriptionId && String(ExternalSubscriptionId).trim()) || null)
      .query(`
        INSERT INTO dbo.CompanySubscription (CompanyId, PlanCode, SeatLimit, StartsAt, ExpiresAt, Status, ExternalSubscriptionId)
        OUTPUT INSERTED.Id, INSERTED.CompanyId, INSERTED.PlanCode, INSERTED.SeatLimit, INSERTED.StartsAt, INSERTED.ExpiresAt, INSERTED.Status, INSERTED.ExternalSubscriptionId, INSERTED.CreatedAt
        VALUES (@CompanyId, @PlanCode, @SeatLimit, @StartsAt, @ExpiresAt, @Status, @ExternalSubscriptionId)
      `);
    const r = result.recordset[0];
    res.status(201).json({
      subscription: {
        id: r.Id,
        companyId: r.CompanyId,
        planCode: r.PlanCode,
        seatLimit: r.SeatLimit,
        startsAt: r.StartsAt,
        expiresAt: r.ExpiresAt,
        status: r.Status,
        externalSubscriptionId: r.ExternalSubscriptionId,
        createdAt: r.CreatedAt,
      },
    });
  } catch (err) {
    console.error('POST /api/companies/:id/subscription error:', err);
    res.status(500).json({ error: err.message });
  }
});

// PATCH update subscription. Auth: app admin only.
router.patch('/:id/subscription/:subscriptionId', async (req, res) => {
  try {
    if (!(await guestUsers.isAdmin(req))) {
      return res.status(403).json({ error: 'App admin only.' });
    }
    const companyId = parseInt(req.params.id, 10);
    const subscriptionId = parseInt(req.params.subscriptionId, 10);
    if (isNaN(companyId) || isNaN(subscriptionId)) {
      return res.status(400).json({ error: 'Invalid company ID or subscription ID' });
    }
    const { PlanCode, Status, StartsAt, ExpiresAt, SeatLimit, ExternalSubscriptionId } = req.body;
    const pool = await getPool();
    const current = await pool.request()
      .input('companyId', sql.Int, companyId)
      .input('subId', sql.Int, subscriptionId)
      .query('SELECT Id, PlanCode, Status, StartsAt, ExpiresAt, SeatLimit, ExternalSubscriptionId FROM dbo.CompanySubscription WHERE CompanyId = @companyId AND Id = @subId');
    if (!current.recordset || current.recordset.length === 0) {
      return res.status(404).json({ error: 'Subscription not found' });
    }
    const cur = current.recordset[0];
    let newPlanCode = cur.PlanCode;
    let newStatus = cur.Status;
    let newStartsAt = cur.StartsAt;
    let newExpiresAt = cur.ExpiresAt;
    let newSeatLimit = cur.SeatLimit;
    let newExtSubId = cur.ExternalSubscriptionId;
    if (PlanCode !== undefined) {
      const pc = String(PlanCode).trim();
      if (!pc) return res.status(400).json({ error: 'PlanCode cannot be empty' });
      newPlanCode = pc;
    }
    if (Status !== undefined) {
      const s = String(Status).trim();
      if (!SUBSCRIPTION_STATUSES.includes(s)) return res.status(400).json({ error: `Status must be one of: ${SUBSCRIPTION_STATUSES.join(', ')}` });
      newStatus = s;
    }
    if (StartsAt !== undefined) {
      const d = StartsAt != null && StartsAt !== '' ? new Date(StartsAt) : null;
      if (d !== null && isNaN(d.getTime())) return res.status(400).json({ error: 'StartsAt must be a valid date' });
      if (d) newStartsAt = d;
    }
    if (ExpiresAt !== undefined) {
      const d = ExpiresAt != null && ExpiresAt !== '' ? new Date(ExpiresAt) : null;
      if (d !== null && isNaN(d.getTime())) return res.status(400).json({ error: 'ExpiresAt must be a valid date or null' });
      newExpiresAt = d;
    }
    if (SeatLimit !== undefined) {
      if (SeatLimit != null && (typeof SeatLimit !== 'number' || SeatLimit < 0)) {
        return res.status(400).json({ error: 'SeatLimit must be null (unlimited) or a non-negative number' });
      }
      newSeatLimit = SeatLimit == null ? null : SeatLimit;
    }
    if (ExternalSubscriptionId !== undefined) {
      newExtSubId = (ExternalSubscriptionId && String(ExternalSubscriptionId).trim()) || null;
    }
    await pool.request()
      .input('companyId', sql.Int, companyId)
      .input('subId', sql.Int, subscriptionId)
      .input('PlanCode', sql.NVarChar(50), newPlanCode)
      .input('Status', sql.NVarChar(50), newStatus)
      .input('StartsAt', sql.DateTime2, newStartsAt)
      .input('ExpiresAt', sql.DateTime2, newExpiresAt)
      .input('SeatLimit', sql.Int, newSeatLimit)
      .input('ExternalSubscriptionId', sql.NVarChar(256), newExtSubId)
      .query(`
        UPDATE dbo.CompanySubscription
        SET PlanCode = @PlanCode, Status = @Status, StartsAt = @StartsAt,
            ExpiresAt = @ExpiresAt, SeatLimit = @SeatLimit, ExternalSubscriptionId = @ExternalSubscriptionId
        WHERE CompanyId = @companyId AND Id = @subId
      `);
    const updated = await pool.request()
      .input('companyId', sql.Int, companyId)
      .input('subId', sql.Int, subscriptionId)
      .query(`
        SELECT Id, CompanyId, PlanCode, SeatLimit, StartsAt, ExpiresAt, Status, ExternalSubscriptionId, CreatedAt
        FROM dbo.CompanySubscription WHERE CompanyId = @companyId AND Id = @subId
      `);
    const r = updated.recordset[0];
    res.json({
      subscription: {
        id: r.Id,
        companyId: r.CompanyId,
        planCode: r.PlanCode,
        seatLimit: r.SeatLimit,
        startsAt: r.StartsAt,
        expiresAt: r.ExpiresAt,
        status: r.Status,
        externalSubscriptionId: r.ExternalSubscriptionId,
        createdAt: r.CreatedAt,
      },
    });
  } catch (err) {
    console.error('PATCH /api/companies/:id/subscription/:subscriptionId error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET marketplace events for a company's subscriptions
router.get('/:id/marketplace-events', async (req, res) => {
  try {
    const companyId = parseInt(req.params.id, 10);
    if (isNaN(companyId)) return res.status(400).json({ error: 'Invalid company ID' });
    if (!req.isAdmin) return res.status(403).json({ error: 'Admin required' });
    const pool = await getPool();
    const result = await pool.request()
      .input('companyId', sql.Int, companyId)
      .query(`
        SELECT me.Id, me.SubscriptionId, me.EventType, me.Success, me.ErrorMessage, me.ProcessedAt
        FROM dbo.MarketplaceEvents me
        INNER JOIN dbo.CompanySubscription cs
          ON (me.SubscriptionId = cs.ExternalSubscriptionId OR me.SubscriptionId = cs.AzureMarketplaceSubId)
        WHERE cs.CompanyId = @companyId
        ORDER BY me.ProcessedAt DESC
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/companies/:id/marketplace-events error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST create new company
router.post('/', async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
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
    let provisioning = {};
    if (req.user.oid) {
      try {
        const prov = await guestUsers.provisionNewCompany(company.Id, company.CompanyName, req.user.oid);
        if (prov.skipped) {
          provisioning = { skipped: true, reason: prov.skipped };
        } else if (prov.alreadyExisted) {
          provisioning = { alreadyExisted: true };
        } else if (prov.error) {
          provisioning = { success: false, error: prov.error };
        } else {
          provisioning = { success: true, groupId: prov.groupId };
        }
      } catch (provisionErr) {
        console.error('Company provisioning failed for company', company.Id, provisionErr.message);
        provisioning = { success: false, error: provisionErr.message };
      }
    } else {
      provisioning = { skipped: true, reason: 'No Azure AD OID available (dev mode)' };
    }

    res.status(201).json({ ...company, provisioning });
  } catch (err) {
    console.error('POST /api/companies error:', err);
    res.status(500).json({ error: 'Failed to create company' });
  }
});

// POST provision company (create AD group + assign admin). App admin only. Idempotent.
router.post('/:id/provision', async (req, res) => {
  try {
    if (!(await guestUsers.isAdmin(req))) {
      return res.status(403).json({ error: 'App admin only.' });
    }
    const companyId = parseInt(req.params.id, 10);
    if (isNaN(companyId)) {
      return res.status(400).json({ error: 'Invalid company ID' });
    }
    const pool = await getPool();
    const companyRow = await pool.request()
      .input('id', sql.Int, companyId)
      .query('SELECT Id, CompanyName FROM dbo.Companies WHERE Id = @id');
    if (!companyRow.recordset || companyRow.recordset.length === 0) {
      return res.status(404).json({ error: 'Company not found' });
    }
    const { CompanyName } = companyRow.recordset[0];
    const adminRow = await pool.request()
      .input('companyId', sql.Int, companyId)
      .query('SELECT TOP 1 AzureAdOid FROM dbo.CompanyAdmin WHERE CompanyId = @companyId');
    const adminOid = (adminRow.recordset && adminRow.recordset[0] && adminRow.recordset[0].AzureAdOid) || null;
    const prov = await guestUsers.provisionNewCompany(companyId, CompanyName, adminOid);
    if (prov.error) {
      return res.status(200).json({ provisioning: { success: false, error: prov.error } });
    }
    res.json({ provisioning: { success: true, groupId: prov.groupId, alreadyExisted: prov.alreadyExisted || false } });
  } catch (err) {
    console.error('POST /api/companies/:id/provision error:', err);
    res.status(500).json({ error: err.message });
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

    // Check if company has associated members
    const memberCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT COUNT(*) as count FROM dbo.Members WHERE CompanyId = @id');
    
    if (memberCheck.recordset[0].count > 0) {
      return res.status(400).json({ error: 'Cannot delete company with associated members. Remove or reassign members first.' });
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
