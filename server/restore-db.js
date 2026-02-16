/**
 * Database Restore Script
 * Restores data from a backup JSON file into the Azure SQL database.
 * 
 * Usage:
 *   node server/restore-db.js <backup-file>
 *   node server/restore-db.js database/backups/backup_2026-02-16_03-30-00.json
 * 
 * CAUTION: This will INSERT data. Tables with existing data are skipped.
 * To force overwrite, use --force flag (deletes existing data first).
 */
require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const fs = require('fs');
const path = require('path');
const { getPool, sql } = require('./db');

// Ordered for FK dependency (parents before children)
const INSERT_ORDER = [
  'Statuses',
  'Companies',
  'ProjectTypes',
  'Projects',
  'Outages',
  'ProductTypes',
  'Groups',
  'TaskTypes',
  'WBSItems',
  'DocumentTypes',
  'ContractSections',
  'DocumentStatus',
  'SubmittalStatus',
  'SubmittalTypes',
  'SubmittalReturnStatus',
  'RFIStatuses',
  'Documents',
  'SubmittalItems',
  'SubmittalDocuments',
  'SubmittalAttachments',
  'RFIs',
  'RFIAttachments',
  'RFICoReviewers',
  'RFIReferences',
  'ProjectTasks',
  'Users',
  'UserProjects',
];

// Reverse for DELETE (children before parents)
const DELETE_ORDER = [...INSERT_ORDER].reverse();

async function getIdentityColumns(pool, table) {
  const result = await pool.request()
    .input('table', sql.NVarChar, table)
    .query(`SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.' + @table) AND c.is_identity = 1`);
  return result.recordset.map(r => r.name);
}

async function getColumnInfo(pool, table) {
  const result = await pool.request()
    .input('table', sql.NVarChar, table)
    .query(`SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, IS_NULLABLE 
            FROM INFORMATION_SCHEMA.COLUMNS 
            WHERE TABLE_NAME = @table AND TABLE_SCHEMA = 'dbo'
            ORDER BY ORDINAL_POSITION`);
  return result.recordset;
}

function getSqlType(colInfo) {
  const dt = colInfo.DATA_TYPE.toLowerCase();
  switch (dt) {
    case 'int': return sql.Int;
    case 'bigint': return sql.BigInt;
    case 'bit': return sql.Bit;
    case 'float': return sql.Float;
    case 'decimal': case 'numeric': return sql.Decimal;
    case 'datetime': case 'datetime2': return sql.DateTime;
    case 'date': return sql.Date;
    case 'nvarchar': return sql.NVarChar(colInfo.CHARACTER_MAXIMUM_LENGTH === -1 ? sql.MAX : colInfo.CHARACTER_MAXIMUM_LENGTH || 255);
    case 'varchar': return sql.VarChar(colInfo.CHARACTER_MAXIMUM_LENGTH === -1 ? sql.MAX : colInfo.CHARACTER_MAXIMUM_LENGTH || 255);
    case 'ntext': case 'text': return sql.NVarChar(sql.MAX);
    default: return sql.NVarChar(255);
  }
}

