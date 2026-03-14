/**
 * Fix RFI statuses to match hardcoded logic (Draft, Under Review, Closed).
 * Run: node server/scripts/fix-rfi-statuses.js
 * Requires: DB connection via server/.env and .env.azure
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env.azure') });
}
const { getPool } = require('../db');

async function run() {
  const pool = await getPool();

  // Show current status distribution before fix
  const before = await pool.request().query(`
    SELECT Status, COUNT(*) as cnt FROM dbo.RFIs GROUP BY Status ORDER BY cnt DESC
  `);
  console.log('Before fix:');
  console.table(before.recordset);

  // Migrate legacy/invalid statuses to hardcoded values
  await pool.request().query(`
    UPDATE dbo.RFIs SET Status = 'Draft' WHERE Status IN ('Waiting for Submission', 'Rejected');
  `);
  await pool.request().query(`
    UPDATE dbo.RFIs SET Status = 'Under Review' WHERE Status = 'Pending Response';
  `);
  await pool.request().query(`
    UPDATE dbo.RFIs SET Status = 'Closed' WHERE Status = 'Approved';
  `);
  const catchAll = await pool.request().query(`
    UPDATE dbo.RFIs SET Status = 'Draft' 
    OUTPUT INSERTED.Id, INSERTED.RFINumber, INSERTED.Status
    WHERE Status NOT IN ('Draft', 'Under Review', 'Closed')
  `);
  if (catchAll.recordset?.length > 0) {
    console.log('\nFixed RFIs with invalid status (now Draft):');
    console.table(catchAll.recordset);
  }

  // Show status distribution after fix
  const after = await pool.request().query(`
    SELECT Status, COUNT(*) as cnt FROM dbo.RFIs GROUP BY Status ORDER BY cnt DESC
  `);
  console.log('\nAfter fix:');
  console.table(after.recordset);

  console.log('Done.');
  process.exit(0);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
