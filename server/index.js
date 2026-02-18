// Load environment variables from .env file
require('dotenv').config({ path: __dirname + '/.env' });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: require('path').join(__dirname, '.env.azure') });
}

// Startup banner: dev vs production, DB target, Blob auth (same logic as db.js for DB)
const useAzureCredentials = process.env.DB_TARGET === 'azure' && !!process.env.DB_AZURE_SERVER;
const isProduction = process.env.NODE_ENV === 'production';
const dbHost = useAzureCredentials
  ? process.env.DB_AZURE_SERVER
  : (isProduction ? process.env.DB_SERVER : process.env.DB_AZURE_SERVER);
const mode = isProduction ? 'production' : 'development';
const dbLabel = dbHost && dbHost.includes('.database.windows.net') ? `Azure SQL (${dbHost})` : (dbHost ? `SQL Server (${dbHost})` : 'not set');
const blobAuth = process.env.USE_STORAGE_KEY === 'true' ? 'account key' : 'DefaultAzureCredential';
console.log(`[InteliPlanning] Mode: ${mode} | DB: ${dbLabel} | Blob: ${blobAuth}`);

const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('./middleware/auth');
const groupsRouter = require('./routes/groups');
const documentTypesRouter = require('./routes/documentTypes');
const productTypesRouter = require('./routes/productTypes');
const wbsItemsRouter = require('./routes/wbsItems');
const projectsRouter = require('./routes/projects');
const statusesRouter = require('./routes/statuses');
const projectTypesRouter = require('./routes/projectTypes');
const rfisRouter = require('./routes/rfis');
const rfiStatusesRouter = require('./routes/rfiStatuses');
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
const usersRouter = require('./routes/users');
const taskTypesRouter = require('./routes/taskTypes');
const tasksRouter = require('./routes/tasks');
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

// Security headers – allow MSAL to connect to Microsoft login endpoints
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.syncfusion.com"],
      fontSrc: ["'self'", "https://cdn.syncfusion.com", "data:"],
      imgSrc: ["'self'", "data:", "blob:", "https:"],
      connectSrc: [
        "'self'",
        "https://login.microsoftonline.com",
        "https://*.login.microsoftonline.com",
        "https://graph.microsoft.com",
        "https://*.blob.core.windows.net",
      ],
      frameSrc: ["'self'", "https://login.microsoftonline.com"],
      formAction: ["'self'", "https://login.microsoftonline.com"],
    },
  },
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000,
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

app.use(express.json());

// Health check (no auth required)
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Auth middleware for all /api routes (except health)
app.use('/api', authMiddleware);

// Auth check endpoint: returns current user when token is valid (for debugging / verification)
app.get('/api/auth/me', (req, res) => {
  res.json({ user: req.user });
});

// Routes
app.use('/api/groups', groupsRouter);
app.use('/api/document-types', documentTypesRouter);
app.use('/api/product-types', productTypesRouter);
app.use('/api/wbs-items', wbsItemsRouter);
app.use('/api/projects', projectsRouter);
app.use('/api/statuses', statusesRouter);
app.use('/api/project-types', projectTypesRouter);
app.use('/api/rfi-statuses', rfiStatusesRouter);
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
app.use('/api/users', usersRouter);
if (guestUsersRouter) app.use('/api/guest-users', guestUsersRouter);
app.use('/api/task-types', taskTypesRouter);
app.use('/api/tasks', tasksRouter);

// Serve React static files in production
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '..', 'build')));

  app.get('*', (req, res) => {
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
app.listen(PORT, async () => {
  console.log(`InteliPlanning API server running on http://localhost:${PORT}`);
  try {
    const { getPool } = require('./db');
    const p = await getPool();
    const r = await p.request().query('SELECT COUNT(*) AS cnt FROM dbo.Projects');
    console.log(`DB check: ${r.recordset[0].cnt} projects in database`);
  } catch (err) {
    console.error('DB startup check failed:', err.message);
  }
});