async function restore() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const backupFile = args.find(a => !a.startsWith('--'));

  if (!backupFile) {
    // List available backups
    const backupsDir = path.join(__dirname, '..', 'database', 'backups');
    if (fs.existsSync(backupsDir)) {
      const files = fs.readdirSync(backupsDir).filter(f => f.endsWith('.json')).sort().reverse();
      if (files.length > 0) {
        console.log('Available backups:');
        files.forEach(f => console.log(`  node server/restore-db.js database/backups/${f}`));
      }
    }
    console.error('\nUsage: node server/restore-db.js <backup-file> [--force]');
    process.exit(1);
  }

  const fullPath = path.resolve(backupFile);
  if (!fs.existsSync(fullPath)) {
    console.error(`File not found: ${fullPath}`);
    process.exit(1);
  }

  console.log(`Reading backup: ${fullPath}`);
  const backup = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  console.log(`Backup timestamp: ${backup.timestamp}`);
  console.log(`Force mode: ${force}\n`);

  console.log('Connecting to database...');
  const pool = await getPool();
  console.log('Connected. Starting restore...\n');

  // If force, delete all data in reverse FK order
  if (force) {
    console.log('=== FORCE MODE: Deleting existing data ===');
    for (const table of DELETE_ORDER) {
      try {
        const result = await pool.request().query(`DELETE FROM dbo.[${table}]`);
        if (result.rowsAffected[0] > 0) {
          console.log(`  Deleted ${result.rowsAffected[0]} rows from ${table}`);
        }
      } catch (err) {
        console.log(`  ${table}: skip delete (${err.message.substring(0, 60)})`);
      }
    }
    // Reset identity seeds
    for (const table of INSERT_ORDER) {
      try {
        await pool.request().query(`DBCC CHECKIDENT('dbo.${table}', RESEED, 0)`);
      } catch (err) { /* ignore tables without identity */ }
    }
    console.log('');
  }

  let totalInserted = 0;
  for (const table of INSERT_ORDER) {
    const rows = backup.tables[table];
    if (!rows || rows.length === 0) {
      continue;
    }

    // Check if table already has data
    try {
      const existing = await pool.request().query(`SELECT COUNT(*) as cnt FROM dbo.[${table}]`);
      if (existing.recordset[0].cnt > 0 && !force) {
        console.log(`  ${table}: SKIPPED (${existing.recordset[0].cnt} rows exist, use --force to overwrite)`);
        continue;
      }
    } catch (err) {
      console.log(`  ${table}: SKIPPED (table error: ${err.message.substring(0, 50)})`);
      continue;
    }

    // Get column info and identity columns
    const identityCols = await getIdentityColumns(pool, table);
    const columnInfo = await getColumnInfo(pool, table);
    const hasIdentity = identityCols.length > 0;

    // Get columns that exist in both backup data and current schema
    const schemaColNames = columnInfo.map(c => c.COLUMN_NAME);
    const dataColNames = Object.keys(rows[0]);
    const columns = dataColNames.filter(c => schemaColNames.includes(c));

    if (columns.length === 0) {
      console.log(`  ${table}: SKIPPED (no matching columns)`);
      continue;
    }

    let inserted = 0;
    try {
      if (hasIdentity) {
        await pool.request().query(`SET IDENTITY_INSERT dbo.[${table}] ON`);
      }

      for (const row of rows) {
        const request = pool.request();
        const paramNames = [];

        for (const col of columns) {
          const colDef = columnInfo.find(c => c.COLUMN_NAME === col);
          const paramName = col.replace(/[^a-zA-Z0-9_]/g, '_');
          const sqlType = getSqlType(colDef);
          let value = row[col];

          // Handle null values
          if (value === null || value === undefined) {
            request.input(paramName, sqlType, null);
          } else {
            request.input(paramName, sqlType, value);
          }
          paramNames.push({ col, paramName });
        }

        const colList = paramNames.map(p => `[${p.col}]`).join(', ');
        const valList = paramNames.map(p => `@${p.paramName}`).join(', ');

        await request.query(`INSERT INTO dbo.[${table}] (${colList}) VALUES (${valList})`);
        inserted++;
      }

      if (hasIdentity) {
        // Reseed identity to max value
        await pool.request().query(`
          DECLARE @maxId INT;
          SELECT @maxId = MAX([${identityCols[0]}]) FROM dbo.[${table}];
          IF @maxId IS NOT NULL
            DBCC CHECKIDENT('dbo.${table}', RESEED, @maxId);
        `);
        await pool.request().query(`SET IDENTITY_INSERT dbo.[${table}] OFF`);
      }

      totalInserted += inserted;
      console.log(`  ${table}: ${inserted} rows restored`);
    } catch (err) {
      console.error(`  ${table}: ERROR after ${inserted} rows - ${err.message}`);
      try {
        if (hasIdentity) {
          await pool.request().query(`SET IDENTITY_INSERT dbo.[${table}] OFF`);
        }
      } catch (e) { /* ignore */ }
    }
  }

  console.log(`\n========================================`);
  console.log(`RESTORE COMPLETE: ${totalInserted} total rows inserted`);
  console.log(`========================================`);

  process.exit(0);
}

restore().catch(err => {
  console.error('RESTORE FAILED:', err);
  process.exit(1);
});
