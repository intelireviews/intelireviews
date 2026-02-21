/**
 * Add 2 revisions per document for Project 2 (10 families).
 * Follows app logic: previous rev set to Obsolete, new revision has OriginalDocumentId
 * and DocumentRevisionMetadata (required impact fields). Final state: Rev A Obsolete,
 * Rev B Obsolete, Rev C Released — 2 revisions per family.
 *
 * Run from server folder: node scripts/project2-add-2-revisions-per-doc.js
 * Prerequisite: Project 2 has exactly 10 documents, all Rev A, Released (e.g. after project2-reset-to-10-rev-a.js).
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.azure') });
}

const { getPool, sql } = require('../db');

const PROJECT_ID = 2;

async function getStatusId(pool, statusName) {
  const r = await pool.request()
    .input('StatusName', sql.NVarChar(150), statusName)
    .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
  return r.recordset.length > 0 ? r.recordset[0].Id : null;
}

async function main() {
  const pool = await getPool();

  try {
    const obsoleteId = await getStatusId(pool, 'Obsolete');
    const releasedId = await getStatusId(pool, 'Released');
    if (!obsoleteId || !releasedId) {
      console.error('DocumentStatus "Obsolete" and "Released" must exist.');
      process.exit(1);
    }

    // If any Rev B/C exist, remove them and set Rev A back to Released so we can re-run cleanly
    const revBC = await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .query(`SELECT Id FROM dbo.Documents WHERE ProjectId = @ProjectId AND UPPER(ISNULL(RevInternal,'')) IN ('B','C')`);
    if (revBC.recordset.length > 0) {
      const ids = revBC.recordset.map(r => r.Id);
      for (const id of ids) {
        await pool.request().input('DocumentId', sql.Int, id).query('DELETE FROM dbo.DocumentRevisionMetadata WHERE DocumentId = @DocumentId');
        await pool.request().input('DocumentId', sql.Int, id).query('DELETE FROM dbo.SubmittalDocuments WHERE DocumentId = @DocumentId');
      }
      const hasEcr = await pool.request().query(`SELECT COUNT(*) AS cnt FROM sys.tables WHERE name = 'ECRDocuments'`);
      if (hasEcr.recordset[0].cnt > 0) {
        for (const id of ids) {
          await pool.request().input('DocumentId', sql.Int, id).query('DELETE FROM dbo.ECRDocuments WHERE DocumentId = @DocumentId');
        }
      }
      await pool.request()
        .input('ProjectId', sql.Int, PROJECT_ID)
        .query(`DELETE FROM dbo.Documents WHERE ProjectId = @ProjectId AND UPPER(ISNULL(RevInternal,'')) IN ('B','C')`);
      await pool.request()
        .input('ProjectId', sql.Int, PROJECT_ID)
        .input('ReleasedId', sql.Int, releasedId)
        .query(`UPDATE dbo.Documents SET DocumentStatusId = @ReleasedId, DateRevised = NULL, RevisedBy = NULL, ModifiedBy = 'project2-add-revisions-script', ModifiedDate = GETDATE() WHERE ProjectId = @ProjectId AND UPPER(ISNULL(RevInternal,'')) = 'A'`);
      console.log('Removed existing Rev B/C and reset Rev A to Released.');
    }

    const docs = await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .query(`
        SELECT d.Id, d.ProjectId, d.DocNumber, d.DocTitle, d.DocTypeId, d.GroupId, d.TaskId,
               d.PlannedHours, d.HoursOverridden
        FROM dbo.Documents d
        WHERE d.ProjectId = @ProjectId AND UPPER(ISNULL(d.RevInternal,'')) = 'A'
        ORDER BY d.DocNumber
      `);

    if (docs.recordset.length === 0) {
      console.error('No Rev A documents found for Project', PROJECT_ID, '- run project2-reset-to-10-rev-a.js first.');
      process.exit(1);
    }

    const username = 'project2-add-revisions-script';
    const now = new Date();
    now.setHours(12, 0, 0, 0);
    const lastWeek = new Date(now);
    lastWeek.setDate(lastWeek.getDate() - 7);

    for (const a of docs.recordset) {
      const originalId = a.Id;

      // 1. Set Rev A to Obsolete (same as app: revise flow sets old doc to Obsolete)
      await pool.request()
        .input('id', sql.Int, a.Id)
        .input('ObsoleteStatusId', sql.Int, obsoleteId)
        .input('ModifiedBy', sql.NVarChar(100), username)
        .query(`
          UPDATE dbo.Documents
          SET DocumentStatusId = @ObsoleteStatusId, DateRevised = GETDATE(), RevisedBy = @ModifiedBy, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
          WHERE Id = @id
        `);

      // 2. Insert Rev B (will be superseded by C, so mark Obsolete; had been Released then revised)
      const insB = await pool.request()
        .input('ProjectId', sql.Int, a.ProjectId)
        .input('DocNumber', sql.NVarChar(100), a.DocNumber)
        .input('DocTitle', sql.NVarChar(500), (a.DocTitle || '').replace(/Rev A$/, 'Rev B'))
        .input('RevInternal', sql.NVarChar(50), 'B')
        .input('DocTypeId', sql.NVarChar(150), a.DocTypeId || 'DRW')
        .input('DocumentStatusId', sql.Int, obsoleteId)
        .input('OriginalDocumentId', sql.Int, originalId)
        .input('TaskId', sql.Int, a.TaskId || null)
        .input('GroupId', sql.Int, a.GroupId)
        .input('PlannedHours', sql.Float, a.PlannedHours ?? 0)
        .input('HoursOverridden', sql.Bit, a.HoursOverridden ?? 0)
        .input('DateReleased', sql.DateTime, lastWeek)
        .input('DateRevised', sql.DateTime, now)
        .input('ReleasedBy', sql.NVarChar(100), username)
        .input('RevisedBy', sql.NVarChar(100), username)
        .input('CreatedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.Documents (ProjectId, DocNumber, DocTitle, RevInternal, DocTypeId,
            DocumentStatusId, OriginalDocumentId, TaskId, GroupId, PlannedHours, HoursOverridden,
            DateReleased, DateRevised, ReleasedBy, RevisedBy, CreatedBy, ModifiedBy)
          OUTPUT INSERTED.Id
          VALUES (@ProjectId, @DocNumber, @DocTitle, @RevInternal, @DocTypeId,
            @DocumentStatusId, @OriginalDocumentId, @TaskId, @GroupId, @PlannedHours, @HoursOverridden,
            @DateReleased, @DateRevised, @ReleasedBy, @RevisedBy, @CreatedBy, @CreatedBy)
        `);
      const idB = insB.recordset[0].Id;

      await pool.request()
        .input('DocumentId', sql.Int, idB)
        .input('RevisionType', sql.NVarChar(50), 'drawingCorrection')
        .input('RevisionCause', sql.NVarChar(100), 'Internal')
        .input('ProjectPhase', sql.NVarChar(100), 'In Design')
        .input('ItemsUnderConstruction', sql.NVarChar(50), 'Modify')
        .input('ItemsManufactured', sql.NVarChar(50), 'Use As-Is')
        .input('ItemsDelivered', sql.NVarChar(50), 'Use As-Is')
        .input('RevisionDescription', sql.NVarChar(sql.MAX), 'Rev B – seed')
        .input('CreatedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.DocumentRevisionMetadata (DocumentId, RevisionType, RevisionCause, ProjectPhase,
            ItemsUnderConstruction, ItemsManufactured, ItemsDelivered, RevisionDescription, CreatedBy, ModifiedBy)
          VALUES (@DocumentId, @RevisionType, @RevisionCause, @ProjectPhase,
            @ItemsUnderConstruction, @ItemsManufactured, @ItemsDelivered, @RevisionDescription, @CreatedBy, @CreatedBy)
        `);

      // 3. Insert Rev C (current revision – Released)
      const insC = await pool.request()
        .input('ProjectId', sql.Int, a.ProjectId)
        .input('DocNumber', sql.NVarChar(100), a.DocNumber)
        .input('DocTitle', sql.NVarChar(500), (a.DocTitle || '').replace(/Rev A$/, 'Rev C'))
        .input('RevInternal', sql.NVarChar(50), 'C')
        .input('DocTypeId', sql.NVarChar(150), a.DocTypeId || 'DRW')
        .input('DocumentStatusId', sql.Int, releasedId)
        .input('OriginalDocumentId', sql.Int, originalId)
        .input('TaskId', sql.Int, a.TaskId || null)
        .input('GroupId', sql.Int, a.GroupId)
        .input('PlannedHours', sql.Float, a.PlannedHours ?? 0)
        .input('HoursOverridden', sql.Bit, a.HoursOverridden ?? 0)
        .input('DateReleased', sql.DateTime, now)
        .input('ReleasedBy', sql.NVarChar(100), username)
        .input('CreatedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.Documents (ProjectId, DocNumber, DocTitle, RevInternal, DocTypeId,
            DocumentStatusId, OriginalDocumentId, TaskId, GroupId, PlannedHours, HoursOverridden,
            DateReleased, DateRevised, ReleasedBy, RevisedBy, CreatedBy, ModifiedBy)
          OUTPUT INSERTED.Id
          VALUES (@ProjectId, @DocNumber, @DocTitle, @RevInternal, @DocTypeId,
            @DocumentStatusId, @OriginalDocumentId, @TaskId, @GroupId, @PlannedHours, @HoursOverridden,
            @DateReleased, NULL, @ReleasedBy, NULL, @CreatedBy, @CreatedBy)
        `);
      const idC = insC.recordset[0].Id;

      await pool.request()
        .input('DocumentId', sql.Int, idC)
        .input('RevisionType', sql.NVarChar(50), 'projectModification')
        .input('RevisionCause', sql.NVarChar(100), 'Customer')
        .input('ProjectPhase', sql.NVarChar(100), 'In Construction')
        .input('ItemsUnderConstruction', sql.NVarChar(50), 'Use As-Is')
        .input('ItemsManufactured', sql.NVarChar(50), 'Modify')
        .input('ItemsDelivered', sql.NVarChar(50), 'Modify')
        .input('RevisionDescription', sql.NVarChar(sql.MAX), 'Rev C – seed')
        .input('CreatedBy', sql.NVarChar(100), username)
        .query(`
          INSERT INTO dbo.DocumentRevisionMetadata (DocumentId, RevisionType, RevisionCause, ProjectPhase,
            ItemsUnderConstruction, ItemsManufactured, ItemsDelivered, RevisionDescription, CreatedBy, ModifiedBy)
          VALUES (@DocumentId, @RevisionType, @RevisionCause, @ProjectPhase,
            @ItemsUnderConstruction, @ItemsManufactured, @ItemsDelivered, @RevisionDescription, @CreatedBy, @CreatedBy)
        `);
    }

    console.log('Added 2 revisions (B and C) to', docs.recordset.length, 'documents. Each family: Rev A Obsolete, Rev B Obsolete, Rev C Released.');
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  } finally {
    await pool.close();
  }
}

main();
