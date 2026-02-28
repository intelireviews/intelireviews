/**
 * Guest user (B2B) management: invite by company, list guests, audit log.
 * All mutation routes require the caller to be in dbo.AppAdmin (AzureAdOid).
 * To grant admin: INSERT INTO dbo.AppAdmin (AzureAdOid) VALUES ('your-azure-ad-object-id');
 */
const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const graph = require('../graph');

const INVITE_REDIRECT_URL = process.env.GUEST_INVITE_REDIRECT_URL || 'https://inteliplanning.azurewebsites.net/';
const COMPANY_GROUP_PREFIX = 'InteliPlanning-Company-';
const PROJECT_GROUP_PREFIX = 'InteliPlanning-Project-';

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

function getActor(req) {
  return {
    oid: (req.user && req.user.oid) || null,
    email: (req.user && req.user.username) || (req.user && req.user.email) || null,
  };
}

async function ensureTables() {
  const pool = await getPool();
  const tables = await pool.request().query(`
    SELECT name FROM sys.tables WHERE name IN ('AuditLog', 'GuestCompany', 'CompanyAzureAdGroup', 'AppAdmin', 'ProjectAzureAdGroup', 'ProjectGroupAdmin', 'GuestProject', 'CompanyAdmin', 'CompanySubscription', 'ProjectSubscription')
  `);
  const existing = new Set((tables.recordset || []).map((r) => r.name));

  if (!existing.has('AuditLog')) {
    await pool.request().query(`
      CREATE TABLE dbo.AuditLog (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        Timestamp DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        ActorOid NVARCHAR(100),
        ActorEmail NVARCHAR(256),
        Action NVARCHAR(100) NOT NULL,
        TargetType NVARCHAR(50),
        TargetId NVARCHAR(256),
        CompanyId INT NULL,
        Details NVARCHAR(MAX),
        Success BIT NOT NULL,
        CONSTRAINT FK_AuditLog_Company FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id)
      );
      CREATE INDEX IX_AuditLog_Timestamp ON dbo.AuditLog(Timestamp);
      CREATE INDEX IX_AuditLog_ActorOid ON dbo.AuditLog(ActorOid);
      CREATE INDEX IX_AuditLog_CompanyId ON dbo.AuditLog(CompanyId);
      CREATE INDEX IX_AuditLog_Action ON dbo.AuditLog(Action);
    `);
    console.log('Created table AuditLog');
  }

  if (!existing.has('GuestCompany')) {
    await pool.request().query(`
      CREATE TABLE dbo.GuestCompany (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        Email NVARCHAR(256) NOT NULL,
        AzureAdOid NVARCHAR(100) NULL,
        CompanyId INT NOT NULL,
        InvitedBy NVARCHAR(256),
        InvitedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        ExternalUserState NVARCHAR(50),
        InviteRedeemUrl NVARCHAR(1000) NULL,
        CONSTRAINT FK_GuestCompany_Company FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id),
        CONSTRAINT UQ_GuestCompany_Email_Company UNIQUE (Email, CompanyId)
      );
    `);
    console.log('Created table GuestCompany');
  }

  if (!existing.has('CompanyAzureAdGroup')) {
    await pool.request().query(`
      CREATE TABLE dbo.CompanyAzureAdGroup (
        CompanyId INT PRIMARY KEY,
        AzureAdGroupId NVARCHAR(100) NOT NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CreatedBy NVARCHAR(256),
        CONSTRAINT FK_CompanyAzureAdGroup_Company FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id)
      );
    `);
    console.log('Created table CompanyAzureAdGroup');
  }

  if (!existing.has('AppAdmin')) {
    await pool.request().query(`
      CREATE TABLE dbo.AppAdmin (
        AzureAdOid NVARCHAR(100) PRIMARY KEY
      );
    `);
    console.log('Created table AppAdmin');
  }

  if (!existing.has('ProjectAzureAdGroup')) {
    await pool.request().query(`
      CREATE TABLE dbo.ProjectAzureAdGroup (
        ProjectId INT PRIMARY KEY,
        AzureAdGroupId NVARCHAR(100) NOT NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CreatedBy NVARCHAR(256),
        CONSTRAINT FK_ProjectAzureAdGroup_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id)
      );
    `);
    console.log('Created table ProjectAzureAdGroup');
  }

  if (!existing.has('ProjectGroupAdmin')) {
    await pool.request().query(`
      CREATE TABLE dbo.ProjectGroupAdmin (
        ProjectId INT NOT NULL,
        AzureAdOid NVARCHAR(100) NOT NULL,
        PRIMARY KEY (ProjectId, AzureAdOid),
        CONSTRAINT FK_ProjectGroupAdmin_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id)
      );
    `);
    console.log('Created table ProjectGroupAdmin');
  }

  if (!existing.has('GuestProject')) {
    await pool.request().query(`
      CREATE TABLE dbo.GuestProject (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        Email NVARCHAR(256) NOT NULL,
        AzureAdOid NVARCHAR(100) NULL,
        ProjectId INT NOT NULL,
        InvitedBy NVARCHAR(256),
        InvitedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        ExternalUserState NVARCHAR(50),
        InviteRedeemUrl NVARCHAR(1000) NULL,
        CONSTRAINT FK_GuestProject_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id),
        CONSTRAINT UQ_GuestProject_Email_Project UNIQUE (Email, ProjectId)
      );
    `);
    console.log('Created table GuestProject');
  }

  if (!existing.has('CompanyAdmin')) {
    await pool.request().query(`
      CREATE TABLE dbo.CompanyAdmin (
        CompanyId INT NOT NULL,
        AzureAdOid NVARCHAR(100) NOT NULL,
        PRIMARY KEY (CompanyId, AzureAdOid),
        CONSTRAINT FK_CompanyAdmin_Company FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id)
      );
    `);
    console.log('Created table CompanyAdmin');
  }

  if (!existing.has('CompanySubscription')) {
    await pool.request().query(`
      CREATE TABLE dbo.CompanySubscription (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        CompanyId INT NOT NULL,
        PlanCode NVARCHAR(50) NOT NULL,
        SeatLimit INT NULL,
        StartsAt DATETIME2 NOT NULL,
        ExpiresAt DATETIME2 NULL,
        Status NVARCHAR(50) NOT NULL DEFAULT 'active',
        ExternalSubscriptionId NVARCHAR(256) NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_CompanySubscription_Company FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id)
      );
      CREATE INDEX IX_CompanySubscription_CompanyId ON dbo.CompanySubscription(CompanyId);
      CREATE INDEX IX_CompanySubscription_Status ON dbo.CompanySubscription(Status);
    `);
    console.log('Created table CompanySubscription');
  } else {
    const col = await pool.request().query(`
      SELECT is_nullable FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_NAME = 'CompanySubscription' AND COLUMN_NAME = 'SeatLimit'
    `);
    if (col.recordset.length > 0 && col.recordset[0].is_nullable === 'NO') {
      await pool.request().query(`ALTER TABLE dbo.CompanySubscription ALTER COLUMN SeatLimit INT NULL`);
      console.log('CompanySubscription.SeatLimit altered to NULL (unlimited seats support)');
    }
  }

  if (!existing.has('ProjectSubscription')) {
    await pool.request().query(`
      CREATE TABLE dbo.ProjectSubscription (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        ProjectId INT NOT NULL,
        PlanCode NVARCHAR(50) NOT NULL,
        SeatLimit INT NULL,
        StartsAt DATETIME2 NOT NULL,
        ExpiresAt DATETIME2 NULL,
        Status NVARCHAR(50) NOT NULL DEFAULT 'active',
        ExternalSubscriptionId NVARCHAR(256) NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_ProjectSubscription_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id)
      );
      CREATE INDEX IX_ProjectSubscription_ProjectId ON dbo.ProjectSubscription(ProjectId);
      CREATE INDEX IX_ProjectSubscription_Status ON dbo.ProjectSubscription(Status);
    `);
    console.log('Created table ProjectSubscription');
  }
}

