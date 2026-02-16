/**
 * Database Backup Script
 * Dumps all table data from Azure SQL to a timestamped JSON file.
 * Run: node server/backup-db.js
 * Output: database/backups/backup_YYYY-MM-DD_HHmmss.json
 */
require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const fs = require('fs');
const path = require('path');
const { getPool } = require('./db');

const TABLES = [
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

async function backup() {
  console.log('Connecting to database...');
  const pool = await getPool();
  console.log('Connected. Starting backup...\n');

  const backup = {
    timestamp: new Date().toISOString(),
    tables: {},
  };

  let totalRows = 0;
  for (const table of TABLES) {
    try {
      const result = await pool.request().query(`SELECT * FROM dbo.[${table}]`);
      backup.tables[table] = result.recordset;
      const count = result.recordset.length;
      totalRows += count;
      console.log(`  ${table}: ${count} rows`);
    } catch (err) {
      console.log(`  ${table}: SKIPPED (${err.message})`);
      backup.tables[table] = [];
    }
  }

  // Write backup file
  const backupsDir = path.join(__dirname, '..', 'database', 'backups');
  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
  }
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filePath = path.join(backupsDir, `backup_${ts}.json`);
  fs.writeFileSync(filePath, JSON.stringify(backup, null, 2));

  console.log(`\n========================================`);
  console.log(`BACKUP COMPLETE: ${totalRows} total rows`);
  console.log(`File: ${filePath}`);
  console.log(`========================================`);

  process.exit(0);
}

backup().catch(err => {
  console.error('BACKUP FAILED:', err);
  process.exit(1);
});
