/**
 * Database-to-Database Backup
 * Creates backup_* tables inside the same Azure SQL database.
 * Each table is a SELECT INTO copy of the original.
 * 
 * Run:   node server/backup-to-db.js
 * Restore: node server/restore-from-db.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const { getPool } = require('./db');

const TABLES = [
  'Statuses', 'Companies', 'ProjectTypes', 'Projects', 'Outages',
  'ProductTypes', 'Groups', 'TaskTypes', 'WBSItems',
  'DocumentTypes', 'ContractSections', 'DocumentStatus',
  'SubmittalStatus', 'SubmittalTypes', 'SubmittalReturnStatus',
  'RFIStatuses', 'Documents', 'SubmittalItems', 'SubmittalDocuments',
  'SubmittalAttachments', 'RFIs', 'RFIAttachments', 'RFICoReviewers',
  'RFIReferences', 'ProjectTasks', 'Users', 'UserProjects',
];

async function backup() {
  console.log('Connecting to database...');
  const pool = await getPool();
  console.log('Connected.\n');

  const ts = new Date().toISOString().replace(/[-T:.Z]/g, '').slice(0, 14);
  const prefix = `backup_${ts}`;
  console.log(`Backup prefix: ${prefix}\n`);

  let total = 0;
  for (const table of TABLES) {
    const backupName = `${prefix}_${table}`;
    try {
      // Drop if backup table already exists
      await pool.request().query(`IF OBJECT_ID('dbo.[${backupName}]') IS NOT NULL DROP TABLE dbo.[${backupName}]`);
      // SELECT INTO creates the backup table with all data
      const result = await pool.request().query(`SELECT * INTO dbo.[${backupName}] FROM dbo.[${table}]`);
      const count = result.rowsAffected[0];
      total += count;
      console.log(`  ${table} -> ${backupName}: ${count} rows`);
    } catch (err) {
      console.log(`  ${table}: SKIPPED (${err.message.substring(0, 80)})`);
    }
  }

  // Store the backup manifest
  const manifestTable = `${prefix}__manifest`;
  try {
    await pool.request().query(`IF OBJECT_ID('dbo.[${manifestTable}]') IS NOT NULL DROP TABLE dbo.[${manifestTable}]`);
    await pool.request().query(`
      CREATE TABLE dbo.[${manifestTable}] (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        BackupPrefix NVARCHAR(100),
        OriginalTable NVARCHAR(100),
        BackupTable NVARCHAR(200),
        [RowCount] INT,
        BackupTime DATETIME DEFAULT GETDATE()
      )
    `);
    for (const table of TABLES) {
      const backupName = `${prefix}_${table}`;
      try {
        const cnt = (await pool.request().query(`SELECT COUNT(*) as c FROM dbo.[${backupName}]`)).recordset[0].c;
        await pool.request().query(`
          INSERT INTO dbo.[${manifestTable}] (BackupPrefix, OriginalTable, BackupTable, [RowCount])
          VALUES ('${prefix}', '${table}', '${backupName}', ${cnt})
        `);
      } catch (e) { /* skip */ }
    }
    console.log(`\n  Manifest: ${manifestTable}`);
  } catch (err) {
    console.log(`  Manifest creation failed: ${err.message}`);
  }

  console.log(`\n========================================`);
  console.log(`BACKUP COMPLETE: ${total} total rows`);
  console.log(`Prefix: ${prefix}`);
  console.log(`To restore: node server/restore-from-db.js ${prefix}`);
  console.log(`========================================`);

  process.exit(0);
}

backup().catch(err => {
  console.error('BACKUP FAILED:', err);
  process.exit(1);
});