let tablesEnsured = false;
async function ensureTablesOnce() {
  if (!tablesEnsured) {
    await ensureTables();
    tablesEnsured = true;
  }
}

async function isAdmin(req) {
  const emailOrUsername = (req.user && (req.user.username || req.user.email)) || '';
  const adminEmails = (process.env.APP_ADMIN_EMAIL || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (adminEmails.length && emailOrUsername && adminEmails.includes(emailOrUsername.toLowerCase())) {
    return true;
  }
  await ensureTablesOnce();
  const pool = await getPool();
  const oid = req.user && req.user.oid;
  if (oid) {
    const r = await pool.request()
      .input('oid', sql.NVarChar(100), oid)
      .query('SELECT 1 FROM dbo.AppAdmin WHERE AzureAdOid = @oid');
    if (r.recordset.length > 0) return true;
    const memberAdmin = await pool.request()
      .input('oid', sql.NVarChar(100), oid)
      .query("SELECT 1 FROM dbo.Members WHERE AzureAdOid = @oid AND AccountRole = 'account_admin'");
    if (memberAdmin.recordset.length > 0) return true;
  }
  if (emailOrUsername) {
    const r = await pool.request()
      .input('email', sql.NVarChar(200), emailOrUsername)
      .query("SELECT 1 FROM dbo.Members WHERE Email = @email AND AccountRole = 'account_admin'");
    if (r.recordset.length > 0) return true;
  }
  return false;
}

async function requireAdmin(req, res, next) {
  const ok = await isAdmin(req);
  if (!ok) {
    return res.status(403).json({ error: 'Admin access required for guest user management.' });
  }
  next();
}

/** Allow app admins or any user who is a project group admin or company admin. */
async function requireCanManageGuests(req, res, next) {
  if (await isAdmin(req)) return next();
  const oid = req.user && req.user.oid;
  if (!oid) {
    return res.status(403).json({ error: 'You do not have permission to manage guest users.' });
  }
  await ensureTablesOnce();
  const pool = await getPool();
  const [proj, comp] = await Promise.all([
    pool.request().input('oid', sql.NVarChar(100), oid).query('SELECT 1 FROM dbo.ProjectGroupAdmin WHERE AzureAdOid = @oid'),
    pool.request().input('oid', sql.NVarChar(100), oid).query('SELECT 1 FROM dbo.CompanyAdmin WHERE AzureAdOid = @oid'),
  ]);
  if ((proj.recordset || []).length > 0 || (comp.recordset || []).length > 0) return next();
  return res.status(403).json({ error: 'You do not have permission to manage guest users.' });
}

/** True if user is app admin or is a group admin for the given project. */
async function canManageProject(req, projectId) {
  if (await isAdmin(req)) return true;
  const oid = req.user && req.user.oid;
  if (!oid || !projectId) return false;
  await ensureTablesOnce();
  const pool = await getPool();
  const r = await pool.request()
    .input('oid', sql.NVarChar(100), oid)
    .input('projectId', sql.Int, parseInt(projectId, 10))
    .query('SELECT 1 FROM dbo.ProjectGroupAdmin WHERE ProjectId = @projectId AND AzureAdOid = @oid');
  return (r.recordset || []).length > 0;
}

/** True if user is app admin or is a company admin for the given company. */
async function canManageCompany(req, companyId) {
  if (await isAdmin(req)) return true;
  const oid = req.user && req.user.oid;
  if (!oid || !companyId) return false;
  await ensureTablesOnce();
  const pool = await getPool();
  const r = await pool.request()
    .input('oid', sql.NVarChar(100), oid)
    .input('companyId', sql.Int, parseInt(companyId, 10))
    .query('SELECT 1 FROM dbo.CompanyAdmin WHERE CompanyId = @companyId AND AzureAdOid = @oid');
  return (r.recordset || []).length > 0;
}

/**
 * Called when a new company is registered: create AD group for the company and assign the given user as company admin.
 * Safe to call even if Graph is not configured (no-op). Idempotent for a given company (skips if group already exists).
 */
async function provisionNewCompany(companyId, companyName, adminOid) {
  await ensureTablesOnce();
  const pool = await getPool();
  const existing = await pool.request()
    .input('companyId', sql.Int, companyId)
    .query('SELECT AzureAdGroupId FROM dbo.CompanyAzureAdGroup WHERE CompanyId = @companyId');
  if (existing.recordset.length > 0) {
    return { groupId: existing.recordset[0].AzureAdGroupId, alreadyExisted: true };
  }
  if (!graph.isGraphConfigured()) {
    return { groupId: null, skipped: 'Graph not configured' };
  }
  const ownerOid = adminOid || graph.getGroupOwnerOid();
  const displayName = `${COMPANY_GROUP_PREFIX}${companyId}`;
  const description = `Company: ${(companyName || '').slice(0, 200)}`;
  let group;
  try {
    group = await graph.createGroup(displayName, description, ownerOid);
  } catch (e) {
    console.error('Company provisioning failed: companyId=%s reason=%s', companyId, e.message);
    return { groupId: null, error: e.message };
  }
  await pool.request()
    .input('companyId', sql.Int, companyId)
    .input('groupId', sql.NVarChar(100), group.id)
    .input('createdBy', sql.NVarChar(256), 'provisionNewCompany')
    .query(`
      INSERT INTO dbo.CompanyAzureAdGroup (CompanyId, AzureAdGroupId, CreatedBy)
      VALUES (@companyId, @groupId, @createdBy)
    `);
  if (adminOid) {
    await pool.request()
      .input('companyId', sql.Int, companyId)
      .input('oid', sql.NVarChar(100), adminOid)
      .query(`
        MERGE dbo.CompanyAdmin AS t
        USING (SELECT @companyId AS CompanyId, @oid AS AzureAdOid) AS s
        ON t.CompanyId = s.CompanyId AND t.AzureAdOid = s.AzureAdOid
        WHEN NOT MATCHED THEN INSERT (CompanyId, AzureAdOid) VALUES (s.CompanyId, s.AzureAdOid);
      `);
  }
  return { groupId: group.id };
}

async function writeAudit(pool, req, action, targetType, targetId, companyId, details, success) {
  const actor = getActor(req);
  await pool.request()
    .input('ActorOid', sql.NVarChar(100), actor.oid)
    .input('ActorEmail', sql.NVarChar(256), actor.email)
    .input('Action', sql.NVarChar(100), action)
    .input('TargetType', sql.NVarChar(50), targetType)
    .input('TargetId', sql.NVarChar(256), targetId)
    .input('CompanyId', sql.Int, companyId)
    .input('Details', sql.NVarChar(sql.MAX), details)
    .input('Success', sql.Bit, success ? 1 : 0)
    .query(`
      INSERT INTO dbo.AuditLog (ActorOid, ActorEmail, Action, TargetType, TargetId, CompanyId, Details, Success)
      VALUES (@ActorOid, @ActorEmail, @Action, @TargetType, @TargetId, @CompanyId, @Details, @Success)
    `);
}

function getLicenseExemptCompanyIds() {
  const raw = process.env.LICENSE_EXEMPT_COMPANY_IDS || '';
  return raw.split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => !isNaN(n));
}

