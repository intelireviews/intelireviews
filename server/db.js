const sql = require('mssql');
const path = require('path');

// Load .env.azure when DB_TARGET=azure (for local dev against Azure SQL)
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: path.join(__dirname, '.env.azure') });
}

// Production uses DB_* (Azure values from App Service). Local + DB_TARGET=azure uses DB_AZURE_*
const useAzureCredentials = process.env.DB_TARGET === 'azure' && !!process.env.DB_AZURE_SERVER;
const isProduction = process.env.NODE_ENV === 'production';
const needsEncryption = isProduction || useAzureCredentials;

const config = {
  user: useAzureCredentials ? process.env.DB_AZURE_USER : process.env.DB_USER,
  password: useAzureCredentials ? process.env.DB_AZURE_PASSWORD : process.env.DB_PASSWORD,
  server: useAzureCredentials ? process.env.DB_AZURE_SERVER : process.env.DB_SERVER,
  port: parseInt(process.env.DB_PORT, 10) || 1433,
  database: useAzureCredentials ? process.env.DB_AZURE_NAME : process.env.DB_NAME,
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

let pool = null;

async function getPool() {
  if (!pool) {
    pool = await sql.connect(config);
    console.log(`Connected to SQL Server (${config.server}) - ${config.database}`);
  }
  return pool;
}

module.exports = { getPool, sql };
