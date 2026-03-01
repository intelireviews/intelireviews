const sql = require('mssql');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '.env.azure') });

const server = process.env.DB_AZURE_SERVER;
const database = process.env.DB_AZURE_NAME;

if (!server || !database) {
  console.error('[db] DB_AZURE_SERVER and DB_AZURE_NAME must be set in server/.env.azure');
  process.exit(1);
}

let pool = null;
let connectingPromise = null;

/**
 * Build the mssql config for Azure AD auth (Managed Identity in production,
 * Azure CLI credentials locally). Uses tedious's built-in
 * azure-active-directory-default which handles token acquisition internally
 * via @azure/identity's DefaultAzureCredential.
 */
function buildConfig() {
  const usePasswordAuth = process.env.USE_SQL_PASSWORD === 'true';

  const base = {
    server,
    database,
    port: parseInt(process.env.DB_PORT, 10) || 1433,
    options: {
      encrypt: true,
      trustServerCertificate: false,
      enableArithAbort: true,
    },
    pool: {
      max: 20,
      min: 0,
      idleTimeoutMillis: 30000,
    },
  };

  if (usePasswordAuth) {
    base.user = process.env.DB_AZURE_USER;
    base.password = process.env.DB_AZURE_PASSWORD;
  } else {
    base.authentication = { type: 'azure-active-directory-default' };
  }

  return base;
}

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
  if (connectingPromise) return connectingPromise;

  connectingPromise = (async () => {
    const config = buildConfig();
    const authLabel = config.authentication ? 'DefaultAzureCredential' : 'username/password';
    console.log(`Connecting to Azure SQL: ${config.server} (${authLabel})`);

    try {
      pool = await connectWithRetry(config);
    } catch (err) {
      connectingPromise = null;
      throw err;
    }
    console.log('Connected to Azure SQL successfully');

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
