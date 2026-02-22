/**
 * Delete all documents for project IDs 1 and 2 (and dependent rows).
 * Order: SubmittalDocuments, ECRDocuments (if exists), then Documents.
 *
 * Run from repo root: node server/scripts/delete-documents-by-project.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.azure') });
}

const { getPool, sql } = require('../db');

const PROJECT_IDS = [1, 2];

async function main() {
  const pool = await getPool();
  try {
    for (const projectId of PROJECT_IDS) {
      const countResult = await pool.request()
        .input('ProjectId', sql.Int, projectId)
        .query('SELECT COUNT(*) AS Cnt FROM dbo.Documents WHERE ProjectId = @ProjectId');
      const existingCount = countResult.recordset[0].Cnt;

      if (existingCount === 0) {
        console.log('No documents for Project', projectId);
        continue;
      }

      const subDel = await pool.request()
        .input('ProjectId', sql.Int, projectId)
        .query(`DELETE FROM dbo.SubmittalDocuments WHERE DocumentId IN (SELECT Id FROM dbo.Documents WHERE ProjectId = @ProjectId)`);
      console.log('Deleted SubmittalDocuments links for Project', projectId);

      const hasEcr = await pool.request().query(`
        SELECT COUNT(*) AS cnt FROM sys.tables WHERE name = 'ECRDocuments'
      `);
      if (hasEcr.recordset[0].cnt > 0) {
        await pool.request()
          .input('ProjectId', sql.Int, projectId)
          .query(`DELETE FROM dbo.ECRDocuments WHERE DocumentId IN (SELECT Id FROM dbo.Documents WHERE ProjectId = @ProjectId)`);
        console.log('Deleted ECRDocuments links for Project', projectId);
      }

      await pool.request()
        .input('ProjectId', sql.Int, projectId)
        .query('DELETE FROM dbo.Documents WHERE ProjectId = @ProjectId');
      console.log('Deleted', existingCount, 'documents from Project', projectId);
    }
    console.log('Done.');
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  } finally {
    if (pool) await pool.close();
  }
}

main();