/**
 * Returns { allowed, reason } for a company's subscription (for login-time enforcement).
 * Exempt companies and no ENFORCE_SUBSCRIPTION_AT_LOGIN are not checked here; caller handles those.
 */
async function getSubscriptionStatusForCompany(pool, companyId) {
  const exemptIds = getLicenseExemptCompanyIds();
  if (exemptIds.includes(parseInt(companyId, 10))) return { allowed: true };
  const sub = await pool.request()
    .input('companyId', sql.Int, companyId)
    .query(`
      SELECT TOP 1 Id, SeatLimit, ExpiresAt, Status
      FROM dbo.CompanySubscription
      WHERE CompanyId = @companyId AND Status = 'active' AND (ExpiresAt IS NULL OR ExpiresAt > GETUTCDATE())
      ORDER BY ExpiresAt DESC
    `);
  if (!sub.recordset || sub.recordset.length === 0) {
    return { allowed: false, reason: 'No active subscription for your company.' };
  }
  return { allowed: true };
}

/**
 * For monetization: when ENFORCE_LICENSING=true, checks CompanySubscription (active, not expired) and seat count.
 * Returns { allowed, reason }. Exempt companies (LICENSE_EXEMPT_COMPANY_IDS) always allowed. NULL SeatLimit = unlimited.
 */
async function checkCompanyLicenseForInvite(pool, companyId) {
  if (process.env.ENFORCE_LICENSING !== 'true') return { allowed: true };
  const exemptIds = getLicenseExemptCompanyIds();
  if (exemptIds.includes(parseInt(companyId, 10))) return { allowed: true };
  const sub = await pool.request()
    .input('companyId', sql.Int, companyId)
    .query(`
      SELECT TOP 1 SeatLimit, ExpiresAt, Status
      FROM dbo.CompanySubscription
      WHERE CompanyId = @companyId AND Status = 'active' AND (ExpiresAt IS NULL OR ExpiresAt > GETUTCDATE())
      ORDER BY ExpiresAt DESC
    `);
  if (!sub.recordset || sub.recordset.length === 0) {
    console.warn('License block: companyId=%s reason=no active subscription', companyId);
    return { allowed: false, reason: 'No active subscription for this company.' };
  }
  const { SeatLimit } = sub.recordset[0];
  const countResult = await pool.request()
    .input('companyId', sql.Int, companyId)
    .query('SELECT COUNT(*) AS GuestCount FROM dbo.GuestCompany WHERE CompanyId = @companyId');
  const guestCount = (countResult.recordset && countResult.recordset[0] && countResult.recordset[0].GuestCount) || 0;
  if (SeatLimit != null && guestCount >= SeatLimit) {
    console.warn('License block: companyId=%s reason=seat limit reached limit=%s count=%s', companyId, SeatLimit, guestCount);
    return { allowed: false, reason: `Seat limit (${SeatLimit}) reached for this company.` };
  }
  return { allowed: true };
}

/**
 * Project-based licensing: when ENFORCE_LICENSING or ENFORCE_PROJECT_LICENSING=true, checks ProjectSubscription.
 * If project's company is in LICENSE_EXEMPT_COMPANY_IDS, allowed. NULL SeatLimit = unlimited.
 */
