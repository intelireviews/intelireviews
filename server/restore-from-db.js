/**
 * Restore from Database Backup Tables
 * Reads backup_* tables and restores data into the original tables.
 * 
 * Usage:
 *   node server/restore-from-db.js                     (lists available backups)
 *   node server/restore-from-db.js backup_20260216033612  (restores specific backup)
 *   node server/restore-from-db.js backup_20260216033612 --force  (deletes existing + restores)
 */
require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const { getPool, sql } = require('./db');

// FK-safe order: parents first for INSERT
const INSERT_ORDER = [
  'Statuses', 'Companies', 'ProjectTypes', 'Projects', 'Outages',
  'ProductTypes', 'Groups', 'TaskTypes', 'WBSItems',
  'DocumentTypes', 'ContractSections', 'DocumentStatus',
  'SubmittalStatus', 'SubmittalTypes', 'SubmittalReturnStatus',
  'RFIStatuses', 'Documents', 'SubmittalItems', 'SubmittalDocuments',
  'SubmittalAttachments', 'RFIs', 'RFIAttachments', 'RFICoReviewers',
  'RFIReferences', 'ProjectTasks', 'Users', 'UserProjects',
];
const DELETE_ORDER = [...INSERT_ORDER].reverse();

async function restore() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const prefix = args.find(a => !a.startsWith('--'));

  console.log('Connecting to database...');
  const pool = await getPool();
  console.log('Connected.\n');

  // List available backups if no prefix given
  if (!prefix) {
    console.log('Available backups:');
    const manifests = await pool.request().query(`
      SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES 
      WHERE TABLE_NAME LIKE 'backup_%__manifest' 
      ORDER BY TABLE_NAME DESC
    `);
    if (manifests.recordset.length === 0) {
      console.log('  (none found)');
    } else {
      for (const row of manifests.recordset) {
        const bp = row.TABLE_NAME.replace('__manifest', '');
        try {
          const info = await pool.request().query(`SELECT TOP 1 BackupTime, SUM([RowCount]) OVER() AS TotalRows FROM dbo.[${row.TABLE_NAME}]`);
          const time = info.recordset[0]?.BackupTime || '?';
          const total = info.recordset[0]?.TotalRows || '?';
          console.log(`  ${bp}  (${time}, ${total} rows)`);
        } catch (e) {
          console.log(`  ${bp}`);
        }
      }
    }
    console.log('\nUsage: node server/restore-from-db.js <prefix> [--force]');
    process.exit(0);
  }

  console.log(`Restoring from: ${prefix}`);
  console.log(`Force mode: ${force}\n`);

  // Verify manifest exists
  const manifestTable = `${prefix}__manifest`;
  try {
    await pool.request().query(`SELECT TOP 1 * FROM dbo.[${manifestTable}]`);
  } catch (err) {
    console.error(`Manifest table '${manifestTable}' not found. Run without arguments to list available backups.`);
    process.exit(1);
  }

  // If force, delete existing data in reverse FK order
  if (force) {
    console.log('=== Deleting existing data ===');
    for (const table of DELETE_ORDER) {
      try {
        const result = await pool.request().query(`DELETE FROM dbo.[${table}]`);
        if (result.rowsAffected[0] > 0) {
          console.log(`  Deleted ${result.rowsAffected[0]} rows from ${table}`);
        }
      } catch (err) { /* skip */ }
    }
    // Reset identity seeds
    for (const table of INSERT_ORDER) {
      try { await pool.request().query(`DBCC CHECKIDENT('dbo.[${table}]', RESEED, 0)`); } catch (e) { /* ignore */ }
    }
    console.log('');
  }

  // Restore each table
  let totalInserted = 0;
  for (const table of INSERT_ORDER) {
    const backupTable = `${prefix}_${table}`;
    
    // Check backup table exists and has data
    let backupCount;
    try {
      const r = await pool.request().query(`SELECT COUNT(*) as c FROM dbo.[${backupTable}]`);
      backupCount = r.recordset[0].c;
    } catch (err) {
      continue; // backup table doesn't exist
    }
    if (backupCount === 0) continue;

    // Check if target already has data
    try {
      const existing = await pool.request().query(`SELECT COUNT(*) as c FROM dbo.[${table}]`);
      if (existing.recordset[0].c > 0 && !force) {
        console.log(`  ${table}: SKIPPED (${existing.recordset[0].c} rows exist, use --force)`);
        continue;
      }
    } catch (err) {
      console.log(`  ${table}: SKIPPED (${err.message.substring(0, 50)})`);
      continue;
    }

    // Check for identity column
    const idCols = (await pool.request().query(`
      SELECT c.name FROM sys.columns c 
      WHERE c.object_id = OBJECT_ID('dbo.[${table}]') AND c.is_identity = 1
    `)).recordset;
    const hasIdentity = idCols.length > 0;

    // Get columns from both backup and target
    const targetCols = (await pool.request().query(`
      SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS 
      WHERE TABLE_NAME = '${table}' AND TABLE_SCHEMA = 'dbo'
    `)).recordset.map(r => r.COLUMN_NAME);

    const backupCols = (await pool.request().query(`
      SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS 
      WHERE TABLE_NAME = '${backupTable}' AND TABLE_SCHEMA = 'dbo'
    `)).recordset.map(r => r.COLUMN_NAME);

    // Only use columns present in both
    const cols = targetCols.filter(c => backupCols.includes(c));
    if (cols.length === 0) {
      console.log(`  ${table}: SKIPPED (no matching columns)`);
      continue;
    }

    const colList = cols.map(c => `[${c}]`).join(', ');
    try {
      if (hasIdentity) {
        await pool.request().query(`SET IDENTITY_INSERT dbo.[${table}] ON`);
      }

      const result = await pool.request().query(`
        INSERT INTO dbo.[${table}] (${colList})
        SELECT ${colList} FROM dbo.[${backupTable}]
      `);
      const inserted = result.rowsAffected[0];
      totalInserted += inserted;

      if (hasIdentity) {
        // Reseed identity to max
        await pool.request().query(`
          DECLARE @maxId INT;
          SELECT @maxId = MAX([${idCols[0].name}]) FROM dbo.[${table}];
          IF @maxId IS NOT NULL DBCC CHECKIDENT('dbo.[${table}]', RESEED, @maxId);
        `);
        await pool.request().query(`SET IDENTITY_INSERT dbo.[${table}] OFF`);
      }

      console.log(`  ${table}: ${inserted} rows restored`);
    } catch (err) {
      console.error(`  ${table}: ERROR - ${err.message.substring(0, 100)}`);
      try {
        if (hasIdentity) await pool.request().query(`SET IDENTITY_INSERT dbo.[${table}] OFF`);
      } catch (e) { /* ignore */ }
    }
  }

  console.log(`\n========================================`);
  console.log(`RESTORE COMPLETE: ${totalInserted} total rows`);
  console.log(`========================================`);

  process.exit(0);
}

restore().catch(err => {
  console.error('RESTORE FAILED:', err);
  process.exit(1);
});
