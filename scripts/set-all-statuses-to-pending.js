/**
 * Set all submittal status, return status, and document status to Pending.
 * Run from project root: node scripts/set-all-statuses-to-pending.js
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../server/.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: path.join(__dirname, '../server/.env.azure') });
}

const { getPool, sql } = require('../server/db');

async function main() {
  console.log('Connecting to database...');
  const pool = await getPool();

  // 1. Submittal status -> Pending (global SubmittalStatus table)
  const pendingSubmittal = (await pool.request()
    .query("SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Pending'")).recordset[0];
  if (!pendingSubmittal) {
    console.error('SubmittalStatus "Pending" not found.');
    process.exit(1);
  }
  const r1 = await pool.request()
    .input('PendingId', sql.Int, pendingSubmittal.Id)
    .query('UPDATE dbo.SubmittalItems SET SubmittalStatusId = @PendingId, DateTransmitted = NULL, TransmittedBy = NULL, ModifiedDate = GETDATE()');
  console.log('Submittal status: all SubmittalItems set to Pending (DateTransmitted cleared). Rows affected:', r1.rowsAffected[0]);

  // 2. Return status -> Pending (per-project SubmittalReturnStatus)
  const r2 = await pool.request().query(`
    UPDATE si
    SET si.ReturnStatusId = rs.Id, si.ReturnStatusDate = NULL, si.ReturnStatusBy = NULL, si.ModifiedDate = GETDATE()
    FROM dbo.SubmittalItems si
    INNER JOIN dbo.SubmittalReturnStatus rs ON rs.ProjectId = si.ProjectId AND rs.StatusName = 'Pending'
  `);
  console.log('Return status: all SubmittalItems set to Pending (ReturnStatusDate cleared). Rows affected:', r2.rowsAffected[0]);

  // 3. Document status -> Pending (DocumentStatus table; ensure Pending exists)
  let pendingDoc = (await pool.request()
    .input('StatusName', sql.NVarChar(150), 'Pending')
    .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName')).recordset[0];
  if (!pendingDoc) {
    const insert = await pool.request()
      .input('StatusName', sql.NVarChar(150), 'Pending')
      .input('Description', sql.NVarChar(500), 'Pending')
      .input('Color', sql.NVarChar(50), '#9e9e9e')
      .input('CreatedBy', sql.NVarChar(100), 'script')
      .query(`
        INSERT INTO dbo.DocumentStatus (StatusName, Description, Color, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.Id
        VALUES (@StatusName, @Description, @Color, @CreatedBy, @CreatedBy)
      `);
    pendingDoc = { Id: insert.recordset[0].Id };
    console.log('DocumentStatus "Pending" did not exist; created.');
  }
  const r3 = await pool.request()
    .input('PendingId', sql.Int, pendingDoc.Id)
    .query('UPDATE dbo.Documents SET DocumentStatusId = @PendingId, ModifiedDate = GETDATE()');
  console.log('Document status: all Documents set to Pending. Rows affected:', r3.rowsAffected[0]);

  console.log('Done.');
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
