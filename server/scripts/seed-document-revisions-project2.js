/**
 * Seed script: create 50 document families with 3 revisions each for ProjectId 2
 * for testing Document Revision KPIs (matrix, Pareto charts, counts, percentages).
 *
 * Run from server folder: node scripts/seed-document-revisions-project2.js
 *
 * Creates:
 * - 50 document families (KPI2-001 … KPI2-050), each with Rev A + B, C, D (3 revisions)
 * - 200 documents total, 150 DocumentRevisionMetadata rows (one per B/C/D)
 * - Varied ProjectPhase, RevisionCause, effect fields for Pareto; DateReleased spread across months
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.azure') });
}

const { getPool, sql } = require('../db');

const PROJECT_ID = 2;
const NUM_FAMILIES = 50;
const DOC_TYPE_ID = 'DRW';
const PHASES = ['In Design', 'In Construction', 'In Installation', 'Installed'];
const CAUSES = ['Internal', 'Customer', 'Vendor'];
const EFFECTS = ['Modify', 'Use As-Is', 'Scrap and Replace'];

async function getStatusId(pool, statusName) {
  const r = await pool.request()
    .input('StatusName', sql.NVarChar(150), statusName)
    .query('SELECT Id FROM dbo.DocumentStatus WHERE StatusName = @StatusName');
  return r.recordset.length > 0 ? r.recordset[0].Id : null;
}

async function ensureProjectExists(pool, projectId) {
  const r = await pool.request()
    .input('ProjectId', sql.Int, projectId)
    .query('SELECT Id FROM dbo.Projects WHERE Id = @ProjectId');
  if (r.recordset.length === 0) {
    throw new Error(`Project ${projectId} does not exist. Create it first (e.g. run server/restore-data.js).`);
  }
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

  await ensureProjectExists(pool, PROJECT_ID);
  console.log('Project', PROJECT_ID, 'exists.');

  const releasedId = await getStatusId(pool, 'Released');
  const obsoleteId = await getStatusId(pool, 'Obsolete');
  if (!releasedId || !obsoleteId) {
    console.error('DocumentStatus "Released" and "Obsolete" must exist. Run app once to ensure tables are migrated.');
    process.exit(1);
  }

  let groupId = await getGroupId(pool, PROJECT_ID);
  if (groupId == null) {
    const ins = await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .input('GroupNumber', sql.NVarChar(50), '99999')
      .input('Description', sql.NVarChar(200), 'Seed group for revision KPI test (Project 2)')
      .input('CreatedBy', sql.NVarChar(100), 'seed-script')
      .query(`
        INSERT INTO dbo.Groups (ProjectId, GroupNumber, [Description], CreatedBy, ModifiedBy)
        OUTPUT INSERTED.Id
        VALUES (@ProjectId, @GroupNumber, @Description, @CreatedBy, @CreatedBy)
      `);
    groupId = ins.recordset[0].Id;
    console.log('Created group 99999 for project', PROJECT_ID, ', Id =', groupId);
  } else {
    console.log('Using existing group Id =', groupId);
  }

  const created = { docs: [], meta: [] };

  async function insertDoc(record) {
    const r = await pool.request()
      .input('ProjectId', sql.Int, record.ProjectId)
      .input('DocNumber', sql.NVarChar(100), record.DocNumber)
      .input('DocTitle', sql.NVarChar(500), record.DocTitle)
      .input('RevInternal', sql.NVarChar(50), record.RevInternal)
      .input('DocTypeId', sql.NVarChar(150), record.DocTypeId)
      .input('DocumentStatusId', sql.Int, record.DocumentStatusId)
      .input('OriginalDocumentId', sql.Int, record.OriginalDocumentId || null)
      .input('GroupId', sql.Int, record.GroupId)
      .input('PlannedHours', sql.Float, record.PlannedHours ?? 0)
      .input('DateReleased', sql.DateTime, record.DateReleased || null)
      .input('DateRevised', sql.DateTime, record.DateRevised || null)
      .input('ReleasedBy', sql.NVarChar(100), record.ReleasedBy || null)
      .input('RevisedBy', sql.NVarChar(100), record.RevisedBy || null)
      .input('CreatedBy', sql.NVarChar(100), record.CreatedBy || 'seed-script')
      .query(`
        INSERT INTO dbo.Documents (ProjectId, DocNumber, DocTitle, RevInternal, DocTypeId,
          DocumentStatusId, OriginalDocumentId, GroupId, PlannedHours,
          DateReleased, DateRevised, ReleasedBy, RevisedBy, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.Id
        VALUES (@ProjectId, @DocNumber, @DocTitle, @RevInternal, @DocTypeId,
          @DocumentStatusId, @OriginalDocumentId, @GroupId, @PlannedHours,
          @DateReleased, @DateRevised, @ReleasedBy, @RevisedBy, @CreatedBy, @CreatedBy)
      `);
    return r.recordset[0].Id;
  }

  async function insertMeta(documentId, meta) {
    await pool.request()
      .input('DocumentId', sql.Int, documentId)
      .input('RevisionType', sql.NVarChar(50), meta.RevisionType || null)
      .input('RevisionCause', sql.NVarChar(100), meta.RevisionCause || null)
      .input('ProjectPhase', sql.NVarChar(100), meta.ProjectPhase || null)
      .input('ItemsUnderConstruction', sql.NVarChar(50), meta.ItemsUnderConstruction || null)
      .input('ItemsManufactured', sql.NVarChar(50), meta.ItemsManufactured || null)
      .input('ItemsDelivered', sql.NVarChar(50), meta.ItemsDelivered || null)
      .input('RevisionDescription', sql.NVarChar(sql.MAX), meta.RevisionDescription || null)
      .input('CreatedBy', sql.NVarChar(100), meta.CreatedBy || 'seed-script')
      .query(`
        INSERT INTO dbo.DocumentRevisionMetadata (DocumentId, RevisionType, RevisionCause, ProjectPhase,
          ItemsUnderConstruction, ItemsManufactured, ItemsDelivered, RevisionDescription, CreatedBy, ModifiedBy)
        VALUES (@DocumentId, @RevisionType, @RevisionCause, @ProjectPhase,
          @ItemsUnderConstruction, @ItemsManufactured, @ItemsDelivered, @RevisionDescription, @CreatedBy, @CreatedBy)
      `);
    created.meta.push(documentId);
  }

  const now = new Date();
  const year = now.getFullYear();
  const monthOffsets = [0, 1, 2];
  const releaseDates = monthOffsets.map(m => {
    const d = new Date(year, m, 15);
    d.setHours(12, 0, 0, 0);
    return d;
  });

  try {
    for (let f = 1; f <= NUM_FAMILIES; f++) {
      const docNum = `KPI2-${pad(f)}`;
      const revADate = releaseDates[f % releaseDates.length];
      const revBCDDate = releaseDates[(f + 1) % releaseDates.length];

      const idA = await insertDoc({
        ProjectId: PROJECT_ID,
        DocNumber: docNum,
        DocTitle: `KPI2 Test Family ${f} – Original`,
        RevInternal: 'A',
        DocTypeId: DOC_TYPE_ID,
        DocumentStatusId: releasedId,
        GroupId: groupId,
        DateReleased: revADate,
        ReleasedBy: 'seed-script',
        CreatedBy: 'seed-script'
      });
      created.docs.push(idA);

      for (let r = 0; r < 3; r++) {
        const revLetter = ['B', 'C', 'D'][r];
        const phase = PHASES[(f + r) % PHASES.length];
        const cause = CAUSES[(f + r) % CAUSES.length];
        const effect = EFFECTS[(f + r) % EFFECTS.length];

        const idRev = await insertDoc({
          ProjectId: PROJECT_ID,
          DocNumber: docNum,
          DocTitle: `KPI2 Test Family ${f} – Rev ${revLetter}`,
          RevInternal: revLetter,
          DocTypeId: DOC_TYPE_ID,
          DocumentStatusId: releasedId,
          OriginalDocumentId: idA,
          GroupId: groupId,
          DateReleased: revBCDDate,
          DateRevised: revBCDDate,
          ReleasedBy: 'seed-script',
          RevisedBy: 'seed-script',
          CreatedBy: 'seed-script'
        });
        created.docs.push(idRev);
        await insertMeta(idRev, {
          RevisionType: r === 0 ? 'drawingCorrection' : 'projectModification',
          RevisionCause: cause,
          ProjectPhase: phase,
          ItemsUnderConstruction: effect,
          ItemsManufactured: effect,
          ItemsDelivered: effect,
          RevisionDescription: `Revision ${revLetter} – ${phase} – ${cause}`,
          CreatedBy: 'seed-script'
        });
      }

      if (f % 10 === 0) console.log('Created families 1–' + f + '...');
    }

    console.log('Created', created.docs.length, 'documents and', created.meta.length, 'revision metadata rows for ProjectId', PROJECT_ID);
    console.log('Expected: 200 documents, 50 families, 150 metadata rows.');
  } catch (err) {
    console.error('Seed failed:', err.message);
    if (err.message && (err.message.includes('UNIQUE') || err.message.includes('duplicate') || err.message.includes('UQ_'))) {
      console.error('Some KPI2-* documents may already exist. Delete them first or use a different prefix.');
    }
    process.exit(1);
  } finally {
    await pool.close();
  }
}

main();
