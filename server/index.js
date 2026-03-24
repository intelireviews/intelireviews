// Load environment variables from .env file
require('dotenv').config({ path: __dirname + '/.env' });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: require('path').join(__dirname, '.env.azure') });
}

const isProduction = process.env.NODE_ENV === 'production';
const mode = isProduction ? 'production' : 'development';
const dbHost = process.env.DB_AZURE_SERVER || '(not set)';
const blobAuth = process.env.USE_STORAGE_KEY === 'true' ? 'account key' : 'DefaultAzureCredential';
console.log(`[InteliPlanning] Mode: ${mode} | DB: Azure SQL (${dbHost}) | Blob: ${blobAuth}`);

const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('./middleware/auth');
const { requireCompanyAccess } = require('./middleware/permissions');
const groupsRouter = require('./routes/groups');
const functionsRouter = require('./routes/functions');
const documentTypesRouter = require('./routes/documentTypes');
const productTypesRouter = require('./routes/productTypes');
const wbsItemsRouter = require('./routes/wbsItems');
const projectsRouter = require('./routes/projects');
const statusesRouter = require('./routes/statuses');
const projectTypesRouter = require('./routes/projectTypes');
const rfisRouter = require('./routes/rfis');
const contractSectionsRouter = require('./routes/contractSections');
const uploadRouter = require('./routes/upload');
const submittalStatusesRouter = require('./routes/submittalStatuses');
const submittalTypesRouter = require('./routes/submittalTypes');
const submittalStatusRouter = require('./routes/submittalStatus');
const submittalsRouter = require('./routes/submittals');
const documentsRouter = require('./routes/documents');
const documentStatusRouter = require('./routes/documentStatus');
const submittalDocumentsRouter = require('./routes/submittalDocuments');
const companiesRouter = require('./routes/companies');
const taskTypesRouter = require('./routes/taskTypes');
const scheduleRouter = require('./routes/schedule');
const actualHoursRouter = require('./routes/actualHours');
const projectUserFilterRouter = require('./routes/projectUserFilter');
const engineeringCapacityRouter = require('./routes/engineeringCapacity');
const projectKpisRouter = require('./routes/projectKpis');
const lettersRouter = require('./routes/letters');
const letterStatusesRouter = require('./routes/letterStatuses');
const ecrsRouter = require('./routes/ecrs');
const ecrStatusRouter = require('./routes/ecrStatus');
const workflowsRouter = require('./routes/workflows');
const notificationsRouter = require('./routes/notifications');
const actionItemsRouter = require('./routes/actionItems');
const webhooksRouter = require('./routes/webhooks');
const monitoringRouter = require('./routes/monitoring');
const marketplaceRouter = require('./routes/marketplace');
const designReviewsRouter = require('./routes/designReviews');
const designReviewDocumentsRouter = require('./routes/designReviewDocuments');
const designReviewMembersRouter = require('./routes/designReviewMembers');
const designReviewCommentsRouter = require('./routes/designReviewComments');
const designReviewIssuesRouter = require('./routes/designReviewIssues');
const designReviewTypesRouter = require('./routes/designReviewTypes');
const designReviewChecklistTemplatesRouter = require('./routes/designReviewChecklistTemplates');
const designReviewChecklistResponsesRouter = require('./routes/designReviewChecklistResponses');
let membersRouter;
try { membersRouter = require('./routes/members'); } catch (e) { console.error('[Members route] Load failed:', e.message); membersRouter = null; }
let roleTemplatesRouter;
try { roleTemplatesRouter = require('./routes/roleTemplates'); } catch (e) { console.error('[RoleTemplates route] Load failed:', e.message); roleTemplatesRouter = null; }
// Optional: guest users route (depends on server/graph.js); skip if not in repo so deploy can start
let guestUsersRouter;
try {
  guestUsersRouter = require('./routes/guestUsers');
} catch (e) {
  guestUsersRouter = null;
  if (process.env.NODE_ENV === 'production') {
    console.warn('[InteliPlanning] Guest users route not loaded (missing routes/guestUsers.js or server/graph.js).');
  }
}

const app = express();
const PORT = process.env.PORT || process.env.API_PORT || 5000;
const bodyLimit = process.env.API_BODY_LIMIT || '12mb';

const trustProxyRaw = String(process.env.EXPRESS_TRUST_PROXY || '').trim().toLowerCase();
if (trustProxyRaw === 'false' || trustProxyRaw === '0') {
  app.set('trust proxy', false);
} else if (trustProxyRaw) {
  app.set('trust proxy', trustProxyRaw === 'true' ? 1 : trustProxyRaw);
} else {
  // Default to first proxy hop to support Front Door/App Service and local dev proxy headers.
  app.set('trust proxy', 1);
}

