#!/usr/bin/env node
/**
 * Migrate data from local SQL Server to Azure SQL Database
 * 
 * Usage:
 *   1. Set SOURCE (local) in server/.env
 *   2. Create server/.env.azure with Azure SQL connection:
 *      DB_AZURE_SERVER=inteliplanning.database.windows.net
 *      DB_AZURE_USER=<admin-user>
 *      DB_AZURE_PASSWORD=<password>
 *      DB_AZURE_NAME=InteliPlanning
 *   3. Run: node scripts/migrate-db-to-azure.js
 * 
 * Or set env vars before running:
 *   set DB_AZURE_SERVER=inteliplanning.database.windows.net
 *   set DB_AZURE_USER=...
 *   node scripts/migrate-db-to-azure.js
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', 'server', '.env') });
require('dotenv').config({ path: require('path').join(__dirname, '..', 'server', '.env.azure') });

const sql = require('mssql');

// Source: local SQL Server (from server/.env)
const sourceConfig = {
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  server: process.env.DB_SERVER,
  port: parseInt(process.env.DB_PORT, 10) || 1433,
  database: process.env.DB_NAME,
  options: {
    encrypt: false,
    trustServerCertificate: true,
    enableArithAbort: true,
  },
};

// Target: Azure SQL (from server/.env.azure or DB_AZURE_*)
const targetConfig = {
  user: process.env.DB_AZURE_USER || process.env.DB_USER,
  password: process.env.DB_AZURE_PASSWORD || process.env.DB_PASSWORD,
  server: process.env.DB_AZURE_SERVER || process.env.DB_SERVER,
  database: process.env.DB_AZURE_NAME || process.env.DB_NAME,
  options: {
    encrypt: true,
    trustServerCertificate: false,
    enableArithAbort: true,
  },
};

// Tables in dependency order (parents before children)
const TABLES = [
  'DocumentStatus',
  'Groups',
  'Statuses',
  'Companies',
  'ProjectTypes',
  'TaskTypes',
  'ProductTypes',
  'DocumentTypes',
  'Projects',
  'SubmittalStatus',
  'SubmittalReturnStatus',
  'SubmittalTypes',
  'RFIStatuses',
  'WBSItems',
  'ContractSections',
  'ProjectTasks',
  'Documents',
  'Users',
  'UserProjects',
  'SubmittalItems',
  'SubmittalDocuments',
  'SubmittalAttachments',
  'RFIs',
  'RFIAttachments',
  'RFICoReviewers',
  'RFIReferences',
  'Outages',
];

async function getColumns(pool, tableName) {
  const result = await pool.request().query(`
    SELECT c.name, t.name AS typeName, c.max_length, c.precision, c.scale, CAST(c.is_identity AS INT) AS is_identity
    FROM sys.columns c
    JOIN sys.types t ON c.user_type_id = t.user_type_id
    WHERE c.object_id = OBJECT_ID('dbo.[${tableName}]')
    ORDER BY c.column_id
  `);
  return result.recordset;
}

async function tableExists(pool, tableName) {
  const r = await pool.request().query(`
    SELECT 1 FROM sys.tables WHERE name = '${tableName.replace(/'/g, "''")}' AND schema_id = SCHEMA_ID('dbo')
  `);
  return r.recordset.length > 0;
}

async function copyTable(sourcePool, targetPool, tableName) {
  const srcExists = await tableExists(sourcePool, tableName);
  if (!srcExists) {
    console.log(`  ${tableName}: (not in source, skip)`);
    return 0;
  }
  const tgtExists = await tableExists(targetPool, tableName);
  if (!tgtExists) {
    console.log(`  ${tableName}: (not in target - run app against Azure first to create schema, skip)`);
    return 0;
  }

  const columns = await getColumns(sourcePool, tableName);
  const hasIdentityColumn = columns.some(c => c.is_identity || c.name === 'Id');
  const colNames = columns.map(c => `[${c.name}]`).join(', ');
  
  const sourceResult = await sourcePool.request().query(`SELECT ${colNames} FROM dbo.[${tableName}]`);
  const rows = sourceResult.recordset;
  
  if (rows.length === 0) {
    console.log(`  ${tableName}: 0 rows (skip)`);
    return 0;
  }

  const batches = [];
  if (hasIdentityColumn) batches.push(`SET IDENTITY_INSERT dbo.[${tableName}] ON`);
  for (const row of rows) {
    const values = columns.map(c => {
      const v = row[c.name];
      if (v === null || v === undefined) return 'NULL';
      if (typeof v === 'string') return `N'${String(v).replace(/'/g, "''")}'`;
      if (v instanceof Date) return `'${v.toISOString().slice(0, 23)}'`;
      if (typeof v === 'boolean') return v ? 1 : 0;
      return v;
    });
    batches.push(`INSERT INTO dbo.[${tableName}] (${colNames}) VALUES (${values.join(', ')})`);
  }
  if (hasIdentityColumn) batches.push(`SET IDENTITY_INSERT dbo.[${tableName}] OFF`);

  const batchSql = batches.join(';\n');
  await targetPool.request().query(batchSql);
  console.log(`  ${tableName}: ${rows.length} rows`);
  return rows.length;
}

async function main() {
  if (!process.env.DB_AZURE_SERVER && !process.env.DB_AZURE_USER) {
    console.error(`
ERROR: Azure SQL credentials not found.
Create server/.env.azure with:
  DB_AZURE_SERVER=inteliplanning.database.windows.net
  DB_AZURE_USER=CloudSA2f2aa80a
  DB_AZURE_PASSWORD=<your-password>
  DB_AZURE_NAME=InteliPlanning

Or get the connection from Azure Portal > SQL Server > Connection strings
`);
    process.exit(1);
  }

  console.log('Connecting to source (local)...');
  const sourcePool = await sql.connect(sourceConfig);
  console.log('Connected to source:', sourceConfig.server);

  console.log('Connecting to target (Azure SQL)...');
  const targetPool = await sql.connect(targetConfig);
  console.log('Connected to target:', targetConfig.server);

  console.log('\nDisabling FK constraints and clearing target tables...');
  const disableFk = `
    DECLARE @sql NVARCHAR(MAX) = '';
    SELECT @sql += 'ALTER TABLE ' + QUOTENAME(OBJECT_SCHEMA_NAME(parent_object_id)) + '.' + QUOTENAME(OBJECT_NAME(parent_object_id)) + ' NOCHECK CONSTRAINT ' + QUOTENAME(name) + ';'
    FROM sys.foreign_keys;
    IF @sql <> '' EXEC sp_executesql @sql;
  `;
  const enableFk = `
    DECLARE @sql NVARCHAR(MAX) = '';
    SELECT @sql += 'ALTER TABLE ' + QUOTENAME(OBJECT_SCHEMA_NAME(parent_object_id)) + '.' + QUOTENAME(OBJECT_NAME(parent_object_id)) + ' WITH CHECK CHECK CONSTRAINT ' + QUOTENAME(name) + ';'
    FROM sys.foreign_keys;
    IF @sql <> '' EXEC sp_executesql @sql;
  `;
  await targetPool.request().query(disableFk);
  for (const t of TABLES) {
    try {
      if (await tableExists(targetPool, t)) {
        await targetPool.request().query(`DELETE FROM dbo.[${t}]`);
      }
    } catch (_) {}
  }
  await targetPool.request().query(enableFk);

  console.log('\nMigrating tables...');
  let total = 0;
  for (const table of TABLES) {
    try {
      const count = await copyTable(sourcePool, targetPool, table);
      total += count;
    } catch (err) {
      console.error(`  ${table}: ERROR -`, err.message);
    }
  }

  await sourcePool.close();
  await targetPool.close();
  console.log(`\nDone. Total rows migrated: ${total}`);
}

main().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
