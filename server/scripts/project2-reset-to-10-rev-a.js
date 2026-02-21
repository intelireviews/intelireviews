/**
 * Reset Project 2 to only 10 documents, all Revision A (no B/C/D).
 * Deletes all existing project 2 documents (and dependent rows), then inserts 10 Rev A docs.
 *
 * Run from server folder: node scripts/project2-reset-to-10-rev-a.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.azure') });
}

const { getPool, sql } = require('../db');

const PROJECT_ID = 2;
const NUM_DOCS = 10;
const DOC_TYPE_ID = 'DRW';

async function getStatusId(pool, statusName) {
  const r = await pool.request()
    .input('StatusName', sql.NVarChar(150), statusName)
    .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
  return r.recordset.length > 0 ? r.recordset[0].Id : null;
}

async function getGroupId(pool, projectId) {
  const r = await pool.request()
    .input('ProjectId', sql.Int, projectId)
    .query('SELECT TOP 1 Id FROM dbo.Groups WHERE ProjectId = @ProjectId');
  return r.recordset.length > 0 ? r.recordset[0].Id : null;
}

function pad(n, width = 3) {
  return String(n).padStart(width, '0');
}

async function main() {
  const pool = await getPool();

  try {
    const releasedId = await getStatusId(pool, 'Released');
    if (!releasedId) {
      console.error('DocumentStatus "Released" must exist.');
      process.exit(1);
    }

    let groupId = await getGroupId(pool, PROJECT_ID);
    if (groupId == null) {
      const ins = await pool.request()
        .input('ProjectId', sql.Int, PROJECT_ID)
        .input('GroupNumber', sql.NVarChar(50), '99999')
        .input('Description', sql.NVarChar(200), 'Seed group for Project 2')
        .input('CreatedBy', sql.NVarChar(100), 'reset-script')
        .query(`
          INSERT INTO dbo.Groups (ProjectId, GroupNumber, [Description], CreatedBy, ModifiedBy)
          OUTPUT INSERTED.Id
          VALUES (@ProjectId, @GroupNumber, @Description, @CreatedBy, @CreatedBy)
        `);
      groupId = ins.recordset[0].Id;
      console.log('Created group 99999 for project', PROJECT_ID);
    }

    const countResult = await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .query('SELECT COUNT(*) AS Cnt FROM dbo.Documents WHERE ProjectId = @ProjectId');
    const existingCount = countResult.recordset[0].Cnt;

    if (existingCount > 0) {
      await pool.request()
        .input('ProjectId', sql.Int, PROJECT_ID)
        .query(`DELETE FROM dbo.SubmittalDocuments WHERE DocumentId IN (SELECT Id FROM dbo.Documents WHERE ProjectId = @ProjectId)`);

      const hasEcr = await pool.request().query(`
        SELECT COUNT(*) AS cnt FROM sys.tables WHERE name = 'ECRDocuments'
      `);
      if (hasEcr.recordset[0].cnt > 0) {
        await pool.request()
          .input('ProjectId', sql.Int, PROJECT_ID)
          .query(`DELETE FROM dbo.ECRDocuments WHERE DocumentId IN (SELECT Id FROM dbo.Documents WHERE ProjectId = @ProjectId)`);
      }

      await pool.request()
        .input('ProjectId', sql.Int, PROJECT_ID)
        .query('DELETE FROM dbo.Documents WHERE ProjectId = @ProjectId');
      console.log('Deleted', existingCount, 'documents from Project', PROJECT_ID);
    } else {
      console.log('No existing documents for Project', PROJECT_ID);
    }

    const now = new Date();
    now.setHours(12, 0, 0, 0);

    for (let i = 1; i <= NUM_DOCS; i++) {
      const docNum = `KPI2-${pad(i)}`;
      await pool.request()
        .input('ProjectId', sql.Int, PROJECT_ID)
        .input('DocNumber', sql.NVarChar(100), docNum)
        .input('DocTitle', sql.NVarChar(500), `Project 2 Doc ${i} – Rev A`)
        .input('RevInternal', sql.NVarChar(50), 'A')
        .input('DocTypeId', sql.NVarChar(150), DOC_TYPE_ID)
        .input('DocumentStatusId', sql.Int, releasedId)
        .input('GroupId', sql.Int, groupId)
        .input('DateReleased', sql.DateTime, now)
        .input('ReleasedBy', sql.NVarChar(100), 'reset-script')
        .input('CreatedBy', sql.NVarChar(100), 'reset-script')
        .query(`
          INSERT INTO dbo.Documents (ProjectId, DocNumber, DocTitle, RevInternal, DocTypeId,
            DocumentStatusId, OriginalDocumentId, GroupId, PlannedHours,
            DateReleased, DateRevised, ReleasedBy, RevisedBy, CreatedBy, ModifiedBy)
          VALUES (@ProjectId, @DocNumber, @DocTitle, @RevInternal, @DocTypeId,
            @DocumentStatusId, NULL, @GroupId, 0,
            @DateReleased, NULL, @ReleasedBy, NULL, @CreatedBy, @CreatedBy)
        `);
    }
    console.log('Inserted', NUM_DOCS, 'documents (all Rev A) for Project', PROJECT_ID);
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  } finally {
    await pool.close();
  }
}

main();
