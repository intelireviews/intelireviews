const sql = require('mssql');
const path = require('path');

// Load .env.azure when DB_TARGET=azure (for local dev against Azure SQL)
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: path.join(__dirname, '.env.azure') });
}

const isProduction = process.env.NODE_ENV === 'production';
const useAzureCredentials = process.env.DB_TARGET === 'azure' && !!process.env.DB_AZURE_SERVER;

// Use Managed Identity / Azure CLI unless explicitly opting into password auth
const usePasswordAuth = process.env.USE_SQL_PASSWORD === 'true';
const useManagedIdentity = !usePasswordAuth && (isProduction || useAzureCredentials);

let pool = null;
let connectingPromise = null;

/**
 * Build the mssql config for Azure AD auth (Managed Identity in production,
 * Azure CLI credentials locally). Uses tedious's built-in
 * azure-active-directory-default which handles token acquisition internally
 * via @azure/identity's DefaultAzureCredential.
 */
function buildManagedIdentityConfig() {
  // When DB_TARGET=azure and DB_AZURE_SERVER are set, always use Azure SQL (dev and prod)
  const server = useAzureCredentials
    ? process.env.DB_AZURE_SERVER
    : (isProduction ? process.env.DB_SERVER : process.env.DB_AZURE_SERVER);
  const database = useAzureCredentials
    ? process.env.DB_AZURE_NAME
    : (isProduction ? process.env.DB_NAME : process.env.DB_AZURE_NAME);

  return {
    server,
    database,
    port: parseInt(process.env.DB_PORT, 10) || 1433,
    options: {
      encrypt: true,
      trustServerCertificate: false,
      enableArithAbort: true,
    },
    authentication: {
      type: 'azure-active-directory-default',
    },
    pool: {
      max: 20,
      min: 0,
      idleTimeoutMillis: 30000,
    },
  };
}

/**
 * Build the mssql config for username/password auth (local dev fallback).
 */
function buildPasswordConfig() {
  const server = useAzureCredentials ? process.env.DB_AZURE_SERVER : process.env.DB_SERVER;
  const database = useAzureCredentials ? process.env.DB_AZURE_NAME : process.env.DB_NAME;
  const needsEncryption = isProduction || useAzureCredentials;

  return {
    user: useAzureCredentials ? process.env.DB_AZURE_USER : process.env.DB_USER,
    password: useAzureCredentials ? process.env.DB_AZURE_PASSWORD : process.env.DB_PASSWORD,
    server,
    database,
    port: parseInt(process.env.DB_PORT, 10) || 1433,
    options: {
      encrypt: Boolean(needsEncryption),
      trustServerCertificate: !needsEncryption,
      enableArithAbort: true,
    },
    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30000,
    },
  };
}

// Retry delays (ms) for Serverless cold start (DB resuming after auto-pause)
const CONNECT_RETRY_DELAYS_MS = [5000, 15000, 30000];
const MAX_CONNECT_ATTEMPTS = 1 + CONNECT_RETRY_DELAYS_MS.length;

function isRetryableConnectionError(err) {
  const msg = (err && err.message) ? String(err.message).toLowerCase() : '';
  const code = err && err.code;
  return (
    msg.includes('timeout') ||
    msg.includes('econnrefused') ||
    msg.includes('connection') ||
    msg.includes('unable to connect') ||
    msg.includes('database is unavailable') ||
    msg.includes('resuming') ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNREFUSED' ||
    code === 'ESOCKET'
  );
}

async function connectWithRetry(config) {
  let lastErr;
  for (let attempt = 1; attempt <= MAX_CONNECT_ATTEMPTS; attempt++) {
    try {
      return await sql.connect(config);
    } catch (err) {
      lastErr = err;
      if (attempt < MAX_CONNECT_ATTEMPTS && isRetryableConnectionError(err)) {
        const delayMs = CONNECT_RETRY_DELAYS_MS[attempt - 1];
        console.warn(`SQL connection attempt ${attempt}/${MAX_CONNECT_ATTEMPTS} failed (${err.message}), retrying in ${delayMs / 1000}s...`);
        await new Promise((r) => setTimeout(r, delayMs));
      } else {
        throw err;
      }
    }
  }
  throw lastErr;
}

async function getPool() {
  if (pool) return pool;

  // Prevent multiple concurrent callers from each creating their own connection
  if (connectingPromise) return connectingPromise;

  connectingPromise = (async () => {
    let config;
    if (useManagedIdentity) {
      config = buildManagedIdentityConfig();
      console.log(`Connecting to Azure SQL: ${config.server} (DefaultAzureCredential)`);
    } else {
      config = buildPasswordConfig();
      console.log(`Connecting to SQL Server: ${config.server} (username/password)`);
    }

    pool = await connectWithRetry(config);
    console.log('Connected to SQL Server successfully');

    // On pool error, clear it so the next getPool() call reconnects with a fresh token
    pool.on('error', (err) => {
      console.error('SQL pool error, clearing pool for reconnection:', err.message);
      pool = null;
      connectingPromise = null;
    });

    connectingPromise = null;
    return pool;
  })();

  return connectingPromise;
}

module.exports = { getPool, sql };