// Security headers – allow MSAL to connect to Microsoft login endpoints
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "'wasm-unsafe-eval'", "https://cdn.syncfusion.com"],
      workerSrc: ["'self'", "blob:", "https://cdn.syncfusion.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.syncfusion.com"],
      fontSrc: ["'self'", "https://cdn.syncfusion.com", "data:"],
      imgSrc: ["'self'", "data:", "blob:", "https:"],
      connectSrc: [
        "'self'",
        "blob:",
        "https://cdn.syncfusion.com",
        "https://login.microsoftonline.com",
        "https://*.login.microsoftonline.com",
        "https://graph.microsoft.com",
        "https://*.blob.core.windows.net",
      ],
      mediaSrc: ["'self'", "blob:"],
      frameSrc: ["'self'", "https://login.microsoftonline.com"],
      formAction: ["'self'", "https://login.microsoftonline.com"],
    },
  },
}));

// Rate limiting (configurable via RATE_LIMIT_MAX; default 50000 per 15 min)
const rateLimitMax = parseInt(process.env.RATE_LIMIT_MAX || '50000', 10) || 50000;
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: rateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});
app.use(limiter);

// CORS from environment
const defaultOrigins = [
  'http://localhost:3000',
  'http://localhost:3001',
  'https://inteliplanning.azurewebsites.net',
  'https://inteliplanning.com',
  'https://www.inteliplanning.com',
].join(',');
const allowedOrigins = (process.env.CORS_ORIGINS || defaultOrigins)
  .split(',')
  .map(o => o.trim());
app.use(cors({
  origin: allowedOrigins,
  credentials: true,
}));

// Webhooks mounted before express.json() for raw body access
app.use('/api/webhooks', webhooksRouter);

// Marketplace landing page (no auth required -- purchaser authenticates via Entra SSO in the UI)
app.use('/marketplace', marketplaceRouter);

app.use(express.json({ limit: bodyLimit }));
app.use(express.urlencoded({ extended: true, limit: bodyLimit }));

// Health check (no auth required). Returns quickly to avoid load balancer timeout; DB check has 5s cap.
app.get('/api/health', async (req, res) => {
  const payload = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    licensingEnforced: process.env.ENFORCE_LICENSING === 'true',
  };
  const DB_TIMEOUT_MS = 5000;
  const dbCheck = (async () => {
    let graph;
    try {
      graph = require('./graph');
      payload.graphConfigured = graph.isGraphConfigured ? graph.isGraphConfigured() : false;
    } catch (_) {
      payload.graphConfigured = false;
    }
    const { getPool } = require('./db');
    const pool = await getPool();
    await pool.request().query('SELECT 1');
    payload.db = 'ok';
    const tables = [];
    try {
      const r = await pool.request().query(`
        SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
        WHERE TABLE_NAME IN ('CompanySubscription', 'CompanyAdmin')
      `);
      if (r.recordset) r.recordset.forEach((row) => tables.push(row.TABLE_NAME));
      payload.tables = tables;
    } catch (_) {
      payload.tables = [];
    }
  })();
  try {
    await Promise.race([
      dbCheck,
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), DB_TIMEOUT_MS)),
    ]);
  } catch (err) {
    payload.db = err && err.message === 'timeout' ? 'timeout' : 'error';
    payload.tables = [];
  }
  res.json(payload);
});

// Auth middleware for all /api routes (except health)
app.use('/api', authMiddleware);

// Multi-tenant isolation: resolve CompanyId and validate project ownership
app.use('/api', requireCompanyAccess());

// Remove approver - register early so it matches before workflows router
app.post('/api/workflows/:id/steps/:stepId/remove', workflowsRouter.handleRemoveStep);

// Auth check endpoint: returns current user when token is valid (for debugging / verification)
app.get('/api/auth/me', (req, res) => {
  res.json({ user: req.user });
});

