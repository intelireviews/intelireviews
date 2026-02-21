/**
 * Seed 2000 documents and revisions for ProjectId 2 with random data for KPI testing.
 * Run from server folder: node scripts/seed-project2-2000-documents.js
 *
 * Creates 400 document families × 5 revisions (A–E) = 2000 rows.
 * Random: DocumentStatus (mostly Released), ProjectPhase, RevisionCause, effect fields, DateReleased.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.azure') });
}

const { getPool, sql } = require('../db');

const PROJECT_ID = 2;
const NUM_FAMILIES = 400;
const REVS_PER_FAMILY = 5;
const TOTAL_DOCS = NUM_FAMILIES * REVS_PER_FAMILY;
const DOC_PREFIX = 'P2K-';
const DOC_TYPE_ID = 'DRW';

const PHASES = ['In Design', 'In Construction', 'In Installation', 'Installed'];
const CAUSES = ['Internal', 'Customer', 'Vendor'];
const EFFECTS = ['Modify', 'Use As-Is', 'Scrap and Replace'];

function pad(n, width = 4) {
  return String(n).padStart(width, '0');
}

function pick(arr, seed) {
  return arr[Math.abs(seed) % arr.length];
}

function randomDate(year, monthStart, monthEnd) {
  const m = monthStart + Math.floor(Math.random() * (monthEnd - monthStart + 1));
  const d = 1 + Math.floor(Math.random() * 25);
  const date = new Date(year, m, d);
  date.setHours(12, 0, 0, 0);
  return date;
}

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
    throw new Error(`Project ${projectId} does not exist. Create it first.`);
  }
}

async function getOrCreateGroupId(pool, projectId) {
  let r = await pool.request()
    .input('ProjectId', sql.Int, projectId)
    .query('SELECT TOP 1 Id FROM dbo.Groups WHERE ProjectId = @ProjectId');
  if (r.recordset.length > 0) return r.recordset[0].Id;
  const ins = await pool.request()
    .input('ProjectId', sql.Int, projectId)
    .input('GroupNumber', sql.NVarChar(50), '99998')
    .input('Description', sql.NVarChar(200), 'Seed group for 2000-doc KPI test (Project 2)')
    .input('CreatedBy', sql.NVarChar(100), 'seed-script')
    .query(`
      INSERT INTO dbo.Groups (ProjectId, GroupNumber, [Description], CreatedBy, ModifiedBy)
      OUTPUT INSERTED.Id
      VALUES (@ProjectId, @GroupNumber, @Description, @CreatedBy, @CreatedBy)
    `);
  return ins.recordset[0].Id;
}

async function main() {
  const pool = await getPool();
  await ensureProjectExists(pool, PROJECT_ID);
  const releasedId = await getStatusId(pool, 'Released');
  const inProgressId = await getStatusId(pool, 'In Progress');
  const inRevisionId = await getStatusId(pool, 'In Revision');
  if (!releasedId) {
    console.error('DocumentStatus "Released" must exist.');
    process.exit(1);
  }
  const statusIds = [releasedId, releasedId, releasedId, inProgressId || releasedId, inRevisionId || releasedId];

  const groupId = await getOrCreateGroupId(pool, PROJECT_ID);
  console.log('Project', PROJECT_ID, 'groupId', groupId);

  const revLetters = ['A', 'B', 'C', 'D', 'E'];
  const now = new Date();
  const year = now.getFullYear();

  let inserted = 0;
  let metaInserted = 0;

  for (let f = 1; f <= NUM_FAMILIES; f++) {
    const docNum = DOC_PREFIX + pad(f);
    const idA = (
      await pool.request()
        .input('ProjectId', sql.Int, PROJECT_ID)
        .input('DocNumber', sql.NVarChar(100), docNum)
        .input('DocTitle', sql.NVarChar(500), `Doc ${docNum} – Original`)
        .input('RevInternal', sql.NVarChar(50), 'A')
        .input('DocTypeId', sql.NVarChar(150), DOC_TYPE_ID)
        .input('DocumentStatusId', sql.Int, releasedId)
        .input('OriginalDocumentId', sql.Int, null)
        .input('GroupId', sql.Int, groupId)
        .input('PlannedHours', sql.Float, 5 + Math.random() * 15)
        .input('DateReleased', sql.DateTime, randomDate(year - 1, 0, 11))
        .input('ReleasedBy', sql.NVarChar(100), 'seed-2000')
        .input('CreatedBy', sql.NVarChar(100), 'seed-2000')
        .query(`
          INSERT INTO dbo.Documents (ProjectId, DocNumber, DocTitle, RevInternal, DocTypeId,
            DocumentStatusId, OriginalDocumentId, GroupId, PlannedHours, DateReleased, ReleasedBy, CreatedBy, ModifiedBy)
          OUTPUT INSERTED.Id
          VALUES (@ProjectId, @DocNumber, @DocTitle, @RevInternal, @DocTypeId,
            @DocumentStatusId, @OriginalDocumentId, @GroupId, @PlannedHours, @DateReleased, @ReleasedBy, @CreatedBy, @CreatedBy)
        `)
    ).recordset[0].Id;
    inserted++;

    for (let r = 1; r < REVS_PER_FAMILY; r++) {
      const revLetter = revLetters[r];
      const statusId = statusIds[r % statusIds.length];
      const phase = pick(PHASES, f + r * 7);
      const cause = pick(CAUSES, f + r * 11);
      const effect = pick(EFFECTS, f + r * 13);
      const dateRel = randomDate(year, 0, 11);

      const idRev = (
        await pool.request()
          .input('ProjectId', sql.Int, PROJECT_ID)
          .input('DocNumber', sql.NVarChar(100), docNum)
          .input('DocTitle', sql.NVarChar(500), `Doc ${docNum} – Rev ${revLetter}`)
          .input('RevInternal', sql.NVarChar(50), revLetter)
          .input('DocTypeId', sql.NVarChar(150), DOC_TYPE_ID)
          .input('DocumentStatusId', sql.Int, statusId)
          .input('OriginalDocumentId', sql.Int, idA)
          .input('GroupId', sql.Int, groupId)
          .input('PlannedHours', sql.Float, 5 + Math.random() * 15)
          .input('DateReleased', sql.DateTime, dateRel)
          .input('DateRevised', sql.DateTime, dateRel)
          .input('ReleasedBy', sql.NVarChar(100), 'seed-2000')
          .input('RevisedBy', sql.NVarChar(100), 'seed-2000')
          .input('CreatedBy', sql.NVarChar(100), 'seed-2000')
          .query(`
            INSERT INTO dbo.Documents (ProjectId, DocNumber, DocTitle, RevInternal, DocTypeId,
              DocumentStatusId, OriginalDocumentId, GroupId, PlannedHours,
              DateReleased, DateRevised, ReleasedBy, RevisedBy, CreatedBy, ModifiedBy)
            OUTPUT INSERTED.Id
            VALUES (@ProjectId, @DocNumber, @DocTitle, @RevInternal, @DocTypeId,
              @DocumentStatusId, @OriginalDocumentId, @GroupId, @PlannedHours,
              @DateReleased, @DateRevised, @ReleasedBy, @RevisedBy, @CreatedBy, @CreatedBy)
          `)
      ).recordset[0].Id;
      inserted++;

      await pool.request()
        .input('DocumentId', sql.Int, idRev)
        .input('RevisionType', sql.NVarChar(50), r === 1 ? 'drawingCorrection' : 'projectModification')
        .input('RevisionCause', sql.NVarChar(100), cause)
        .input('ProjectPhase', sql.NVarChar(100), phase)
        .input('ItemsUnderConstruction', sql.NVarChar(50), effect)
        .input('ItemsManufactured', sql.NVarChar(50), effect)
        .input('ItemsDelivered', sql.NVarChar(50), effect)
        .input('RevisionDescription', sql.NVarChar(sql.MAX), `Rev ${revLetter} – ${phase} – ${cause}`)
        .input('CreatedBy', sql.NVarChar(100), 'seed-2000')
        .query(`
          INSERT INTO dbo.DocumentRevisionMetadata (DocumentId, RevisionType, RevisionCause, ProjectPhase,
            ItemsUnderConstruction, ItemsManufactured, ItemsDelivered, RevisionDescription, CreatedBy, ModifiedBy)
          VALUES (@DocumentId, @RevisionType, @RevisionCause, @ProjectPhase,
            @ItemsUnderConstruction, @ItemsManufactured, @ItemsDelivered, @RevisionDescription, @CreatedBy, @CreatedBy)
        `);
      metaInserted++;
    }

    if (f % 50 === 0) console.log('Families', f, '...', inserted, 'documents');
  }

  console.log('Done. Inserted', inserted, 'documents and', metaInserted, 'revision metadata rows for ProjectId', PROJECT_ID);
  await pool.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
