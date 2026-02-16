/**
 * Generate SQL Restore File with Schema + Data
 * Connects to the database, exports all table data, and generates a
 * self-contained .sql file with DROP/CREATE/INSERT statements.
 * 
 * Run: node server/generate-sql-restore.js
 * Output: database/restore_YYYY-MM-DD_HHmm.sql
 */
require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const fs = require('fs');
const path = require('path');
const { getPool, sql } = require('./db');

// Tables in FK dependency order (parents first)
const TABLE_ORDER = [
  'Companies',
  'DocumentStatus',
  'DocumentTypes',
  'ProductTypes',
  'ProjectTypes',
  'Statuses',
  'SubmittalStatus',
  'Users',
  'Projects',
  'Groups',
  'RFIStatuses',
  'TaskTypes',
  'SubmittalTypes',
  'UserProjects',
  'ContractSections',
  'Outages',
  'SubmittalReturnStatus',
  'WBSItems',
  'ProjectTasks',
  'SubmittalItems',
  'Documents',
  'RFIs',
  'SubmittalDocuments',
  'SubmittalAttachments',
  'RFIAttachments',
  'RFICoReviewers',
  'RFIReferences',
];

// Reverse order for deletes
const DELETE_ORDER = [...TABLE_ORDER].reverse();

function escapeSQL(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') return String(value);
  if (value instanceof Date) {
    return `'${value.toISOString().replace('T', ' ').replace('Z', '')}'`;
  }
  const str = String(value).replace(/'/g, "''");
  return `N'${str}'`;
}

async function getColumnInfo(pool, table) {
  const result = await pool.request()
    .input('table', sql.NVarChar, table)
    .query(`SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE
            FROM INFORMATION_SCHEMA.COLUMNS 
            WHERE TABLE_NAME = @table AND TABLE_SCHEMA = 'dbo'
            ORDER BY ORDINAL_POSITION`);
  return result.recordset;
}

async function getIdentityColumns(pool, table) {
  const result = await pool.request()
    .input('table', sql.NVarChar, table)
    .query(`SELECT c.name FROM sys.columns c 
            WHERE c.object_id = OBJECT_ID('dbo.' + @table) AND c.is_identity = 1`);
  return result.recordset.map(r => r.name);
}

async function generate() {
  console.log('Connecting to database...');
  const pool = await getPool();
  console.log('Connected. Generating SQL restore file...\n');

  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const timeStr = now.toTimeString().slice(0, 5).replace(':', '');
  const timestamp = `${dateStr}_${timeStr}`;
  const friendlyDate = `${dateStr} ${now.toTimeString().slice(0, 5)}`;

  const lines = [];
  const write = (text = '') => lines.push(text);

  // Header
  write(`-- =====================================================`);
  write(`-- InteliPlanning Database FULL Restore (Schema + Data)`);
  write(`-- Generated: ${friendlyDate}`);
  write(`-- Target: InteliPlanning (Azure SQL / SQL Server)`);
  write(`-- =====================================================`);
  write(`--`);
  write(`-- This file contains the complete database schema AND all data.`);
  write(`-- Running this will DROP all tables and recreate them with data.`);
  write(`--`);
  write(`-- USAGE:`);
  write(`--   SSMS: Open and execute`);
  write(`--   sqlcmd: sqlcmd -S <server> -d InteliPlanning -U <user> -P <pass> -i <this-file>`);
  write(`--   Azure Data Studio: Open and run`);
  write(`--`);
  write(`-- WARNING: This script DROPS all existing tables and data!`);
  write(`-- =====================================================`);
  write();
  write(`SET NOCOUNT ON;`);
  write(`SET XACT_ABORT ON;`);
  write();
  write(`PRINT '=====================================================';`);
  write(`PRINT 'InteliPlanning Full Database Restore';`);
  write(`PRINT 'Generated: ${friendlyDate}';`);
  write(`PRINT 'Starting restore process...';`);
  write(`PRINT '=====================================================';`);
  write(`PRINT '';`);
  write();

  // ---- PHASE 1: Drop FKs ----
  write(`-- =====================================================`);
  write(`-- PHASE 1: DROP ALL FOREIGN KEY CONSTRAINTS`);
  write(`-- =====================================================`);
  write();
  write(`PRINT 'PHASE 1: Dropping foreign key constraints...';`);
  write();
  write(`DECLARE @fksql NVARCHAR(MAX) = N'';`);
  write(`SELECT @fksql += N'ALTER TABLE ' + QUOTENAME(OBJECT_SCHEMA_NAME(parent_object_id))`);
  write(`    + '.' + QUOTENAME(OBJECT_NAME(parent_object_id))`);
  write(`    + ' DROP CONSTRAINT ' + QUOTENAME(name) + ';' + CHAR(13)`);
  write(`FROM sys.foreign_keys`);
  write(`WHERE OBJECT_SCHEMA_NAME(parent_object_id) = 'dbo';`);
  write(`IF LEN(@fksql) > 0 EXEC sp_executesql @fksql;`);
  write(`PRINT '  Foreign key constraints dropped.';`);
  write(`GO`);
  write();

  // ---- PHASE 2: Drop tables ----
  write(`-- =====================================================`);
  write(`-- PHASE 2: DROP ALL TABLES`);
  write(`-- =====================================================`);
  write();
  write(`PRINT '';`);
  write(`PRINT 'PHASE 2: Dropping existing tables...';`);
  write();
  for (const table of DELETE_ORDER) {
    write(`IF OBJECT_ID('dbo.${table}', 'U') IS NOT NULL DROP TABLE dbo.[${table}];`);
  }
  write(`PRINT '  All tables dropped.';`);
  write(`GO`);
  write();

  // ---- PHASE 3: Read schema file and include it ----
  write(`-- =====================================================`);
  write(`-- PHASE 3: CREATE TABLES`);
  write(`-- =====================================================`);
  write();
  write(`PRINT '';`);
  write(`PRINT 'PHASE 3: Creating tables...';`);
  write();

  const schemaPath = path.join(__dirname, '..', 'database', 'azure_schema.sql');
  const schemaSQL = fs.readFileSync(schemaPath, 'utf8');
  write(schemaSQL);
  write();

  // ---- PHASE 4: Insert data ----
  write(`-- =====================================================`);
  write(`-- PHASE 4: INSERT DATA`);
  write(`-- =====================================================`);
  write();
  write(`PRINT '';`);
  write(`PRINT 'PHASE 4: Inserting data...';`);
  write();

  let totalRows = 0;

  for (const table of TABLE_ORDER) {
    let rows;
    try {
      const result = await pool.request().query(`SELECT * FROM dbo.[${table}]`);
      rows = result.recordset;
    } catch (err) {
      console.log(`  ${table}: SKIPPED (${err.message.substring(0, 50)})`);
      continue;
    }

    if (!rows || rows.length === 0) {
      console.log(`  ${table}: 0 rows (skipped)`);
      continue;
    }

    const identityCols = await getIdentityColumns(pool, table);
    const columnInfo = await getColumnInfo(pool, table);
    const hasIdentity = identityCols.length > 0;
    const columns = columnInfo.map(c => c.COLUMN_NAME);

    write(`-- -------------------------------------------------`);
    write(`-- ${table} (${rows.length} rows)`);
    write(`-- -------------------------------------------------`);

    if (hasIdentity) {
      write(`SET IDENTITY_INSERT dbo.[${table}] ON;`);
      write(`GO`);
    }

    // Batch inserts (100 rows per batch to avoid large transaction issues)
    const BATCH_SIZE = 100;
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const batch = rows.slice(i, i + BATCH_SIZE);

      for (const row of batch) {
        const colList = columns.map(c => `[${c}]`).join(', ');
        const valList = columns.map(c => escapeSQL(row[c])).join(', ');
        write(`INSERT INTO dbo.[${table}] (${colList}) VALUES (${valList});`);
      }

      // Add GO between batches for large tables
      if (rows.length > BATCH_SIZE) {
        write(`GO`);
      }
    }

    if (hasIdentity) {
      // Reseed identity to max value
      write(`DECLARE @max_${table.replace(/[^a-zA-Z0-9]/g, '')} INT;`);
      write(`SELECT @max_${table.replace(/[^a-zA-Z0-9]/g, '')} = MAX([${identityCols[0]}]) FROM dbo.[${table}];`);
      write(`IF @max_${table.replace(/[^a-zA-Z0-9]/g, '')} IS NOT NULL`);
      write(`  DBCC CHECKIDENT('dbo.${table}', RESEED, @max_${table.replace(/[^a-zA-Z0-9]/g, '')});`);
      write(`SET IDENTITY_INSERT dbo.[${table}] OFF;`);
    }

    write(`GO`);
    write(`PRINT '  ${table}: ${rows.length} rows inserted';`);
    write(`GO`);
    write();

    totalRows += rows.length;
    console.log(`  ${table}: ${rows.length} rows`);
  }

  // ---- Footer ----
  write(`-- =====================================================`);
  write(`-- RESTORE COMPLETE`);
  write(`-- =====================================================`);
  write();
  write(`PRINT '';`);
  write(`PRINT '=====================================================';`);
  write(`PRINT 'FULL RESTORE COMPLETE';`);
  write(`PRINT '  ${totalRows} total rows inserted across ${TABLE_ORDER.length} tables';`);
  write(`PRINT '=====================================================';`);
  write(`GO`);

  // Write file
  const outDir = path.join(__dirname, '..', 'database');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `restore_${timestamp}.sql`);
  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');

  const fileSizeMB = (fs.statSync(outPath).size / (1024 * 1024)).toFixed(2);

  console.log(`\n========================================`);
  console.log(`SQL RESTORE FILE GENERATED`);
  console.log(`  File: ${outPath}`);
  console.log(`  Size: ${fileSizeMB} MB`);
  console.log(`  Tables: ${TABLE_ORDER.length}`);
  console.log(`  Total rows: ${totalRows}`);
  console.log(`========================================`);

  process.exit(0);
}

generate().catch(err => {
  console.error('GENERATION FAILED:', err);
  process.exit(1);
});