async function checkProjectLicenseForInvite(pool, projectId) {
  const enforce = process.env.ENFORCE_LICENSING === 'true' || process.env.ENFORCE_PROJECT_LICENSING === 'true';
  if (!enforce) return { allowed: true };
  const projRow = await pool.request()
    .input('projectId', sql.Int, projectId)
    .query('SELECT CompanyId FROM dbo.Projects WHERE Id = @projectId');
  if (projRow.recordset && projRow.recordset[0]) {
    const companyId = projRow.recordset[0].CompanyId;
    if (getLicenseExemptCompanyIds().includes(parseInt(companyId, 10))) return { allowed: true };
  }
  const sub = await pool.request()
    .input('projectId', sql.Int, projectId)
    .query(`
      SELECT TOP 1 SeatLimit, ExpiresAt, Status
      FROM dbo.ProjectSubscription
      WHERE ProjectId = @projectId AND Status = 'active' AND (ExpiresAt IS NULL OR ExpiresAt > GETUTCDATE())
      ORDER BY ExpiresAt DESC
    `);
  if (!sub.recordset || sub.recordset.length === 0) {
    console.warn('License block: projectId=%s reason=no active subscription', projectId);
    return { allowed: false, reason: 'No active subscription for this project.' };
  }
  const { SeatLimit } = sub.recordset[0];
  const countResult = await pool.request()
    .input('projectId', sql.Int, projectId)
    .query('SELECT COUNT(*) AS GuestCount FROM dbo.GuestProject WHERE ProjectId = @projectId');
  const guestCount = (countResult.recordset && countResult.recordset[0] && countResult.recordset[0].GuestCount) || 0;
  if (SeatLimit != null && guestCount >= SeatLimit) {
    console.warn('License block: projectId=%s reason=seat limit reached limit=%s count=%s', projectId, SeatLimit, guestCount);
    return { allowed: false, reason: `Seat limit (${SeatLimit}) reached for this project.` };
  }
  return { allowed: true };
}

router.get('/is-app-admin', async (req, res) => {
  try {
    const ok = await isAdmin(req);
    res.json({ isAppAdmin: ok });
  } catch (err) {
    res.json({ isAppAdmin: false });
  }
});

router.get('/can-manage', async (req, res) => {
  try {
    const ok = await isAdmin(req) || await (async () => {
      const oid = req.user && req.user.oid;
      if (!oid) return false;
      await ensureTablesOnce();
      const pool = await getPool();
      const [proj, comp] = await Promise.all([
        pool.request().input('oid', sql.NVarChar(100), oid).query('SELECT 1 FROM dbo.ProjectGroupAdmin WHERE AzureAdOid = @oid'),
        pool.request().input('oid', sql.NVarChar(100), oid).query('SELECT 1 FROM dbo.CompanyAdmin WHERE AzureAdOid = @oid'),
      ]);
      return (proj.recordset || []).length > 0 || (comp.recordset || []).length > 0;
    })();
    res.json({ canManage: ok });
  } catch (err) {
    res.json({ canManage: false });
  }
});

// One-time bootstrap: only the Azure app registration owner (or AZURE_AD_FIRST_ADMIN_OID) can do this. If no admins exist, add current user as admin.
router.post('/bootstrap-admin', async (req, res) => {
  try {
    await ensureTablesOnce();
    const oid = req.user && req.user.oid;
    if (!oid) {
      return res.status(401).json({ error: 'Not authenticated.' });
    }
    const firstAdminOid = process.env.AZURE_AD_FIRST_ADMIN_OID && process.env.AZURE_AD_FIRST_ADMIN_OID.trim();
    const allowedByEnv = firstAdminOid && firstAdminOid === oid;
    if (!allowedByEnv) {
      if (!graph.isGraphConfigured()) {
        return res.status(503).json({ error: 'Graph not configured. Set AZURE_AD_CLIENT_SECRET and ensure Application.Read.All is granted so app owner can be verified.' });
      }
      let ownerOids = [];
      try {
        ownerOids = await graph.getApplicationOwnerOids(process.env.AZURE_AD_CLIENT_ID);
      } catch (e) {
        console.error('getApplicationOwnerOids failed:', e.message);
        return res.status(503).json({ error: 'Could not verify app owner. Ensure the app has Application.Read.All permission and admin consent.' });
      }
      if (!ownerOids.includes(oid)) {
        return res.status(403).json({ error: 'Only the Azure app registration owner can create the first admin. You are not an owner of this app.' });
      }
    }
    const pool = await getPool();
    const count = await pool.request().query('SELECT COUNT(*) AS cnt FROM dbo.AppAdmin');
    if (count.recordset[0].cnt > 0) {
      return res.json({ bootstrapped: false, message: 'Admins already exist. Ask an existing admin to add you, or add your OID to dbo.AppAdmin in the database.' });
    }
    await pool.request()
      .input('oid', sql.NVarChar(100), oid)
      .query('INSERT INTO dbo.AppAdmin (AzureAdOid) VALUES (@oid)');
    return res.json({ bootstrapped: true, message: 'You are now an app admin. Refresh the page.' });
  } catch (err) {
    console.error('POST /api/guest-users/bootstrap-admin error:', err);
    res.status(500).json({ error: err.message });
  }
});

router.use(requireCanManageGuests);

