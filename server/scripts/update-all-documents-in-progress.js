/**
 * Set all documents' status to "In Progress" using the correct DocumentStatus Id.
 * Run from server folder: node scripts/update-all-documents-in-progress.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.azure') });
}

const { getPool, sql } = require('../db');

async function main() {
  const pool = await getPool();

  const statusResult = await pool.request()
    .input('StatusName', sql.NVarChar(150), 'In Progress')
    .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName');

  const inProgressId = statusResult.recordset.length > 0 ? statusResult.recordset[0].Id : null;
  if (inProgressId == null) {
    console.error('DocumentStatus "In Progress" not found.');
    process.exit(1);
  }

  const updateResult = await pool.request()
    .input('DocumentStatusId', sql.Int, inProgressId)
    .query('UPDATE dbo.Documents SET DocumentStatusId = @DocumentStatusId');

  const affected = updateResult.rowsAffected[0] ?? 0;
  console.log(`Updated ${affected} document(s) to DocumentStatusId = ${inProgressId} (In Progress).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