// Current user's company (resolved via Members table).
app.get('/api/me/company', async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    const { getPool, sql } = require('./db');
    const pool = await getPool();

    if (req.user.oid) {
      const memberRow = await pool.request()
        .input('oid', sql.NVarChar(100), req.user.oid)
        .query(`
          SELECT m.CompanyId, c.CompanyName
          FROM dbo.Members m LEFT JOIN dbo.Companies c ON m.CompanyId = c.Id
          WHERE m.AzureAdOid = @oid
        `);
      if (memberRow.recordset.length > 0 && memberRow.recordset[0].CompanyId != null) {
        return res.json({ companyId: memberRow.recordset[0].CompanyId, companyName: memberRow.recordset[0].CompanyName || null });
      }
    }

    const emailOrUsername = req.user.email || req.user.username || '';
    if (!req.user.oid && emailOrUsername) {
      const memberRow = await pool.request()
        .input('email', sql.NVarChar(200), emailOrUsername)
        .query(`
          SELECT m.CompanyId, c.CompanyName
          FROM dbo.Members m LEFT JOIN dbo.Companies c ON m.CompanyId = c.Id
          WHERE m.Email = @email
        `);
      if (memberRow.recordset.length > 0 && memberRow.recordset[0].CompanyId != null) {
        return res.json({ companyId: memberRow.recordset[0].CompanyId, companyName: memberRow.recordset[0].CompanyName || null });
      }
    }

    res.json({ companyId: null, companyName: null });
  } catch (err) {
    console.error('GET /api/me/company error:', err);
    res.status(500).json({ error: 'Failed to resolve company' });
  }
});

// Subscription status for login-time enforcement (ENFORCE_SUBSCRIPTION_AT_LOGIN=true)
app.get('/api/auth/subscription-status', async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ allowed: false, reason: 'Not authenticated.' });
    }
    if (process.env.ENFORCE_SUBSCRIPTION_AT_LOGIN !== 'true') {
      return res.json({ allowed: true });
    }

    const { getPool, sql } = require('./db');
    const pool = await getPool();

    const membersExist = (await pool.request().query("SELECT OBJECT_ID('dbo.Members', 'U') AS tid")).recordset[0].tid != null;
    const appAdminExist = (await pool.request().query("SELECT OBJECT_ID('dbo.AppAdmin', 'U') AS tid")).recordset[0].tid != null;

    // Check APP_ADMIN_EMAIL for dev mode admin bypass
    const emailOrUsername = req.user.email || req.user.username || '';
    const adminEmails = (process.env.APP_ADMIN_EMAIL || '')
      .split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (adminEmails.length && emailOrUsername && adminEmails.includes(emailOrUsername.toLowerCase())) {
      return res.json({ allowed: true });
    }

    // Account admins bypass
    if (req.user.oid) {
      const parts = [];
      if (membersExist) parts.push("SELECT 1 FROM dbo.Members WHERE AzureAdOid = @oid AND AccountRole = 'account_admin'");
      if (appAdminExist) parts.push('SELECT 1 FROM dbo.AppAdmin WHERE AzureAdOid = @oid');

      if (parts.length > 0) {
        const adminCheck = await pool.request()
          .input('oid', sql.NVarChar(100), req.user.oid)
          .query(parts.join(' UNION ALL '));
        if (adminCheck.recordset.length > 0) return res.json({ allowed: true });
      }
    }

    // Resolve company via Members table
    let companyId = null;
    if (membersExist && req.user.oid) {
      const memberRow = await pool.request()
        .input('oid', sql.NVarChar(100), req.user.oid)
        .query('SELECT CompanyId FROM dbo.Members WHERE AzureAdOid = @oid');
      if (memberRow.recordset.length > 0) companyId = memberRow.recordset[0].CompanyId;
    }
    if (companyId == null && membersExist && emailOrUsername) {
      const memberRow = await pool.request()
        .input('email', sql.NVarChar(200), emailOrUsername)
        .query('SELECT CompanyId FROM dbo.Members WHERE Email = @email');
      if (memberRow.recordset.length > 0) companyId = memberRow.recordset[0].CompanyId;
    }

    if (companyId == null) return res.json({ allowed: true });

    // Check subscription table exists
    const subTableExist = (await pool.request().query("SELECT OBJECT_ID('dbo.CompanySubscription', 'U') AS tid")).recordset[0].tid != null;
    if (!subTableExist) return res.json({ allowed: true });

    const subRow = await pool.request()
      .input('cid', sql.Int, companyId)
      .query(`
        SELECT TOP 1 Status, SeatLimit
        FROM dbo.CompanySubscription
        WHERE CompanyId = @cid
        ORDER BY CASE Status WHEN 'active' THEN 0 ELSE 1 END, StartsAt DESC
      `);

    if (subRow.recordset.length === 0) {
      return res.json({ allowed: false, reason: 'No subscription found. Purchase from Azure Marketplace.' });
    }

    const sub = subRow.recordset[0];
    if (sub.Status !== 'active') {
      return res.json({ allowed: false, reason: `Subscription is ${sub.Status}. Contact your administrator or renew from Azure Marketplace.` });
    }

    // Seat limit enforcement via Members table
    if (sub.SeatLimit != null && membersExist) {
      const seatCount = await pool.request()
        .input('cid', sql.Int, companyId)
        .query("SELECT COUNT(*) AS cnt FROM dbo.Members WHERE CompanyId = @cid AND Status = 'active'");
      if (seatCount.recordset[0].cnt > sub.SeatLimit) {
        return res.json({ allowed: false, reason: `Seat limit exceeded (${seatCount.recordset[0].cnt}/${sub.SeatLimit}). Upgrade your plan.` });
      }
    }

    res.json({ allowed: true });
  } catch (err) {
    console.error('GET /api/auth/subscription-status error:', err);
    res.status(500).json({ allowed: false, reason: 'Could not check subscription status.' });
  }
});

