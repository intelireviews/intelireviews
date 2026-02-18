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

    pool = await sql.connect(config);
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