router.get('/config', async (req, res) => {
  try {
    res.json({
      graphConfigured: graph.isGraphConfigured(),
      inviteRedirectUrl: INVITE_REDIRECT_URL,
      credentialsLocation: 'Azure Portal → Microsoft Entra ID → App registrations → your app → Certificates & secrets (create client secret), API permissions (add User.Invite.All, Group.ReadWrite.All, Application.Read.All; grant admin consent).',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/projects', async (req, res) => {
  try {
    await ensureTablesOnce();
    const pool = await getPool();
    const admin = await isAdmin(req);
    const oid = (req.user && req.user.oid) || '';

    let projectRows = await pool.request().query(`
      SELECT p.Id, p.ProjectNumber, p.Plant, p.CompanyId, c.CompanyName,
        pag.AzureAdGroupId
      FROM dbo.Projects p
      LEFT JOIN dbo.Companies c ON p.CompanyId = c.Id
      LEFT JOIN dbo.ProjectAzureAdGroup pag ON pag.ProjectId = p.Id
      ORDER BY p.ProjectNumber
    `);
    let projects = (projectRows.recordset || []).map((r) => ({
      id: r.Id,
      projectNumber: r.ProjectNumber,
      plant: r.Plant,
      companyId: r.CompanyId,
      companyName: r.CompanyName,
      azureAdGroupId: r.AzureAdGroupId || null,
      groupAdmins: [],
    }));

    if (!admin && oid) {
      const allowed = await pool.request()
        .input('oid', sql.NVarChar(100), oid)
        .query('SELECT ProjectId FROM dbo.ProjectGroupAdmin WHERE AzureAdOid = @oid');
      const allowedSet = new Set((allowed.recordset || []).map((r) => r.ProjectId));
      projects = projects.filter((p) => allowedSet.has(p.id));
    }

    const pgaRows = await pool.request().query(`
      SELECT pga.ProjectId, pga.AzureAdOid
      FROM dbo.ProjectGroupAdmin pga
    `);
    const adminsByProject = {};
    for (const row of (pgaRows.recordset || [])) {
      if (!adminsByProject[row.ProjectId]) adminsByProject[row.ProjectId] = [];
      adminsByProject[row.ProjectId].push({ oid: row.AzureAdOid });
    }
    for (const p of projects) {
      p.groupAdmins = adminsByProject[p.id] || [];
    }

    res.json(projects);
  } catch (err) {
    console.error('GET /api/guest-users/projects error:', err);
    res.status(500).json({ error: 'Failed to list projects' });
  }
});

router.get('/', async (req, res) => {
  try {
    await ensureTablesOnce();
    const pool = await getPool();
    const companyId = req.query.companyId ? parseInt(req.query.companyId, 10) : null;
    const projectId = req.query.projectId ? parseInt(req.query.projectId, 10) : null;

    let guestsFromGraph = [];
    if (graph.isGraphConfigured()) {
      try {
        guestsFromGraph = await graph.listGuests();
      } catch (e) {
        console.error('Graph listGuests error:', e.message);
      }
    }
    const byEmail = new Map();
    for (const g of guestsFromGraph) {
      const mail = (g.mail || g.userPrincipalName || '').toLowerCase();
      byEmail.set(mail, g);
    }

    if (projectId && !isNaN(projectId)) {
      const can = await canManageProject(req, projectId);
      if (!can) {
        return res.status(403).json({ error: 'You do not have permission to view guests for this project.' });
      }
      const guestProjectRows = await pool.request()
        .input('projectId', sql.Int, projectId)
        .query(`
          SELECT gp.Id, gp.Email, gp.AzureAdOid, gp.ProjectId, gp.InvitedBy, gp.InvitedAt, gp.ExternalUserState, p.ProjectNumber, p.Plant
          FROM dbo.GuestProject gp
          JOIN dbo.Projects p ON gp.ProjectId = p.Id
          WHERE gp.ProjectId = @projectId
          ORDER BY gp.InvitedAt DESC
        `);
      const list = (guestProjectRows.recordset || []).map((row) => {
        const mail = (row.Email || '').toLowerCase();
        const graphUser = byEmail.get(mail);
        return {
          id: row.Id,
          email: row.Email,
          azureAdOid: row.AzureAdOid,
          projectId: row.ProjectId,
          projectNumber: row.ProjectNumber,
          plant: row.Plant,
          invitedBy: row.InvitedBy,
          invitedAt: row.InvitedAt,
          externalUserState: row.ExternalUserState || (graphUser && graphUser.externalUserState) || 'PendingAcceptance',
          displayName: graphUser ? graphUser.displayName : null,
        };
      });
      return res.json(list);
    }

    let guestCompanyRows = await pool.request().query(`
      SELECT gc.Id, gc.Email, gc.AzureAdOid, gc.CompanyId, gc.InvitedBy, gc.InvitedAt, gc.ExternalUserState, c.CompanyName
      FROM dbo.GuestCompany gc
      JOIN dbo.Companies c ON gc.CompanyId = c.Id
      ORDER BY gc.InvitedAt DESC
    `);
    let list = guestCompanyRows.recordset || [];
    if (companyId) {
      list = list.filter((r) => r.CompanyId === companyId);
    }

    const merged = list.map((row) => {
      const mail = (row.Email || '').toLowerCase();
      const graphUser = byEmail.get(mail);
      return {
        id: row.Id,
        email: row.Email,
        azureAdOid: row.AzureAdOid,
        companyId: row.CompanyId,
        companyName: row.CompanyName,
        invitedBy: row.InvitedBy,
        invitedAt: row.InvitedAt,
        externalUserState: row.ExternalUserState || (graphUser && graphUser.externalUserState) || 'PendingAcceptance',
        displayName: graphUser ? graphUser.displayName : null,
      };
    });

    res.json(merged);
  } catch (err) {
    console.error('GET /api/guest-users error:', err);
    res.status(500).json({ error: 'Failed to list guest users' });
  }
});

router.post('/invite', async (req, res) => {
  try {
    await ensureTablesOnce();
    const { email, companyId, projectId, customMessage } = req.body;
    if (!email || (!companyId && !projectId)) {
      return res.status(400).json({ error: 'email and either companyId or projectId are required' });
    }

    const pool = await getPool();

    if (projectId != null && projectId !== '') {
      const pid = parseInt(projectId, 10);
      if (isNaN(pid)) {
        return res.status(400).json({ error: 'projectId must be a number' });
      }
      const can = await canManageProject(req, pid);
      if (!can) {
        return res.status(403).json({ error: 'You do not have permission to invite guests for this project.' });
      }
      const projectCheck = await pool.request()
        .input('id', sql.Int, pid)
        .query('SELECT Id, ProjectNumber, Plant, CompanyId FROM dbo.Projects WHERE Id = @id');
      if (projectCheck.recordset.length === 0) {
        return res.status(404).json({ error: 'Project not found' });
      }
      const proj = projectCheck.recordset[0];

      const projectLicenseCheck = await checkProjectLicenseForInvite(pool, pid);
      if (!projectLicenseCheck.allowed) {
        return res.status(403).json({ error: projectLicenseCheck.reason || 'License or seat limit exceeded for this project.' });
      }

      if (!graph.isGraphConfigured()) {
        return res.status(503).json({
          error: 'Invitation failed',
          detail: 'Microsoft Graph is not configured. Set AZURE_AD_CLIENT_SECRET in server .env (and in Azure App Service for production). Grant the app User.Invite.All and admin consent.',
        });
      }

      let groupId = null;
      let groupRow = await pool.request()
        .input('projectId', sql.Int, pid)
        .query('SELECT AzureAdGroupId FROM dbo.ProjectAzureAdGroup WHERE ProjectId = @projectId');
      if (groupRow.recordset.length > 0) {
        groupId = groupRow.recordset[0].AzureAdGroupId;
      } else {
        const adminRow = await pool.request()
          .input('projectId', sql.Int, pid)
          .query('SELECT TOP 1 AzureAdOid FROM dbo.ProjectGroupAdmin WHERE ProjectId = @projectId');
        const ownerOid = (adminRow.recordset && adminRow.recordset[0] && adminRow.recordset[0].AzureAdOid) || graph.getGroupOwnerOid();
        const displayName = `${PROJECT_GROUP_PREFIX}${pid}`;
        const description = `Project ${proj.ProjectNumber} (${proj.Plant || ''})`;
        try {
          const group = await graph.createGroup(displayName, description, ownerOid);
          groupId = group.id;
          await pool.request()
            .input('projectId', sql.Int, pid)
            .input('groupId', sql.NVarChar(100), groupId)
            .input('createdBy', sql.NVarChar(256), getUsername(req))
            .query(`
              INSERT INTO dbo.ProjectAzureAdGroup (ProjectId, AzureAdGroupId, CreatedBy)
              VALUES (@projectId, @groupId, @createdBy)
            `);
        } catch (e) {
          console.error('Create project group error:', e.message);
          await writeAudit(pool, req, 'InviteSent', 'Guest', email, proj.CompanyId, `Project group creation failed: ${e.message}`, false);
          return res.status(500).json({ error: 'Failed to create project group', detail: e.message });
        }
      }

      let inviteResult = null;
      try {
        inviteResult = await graph.inviteGuest(email.trim(), INVITE_REDIRECT_URL, customMessage || null);
      } catch (e) {
        await writeAudit(pool, req, 'InviteSent', 'Guest', email, proj.CompanyId, e.message, false);
        return res.status(400).json({ error: 'Invitation failed', detail: e.message });
      }

      const invitedUser = inviteResult.invitedUser || {};
      const invitedOid = invitedUser.id || null;
      const redeemUrl = inviteResult.inviteRedeemUrl || null;
      const state = (invitedUser.externalUserState || 'PendingAcceptance');

      await pool.request()
        .input('email', sql.NVarChar(256), email.trim())
        .input('oid', sql.NVarChar(100), invitedOid)
        .input('projectId', sql.Int, pid)
        .input('invitedBy', sql.NVarChar(256), getUsername(req))
        .input('state', sql.NVarChar(50), state)
        .input('redeemUrl', sql.NVarChar(1000), redeemUrl)
        .query(`
          MERGE dbo.GuestProject AS t
          USING (SELECT @email AS Email, @projectId AS ProjectId) AS s
          ON t.Email = s.Email AND t.ProjectId = s.ProjectId
          WHEN MATCHED THEN
            UPDATE SET AzureAdOid = @oid, InvitedBy = @invitedBy, InvitedAt = GETUTCDATE(), ExternalUserState = @state, InviteRedeemUrl = @redeemUrl
          WHEN NOT MATCHED THEN
            INSERT (Email, AzureAdOid, ProjectId, InvitedBy, ExternalUserState, InviteRedeemUrl)
            VALUES (@email, @oid, @projectId, @invitedBy, @state, @redeemUrl);
        `);

      if (groupId && invitedOid) {
        try {
          await graph.addMemberToGroup(groupId, invitedOid);
        } catch (e) {
          console.warn('Add guest to project group failed:', e.message);
        }
      }

      await writeAudit(pool, req, 'InviteSent', 'Guest', email, proj.CompanyId, `project ${pid}: ${redeemUrl || 'OK'}`, true);

      return res.status(201).json({
        email: email.trim(),
        projectId: pid,
        projectNumber: proj.ProjectNumber,
        plant: proj.Plant,
        externalUserState: state,
        inviteRedeemUrl: redeemUrl,
        invitedUser: { id: invitedOid, displayName: invitedUser.displayName, userPrincipalName: invitedUser.userPrincipalName },
      });
    }

    const cid = parseInt(companyId, 10);
    if (isNaN(cid)) {
      return res.status(400).json({ error: 'companyId must be a number' });
    }
    const canCompany = await canManageCompany(req, cid);
    if (!canCompany) {
      return res.status(403).json({ error: 'You do not have permission to invite guests for this company.' });
    }

    const companyCheck = await pool.request()
      .input('id', sql.Int, cid)
      .query('SELECT Id, CompanyName FROM dbo.Companies WHERE Id = @id');
    if (companyCheck.recordset.length === 0) {
      return res.status(404).json({ error: 'Company not found' });
    }
    const companyName = companyCheck.recordset[0].CompanyName;

    const licenseCheck = await checkCompanyLicenseForInvite(pool, cid);
    if (!licenseCheck.allowed) {
      return res.status(403).json({ error: licenseCheck.reason || 'License or seat limit exceeded.' });
    }

    if (!graph.isGraphConfigured()) {
      return res.status(503).json({
        error: 'Invitation failed',
        detail: 'Microsoft Graph is not configured. Set AZURE_AD_CLIENT_SECRET in server .env (and in Azure App Service for production). Grant the app User.Invite.All and admin consent.',
      });
    }

    let groupId = null;
    let groupRow = await pool.request()
      .input('companyId', sql.Int, cid)
      .query('SELECT AzureAdGroupId FROM dbo.CompanyAzureAdGroup WHERE CompanyId = @companyId');
    if (groupRow.recordset.length > 0) {
      groupId = groupRow.recordset[0].AzureAdGroupId;
    } else if (graph.isGraphConfigured()) {
      try {
        const displayName = `${COMPANY_GROUP_PREFIX}${cid}`;
        const ownerOid = graph.getGroupOwnerOid();
        const group = await graph.createGroup(displayName, `Company ${companyName} (${cid})`, ownerOid);
        groupId = group.id;
        await pool.request()
          .input('companyId', sql.Int, cid)
          .input('groupId', sql.NVarChar(100), groupId)
          .input('createdBy', sql.NVarChar(256), getUsername(req))
          .query(`
            INSERT INTO dbo.CompanyAzureAdGroup (CompanyId, AzureAdGroupId, CreatedBy)
            VALUES (@companyId, @groupId, @createdBy)
          `);
      } catch (e) {
        console.error('Create company group error:', e.message);
        await writeAudit(pool, req, 'InviteSent', 'Guest', email, cid, `Group creation failed: ${e.message}`, false);
        return res.status(500).json({ error: 'Failed to create company group', detail: e.message });
      }
    }

    let inviteResult = null;
    try {
      inviteResult = await graph.inviteGuest(email.trim(), INVITE_REDIRECT_URL, customMessage || null);
    } catch (e) {
      await writeAudit(pool, req, 'InviteSent', 'Guest', email, cid, e.message, false);
      return res.status(400).json({ error: 'Invitation failed', detail: e.message });
    }

    const invitedUser = inviteResult.invitedUser || {};
    const invitedOid = invitedUser.id || null;
    const redeemUrl = inviteResult.inviteRedeemUrl || null;
    const state = (invitedUser.externalUserState || 'PendingAcceptance');

    await pool.request()
      .input('email', sql.NVarChar(256), email.trim())
      .input('oid', sql.NVarChar(100), invitedOid)
      .input('companyId', sql.Int, cid)
      .input('invitedBy', sql.NVarChar(256), getUsername(req))
      .input('state', sql.NVarChar(50), state)
      .input('redeemUrl', sql.NVarChar(1000), redeemUrl)
      .query(`
        MERGE dbo.GuestCompany AS t
        USING (SELECT @email AS Email, @companyId AS CompanyId) AS s
        ON t.Email = s.Email AND t.CompanyId = s.CompanyId
        WHEN MATCHED THEN
          UPDATE SET AzureAdOid = @oid, InvitedBy = @invitedBy, InvitedAt = GETUTCDATE(), ExternalUserState = @state, InviteRedeemUrl = @redeemUrl
        WHEN NOT MATCHED THEN
          INSERT (Email, AzureAdOid, CompanyId, InvitedBy, ExternalUserState, InviteRedeemUrl)
          VALUES (@email, @oid, @companyId, @invitedBy, @state, @redeemUrl);
      `);

    if (groupId && invitedOid) {
      try {
        await graph.addMemberToGroup(groupId, invitedOid);
      } catch (e) {
        console.warn('Add guest to company group failed:', e.message);
      }
    }

    await writeAudit(pool, req, 'InviteSent', 'Guest', email, cid, redeemUrl || 'OK', true);

    res.status(201).json({
      email: email.trim(),
      companyId: cid,
      companyName,
      externalUserState: state,
      inviteRedeemUrl: redeemUrl,
      invitedUser: { id: invitedOid, displayName: invitedUser.displayName, userPrincipalName: invitedUser.userPrincipalName },
    });
  } catch (err) {
    console.error('POST /api/guest-users/invite error:', err);
    res.status(500).json({ error: 'Failed to send invitation' });
  }
});

router.post('/:email/resend', async (req, res) => {
  try {
    await ensureTablesOnce();
    const email = decodeURIComponent(req.params.email || '').trim();
    const projectId = req.query.projectId ? parseInt(req.query.projectId, 10) : null;
    const pool = await getPool();

    if (projectId && !isNaN(projectId)) {
      const row = await pool.request()
        .input('email', sql.NVarChar(256), email)
        .input('projectId', sql.Int, projectId)
        .query('SELECT Id, ProjectId, InviteRedeemUrl FROM dbo.GuestProject WHERE Email = @email AND ProjectId = @projectId');
      if (row.recordset.length === 0) {
        return res.status(404).json({ error: 'Guest not found for this project' });
      }
      const first = row.recordset[0];
      const projRow = await pool.request().input('id', sql.Int, projectId).query('SELECT CompanyId FROM dbo.Projects WHERE Id = @id');
      const companyId = (projRow.recordset && projRow.recordset[0] && projRow.recordset[0].CompanyId) || null;
      await writeAudit(pool, req, 'InviteResend', 'Guest', email, companyId, first.InviteRedeemUrl || 'no URL stored', true);
      return res.json({ message: 'Resend recorded.', inviteRedeemUrl: first.InviteRedeemUrl });
    }

    const row = await pool.request()
      .input('email', sql.NVarChar(256), email)
      .query('SELECT Id, CompanyId, InviteRedeemUrl FROM dbo.GuestCompany WHERE Email = @email');
    if (row.recordset.length === 0) {
      return res.status(404).json({ error: 'Guest not found' });
    }
    const first = row.recordset[0];
    const companyId = first.CompanyId;
    const redeemUrl = first.InviteRedeemUrl;
    await writeAudit(pool, req, 'InviteResend', 'Guest', email, companyId, redeemUrl || 'no URL stored', true);
    res.json({ message: 'Resend recorded; use the original invite link or invite again.', inviteRedeemUrl: redeemUrl });
  } catch (err) {
    console.error('POST /api/guest-users/:email/resend error:', err);
    res.status(500).json({ error: 'Failed to resend' });
  }
});

router.post('/projects/:projectId/admins', async (req, res) => {
  try {
    await ensureTablesOnce();
    if (!(await isAdmin(req))) {
      return res.status(403).json({ error: 'Only app admins can assign project group admins.' });
    }
    const projectId = parseInt(req.params.projectId, 10);
    if (isNaN(projectId)) {
      return res.status(400).json({ error: 'Invalid projectId' });
    }
    const { email, oid } = req.body;
    let targetOid = oid && oid.trim() ? oid.trim() : null;
    if (!targetOid && email) {
      const user = await graph.getUserByEmailOrUpn(email);
      if (!user || !user.id) {
        return res.status(404).json({ error: 'User not found by email. Use an internal user email or provide oid.' });
      }
      targetOid = user.id;
    }
    if (!targetOid) {
      return res.status(400).json({ error: 'Provide email or oid in the request body.' });
    }
    const pool = await getPool();
    const projCheck = await pool.request().input('id', sql.Int, projectId).query('SELECT Id FROM dbo.Projects WHERE Id = @id');
    if (projCheck.recordset.length === 0) {
      return res.status(404).json({ error: 'Project not found' });
    }
    await pool.request()
      .input('projectId', sql.Int, projectId)
      .input('oid', sql.NVarChar(100), targetOid)
      .query(`
        MERGE dbo.ProjectGroupAdmin AS t
        USING (SELECT @projectId AS ProjectId, @oid AS AzureAdOid) AS s
        ON t.ProjectId = s.ProjectId AND t.AzureAdOid = s.AzureAdOid
        WHEN NOT MATCHED THEN INSERT (ProjectId, AzureAdOid) VALUES (s.ProjectId, s.AzureAdOid);
      `);
    res.status(201).json({ projectId, azureAdOid: targetOid });
  } catch (err) {
    console.error('POST /api/guest-users/projects/:projectId/admins error:', err);
    res.status(500).json({ error: err.message });
  }
});

router.delete('/projects/:projectId/admins/:oid', async (req, res) => {
  try {
    await ensureTablesOnce();
    if (!(await isAdmin(req))) {
      return res.status(403).json({ error: 'Only app admins can remove project group admins.' });
    }
    const projectId = parseInt(req.params.projectId, 10);
    const oid = (req.params.oid || '').trim();
    if (isNaN(projectId) || !oid) {
      return res.status(400).json({ error: 'Invalid projectId or oid' });
    }
    const pool = await getPool();
    await pool.request()
      .input('projectId', sql.Int, projectId)
      .input('oid', sql.NVarChar(100), oid)
      .query('DELETE FROM dbo.ProjectGroupAdmin WHERE ProjectId = @projectId AND AzureAdOid = @oid');
    res.json({ removed: true });
  } catch (err) {
    console.error('DELETE /api/guest-users/projects/:projectId/admins/:oid error:', err);
    res.status(500).json({ error: err.message });
  }
});

router.get('/groups', async (req, res) => {
  try {
    await ensureTablesOnce();
    const pool = await getPool();
    const rows = await pool.request().query(`
      SELECT cag.CompanyId, cag.AzureAdGroupId, c.CompanyName, cag.CreatedAt
      FROM dbo.CompanyAzureAdGroup cag
      JOIN dbo.Companies c ON cag.CompanyId = c.Id
      ORDER BY c.CompanyName
    `);
    res.json(rows.recordset || []);
  } catch (err) {
    console.error('GET /api/guest-users/groups error:', err);
    res.status(500).json({ error: 'Failed to list company groups' });
  }
});

async function canManageGroup(req, groupId) {
  if (await isAdmin(req)) return true;
  const pool = await getPool();
  const pr = await pool.request()
    .input('groupId', sql.NVarChar(100), groupId)
    .query('SELECT ProjectId FROM dbo.ProjectAzureAdGroup WHERE AzureAdGroupId = @groupId');
  if ((pr.recordset || []).length > 0) return canManageProject(req, pr.recordset[0].ProjectId);
  const cr = await pool.request()
    .input('groupId', sql.NVarChar(100), groupId)
    .query('SELECT CompanyId FROM dbo.CompanyAzureAdGroup WHERE AzureAdGroupId = @groupId');
  if ((cr.recordset || []).length > 0) return canManageCompany(req, cr.recordset[0].CompanyId);
  return false;
}

router.post('/:oid/groups', async (req, res) => {
  try {
    await ensureTablesOnce();
    const oid = req.params.oid;
    const { groupId } = req.body;
    if (!groupId) {
      return res.status(400).json({ error: 'groupId is required' });
    }
    const can = await canManageGroup(req, groupId);
    if (!can) {
      return res.status(403).json({ error: 'You do not have permission to manage this group.' });
    }
    const pool = await getPool();
    let companyId = null;
    const cr = await pool.request()
      .input('groupId', sql.NVarChar(100), groupId)
      .query('SELECT CompanyId FROM dbo.CompanyAzureAdGroup WHERE AzureAdGroupId = @groupId');
    if (cr.recordset.length > 0) companyId = cr.recordset[0].CompanyId;
    const pr = await pool.request()
      .input('groupId', sql.NVarChar(100), groupId)
      .query('SELECT pag.ProjectId, p.CompanyId FROM dbo.ProjectAzureAdGroup pag JOIN dbo.Projects p ON pag.ProjectId = p.Id WHERE pag.AzureAdGroupId = @groupId');
    if (pr.recordset.length > 0) companyId = pr.recordset[0].CompanyId;

    await graph.addMemberToGroup(groupId, oid);
    await writeAudit(pool, req, 'GroupAdded', 'Guest', oid, companyId, groupId, true);
    res.json({ message: 'Added to group' });
  } catch (err) {
    console.error('POST /api/guest-users/:oid/groups error:', err);
    const pool = await getPool();
    await writeAudit(pool, req, 'GroupAdded', 'Guest', req.params.oid, null, err.message, false).catch(() => {});
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:oid/groups/:groupId', async (req, res) => {
  try {
    await ensureTablesOnce();
    const { oid, groupId } = req.params;
    const can = await canManageGroup(req, groupId);
    if (!can) {
      return res.status(403).json({ error: 'You do not have permission to manage this group.' });
    }
    const pool = await getPool();
    let companyId = null;
    const cr = await pool.request()
      .input('groupId', sql.NVarChar(100), groupId)
      .query('SELECT CompanyId FROM dbo.CompanyAzureAdGroup WHERE AzureAdGroupId = @groupId');
    if (cr.recordset.length > 0) companyId = cr.recordset[0].CompanyId;
    const pr = await pool.request()
      .input('groupId', sql.NVarChar(100), groupId)
      .query('SELECT pag.ProjectId, p.CompanyId FROM dbo.ProjectAzureAdGroup pag JOIN dbo.Projects p ON pag.ProjectId = p.Id WHERE pag.AzureAdGroupId = @groupId');
    if (pr.recordset.length > 0) companyId = pr.recordset[0].CompanyId;

    await graph.removeMemberFromGroup(groupId, oid);
    await writeAudit(pool, req, 'GroupRemoved', 'Guest', oid, companyId, groupId, true);
    res.json({ message: 'Removed from group' });
  } catch (err) {
    console.error('DELETE /api/guest-users/:oid/groups/:groupId error:', err);
    const pool = await getPool();
    await writeAudit(pool, req, 'GroupRemoved', 'Guest', req.params.oid, null, err.message, false).catch(() => {});
    res.status(400).json({ error: err.message });
  }
});

router.get('/audit-log', async (req, res) => {
  try {
    await ensureTablesOnce();
    const pool = await getPool();
    const companyId = req.query.companyId ? parseInt(req.query.companyId, 10) : null;
    const action = req.query.action || null;
    const limit = Math.min(parseInt(req.query.limit, 10) || 100, 500);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

    let where = [];
    const request = pool.request();
    if (companyId && !isNaN(companyId)) {
      where.push('CompanyId = @companyId');
      request.input('companyId', sql.Int, companyId);
    }
    if (action) {
      where.push('Action = @action');
      request.input('action', sql.NVarChar(100), action);
    }
    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await request
      .input('limit', sql.Int, limit)
      .input('offset', sql.Int, offset)
      .query(`
        SELECT Id, Timestamp, ActorOid, ActorEmail, Action, TargetType, TargetId, CompanyId, Details, Success
        FROM dbo.AuditLog
        ${whereClause}
        ORDER BY Timestamp DESC
        OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY
      `);
    res.json(rows.recordset || []);
  } catch (err) {
    console.error('GET /api/guest-users/audit-log error:', err);
    res.status(500).json({ error: 'Failed to load audit log' });
  }
});

router.provisionNewCompany = provisionNewCompany;
router.ensureTablesOnce = ensureTablesOnce;
router.isAdmin = isAdmin;
router.canManageCompany = canManageCompany;
router.getSubscriptionStatusForCompany = getSubscriptionStatusForCompany;
module.exports = router;
