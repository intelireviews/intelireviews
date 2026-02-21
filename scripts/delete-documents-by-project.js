/**
 * Delete all documents for a given project from the database.
 * Uses the same DB connection as the app (server/db).
 *
 * Usage: node scripts/delete-documents-by-project.js <projectId>
 * Example: node scripts/delete-documents-by-project.js 2
 *
 * Order: SubmittalDocuments, ECRDocuments, then Documents.
 * DocumentRevisionMetadata is CASCADE so it is removed automatically.
 */

const path = require('path');
const root = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env') });
require('dotenv').config({ path: path.join(root, '.env.development') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: path.join(__dirname, '..', 'server', '.env.azure') });
}
if (!process.env.DB_SERVER && !process.env.DB_AZURE_SERVER) {
  console.error('DB connection not configured. Set DB_SERVER (and DB_USER, DB_PASSWORD, DB_NAME) in .env or .env.development, or use DB_TARGET=azure and server/.env.azure.');
  process.exit(1);
}

const { getPool, sql } = require('../server/db');

const projectId = parseInt(process.argv[2], 10);
if (!projectId || Number.isNaN(projectId)) {
  console.error('Usage: node scripts/delete-documents-by-project.js <projectId>');
  process.exit(1);
}

async function main() {
  const pool = await getPool();

  const countResult = await pool.request()
    .input('ProjectId', sql.Int, projectId)
    .query('SELECT COUNT(*) AS cnt FROM dbo.Documents WHERE ProjectId = @ProjectId');
  const count = countResult.recordset[0].cnt;
  if (count === 0) {
    console.log(`No documents found for project ${projectId}. Nothing to delete.`);
    process.exit(0);
  }

  console.log(`Deleting all documents for project ${projectId} (${count} documents)...`);

  await pool.request()
    .input('ProjectId', sql.Int, projectId)
    .query(`
      DELETE FROM dbo.SubmittalDocuments
      WHERE DocumentId IN (SELECT Id FROM dbo.Documents WHERE ProjectId = @ProjectId)
    `);
  console.log('  - SubmittalDocuments: done');

  const hasEcr = await pool.request().query("SELECT OBJECT_ID('dbo.ECRDocuments') AS tid");
  if (hasEcr.recordset[0].tid) {
    await pool.request()
      .input('ProjectId', sql.Int, projectId)
      .query(`
        DELETE FROM dbo.ECRDocuments
        WHERE DocumentId IN (SELECT Id FROM dbo.Documents WHERE ProjectId = @ProjectId)
      `);
    console.log('  - ECRDocuments: done');
  }

  const result = await pool.request()
    .input('ProjectId', sql.Int, projectId)
    .query('DELETE FROM dbo.Documents WHERE ProjectId = @ProjectId');
  const deleted = result.rowsAffected[0];
  console.log(`  - Documents: deleted ${deleted} row(s).`);
  console.log(`Done. All documents for project ${projectId} have been removed.`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