// Routes
app.use('/api/groups', groupsRouter);
app.use('/api/functions', functionsRouter);
app.use('/api/document-types', documentTypesRouter);
app.use('/api/product-types', productTypesRouter);
app.use('/api/wbs-items', wbsItemsRouter);
app.use('/api/projects', projectsRouter);
app.use('/api/statuses', statusesRouter);
app.use('/api/project-types', projectTypesRouter);
app.use('/api/rfis', rfisRouter);
app.use('/api/contract-sections', contractSectionsRouter);
app.use('/api/upload', uploadRouter);
app.use('/api/submittal-statuses', submittalStatusesRouter);
app.use('/api/submittal-types', submittalTypesRouter);
app.use('/api/submittal-workflow-status', submittalStatusRouter);
app.use('/api/submittals', submittalsRouter);
app.use('/api/documents', documentsRouter);
app.use('/api/document-status', documentStatusRouter);
app.use('/api/submittal-documents', submittalDocumentsRouter);
app.use('/api/companies', companiesRouter);
if (guestUsersRouter) app.use('/api/guest-users', guestUsersRouter);
app.use('/api/task-types', taskTypesRouter);
app.use('/api/schedule', scheduleRouter);
app.use('/api/actual-hours', actualHoursRouter);
app.use('/api/project-user-filter', projectUserFilterRouter);
app.use('/api/engineering-capacity', engineeringCapacityRouter);
app.use('/api/project-kpis', projectKpisRouter);
app.use('/api/letters', lettersRouter);
app.use('/api/letter-statuses', letterStatusesRouter);
app.use('/api/ecrs', ecrsRouter);
app.use('/api/ecr-status', ecrStatusRouter);
app.use('/api/workflows', workflowsRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/action-items', actionItemsRouter);
app.use('/api/monitoring', monitoringRouter);
if (membersRouter) app.use('/api/members', membersRouter);
if (roleTemplatesRouter) app.use('/api/role-templates', roleTemplatesRouter);
app.use('/api/design-reviews', designReviewsRouter);
app.use('/api/design-review-documents', designReviewDocumentsRouter);
app.use('/api/design-review-members', designReviewMembersRouter);
app.use('/api/design-review-comments', designReviewCommentsRouter);
app.use('/api/design-review-issues', designReviewIssuesRouter);
app.use('/api/design-review-types', designReviewTypesRouter);
app.use('/api/design-review-checklist-templates', designReviewChecklistTemplatesRouter);
app.use('/api/design-review-checklist-responses', designReviewChecklistResponsesRouter);

// Serve React static files in production
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '..', 'build')));

  app.get('/{*splat}', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'build', 'index.html'));
  });
}

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err.message);
  res.status(err.status || 500).json({ error: 'Internal server error' });
});

// Production: fail fast if Azure AD auth env is missing (token validation would fail with 401)
if (process.env.NODE_ENV === 'production') {
  if (!process.env.AZURE_AD_TENANT_ID || !process.env.AZURE_AD_CLIENT_ID) {
    console.error('Production requires AZURE_AD_TENANT_ID and AZURE_AD_CLIENT_ID. Set them in Azure App Service Configuration.');
    process.exit(1);
  }
}

// Start server
const server = app.listen(PORT, async () => {
  console.log(`InteliPlanning API server running on http://localhost:${PORT}`);
  try {
    const { getPool } = require('./db');
    const p = await getPool();
    const r = await p.request().query('SELECT COUNT(*) AS cnt FROM dbo.Projects');
    console.log(`DB check: ${r.recordset[0].cnt} projects in database`);
    if (guestUsersRouter && guestUsersRouter.ensureTablesOnce) {
      await guestUsersRouter.ensureTablesOnce();
      console.log('Guest/tables ensure complete');
    }
  } catch (err) {
    console.error('DB startup check failed:', err.message);
  }

  // Start directory sync service
  try {
    const directorySync = require('./services/directorySync');
    directorySync.startSync();
  } catch (err) {
    console.warn('[DirectorySync] Could not start:', err.message);
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n[FATAL] Port ${PORT} is already in use. Kill the existing process and retry.\n`);
    process.exit(1);
  }
  throw err;
});
