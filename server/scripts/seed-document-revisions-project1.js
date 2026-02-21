/**
 * Seed script: create documents and revisions with full metadata for ProjectId 1
 * for testing Document Revision KPIs (matrix, Pareto charts).
 *
 * Run from server folder: node scripts/seed-document-revisions-project1.js
 *
 * Creates:
 * - 4 document families (same DocNumber + DocTypeId + GroupId, different RevInternal)
 * - Released originals (Rev A) and released revisions (Rev B, C, ...) with DateReleased, RevisedBy
 * - DocumentRevisionMetadata for each revision: RevisionType, RevisionCause, ProjectPhase,
 *   ItemsUnderConstruction, ItemsManufactured, ItemsDelivered (effect analysis)
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.azure') });
}

const { getPool, sql } = require('../db');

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

async function main() {
  const pool = await getPool();
  const projectId = 1;
  const docTypeId = 'DRW';

  const releasedId = await getStatusId(pool, 'Released');
  const obsoleteId = await getStatusId(pool, 'Obsolete');
  const inRevisionId = await getStatusId(pool, 'In Revision');
  if (!releasedId || !obsoleteId) {
    console.error('DocumentStatus "Released" and "Obsolete" must exist. Run app once to ensure tables are migrated.');
    process.exit(1);
  }

  let groupId = await getGroupId(pool, projectId);
  if (groupId == null) {
    const ins = await pool.request()
      .input('ProjectId', sql.Int, projectId)
      .input('GroupNumber', sql.NVarChar(50), '99999')
      .input('Description', sql.NVarChar(200), 'Seed group for revision test')
      .input('CreatedBy', sql.NVarChar(100), 'seed-script')
      .query(`
        INSERT INTO dbo.Groups (ProjectId, GroupNumber, [Description], CreatedBy, ModifiedBy)
        OUTPUT INSERTED.Id
        VALUES (@ProjectId, @GroupNumber, @Description, @CreatedBy, @CreatedBy)
      `);
    groupId = ins.recordset[0].Id;
    console.log('Created group 99999 for project 1, Id =', groupId);
  } else {
    console.log('Using existing group Id =', groupId);
  }

  const created = { docs: [], meta: [] };

  // Helper: insert document and return Id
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

  // Helper: insert revision metadata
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
  const lastWeek = new Date(now);
  lastWeek.setDate(lastWeek.getDate() - 7);

  try {
    // ---- Family 1: REV-TEST-001 — Rev A (released), B (released), C (released) — 2 revisions ----
    const id1A = await insertDoc({
      ProjectId: projectId,
      DocNumber: 'REV-TEST-001',
      DocTitle: 'Test Drawing Family 1 – Original',
      RevInternal: 'A',
      DocTypeId: docTypeId,
      DocumentStatusId: releasedId,
      GroupId: groupId,
      DateReleased: lastWeek,
      ReleasedBy: 'Engineer One',
      CreatedBy: 'seed-script'
    });
    created.docs.push(id1A);

    const id1B = await insertDoc({
      ProjectId: projectId,
      DocNumber: 'REV-TEST-001',
      DocTitle: 'Test Drawing Family 1 – Rev B',
      RevInternal: 'B',
      DocTypeId: docTypeId,
      DocumentStatusId: releasedId,
      OriginalDocumentId: id1A,
      GroupId: groupId,
      DateReleased: now,
      DateRevised: now,
      ReleasedBy: 'Engineer Two',
      RevisedBy: 'Engineer Two',
      CreatedBy: 'seed-script'
    });
    created.docs.push(id1B);
    await insertMeta(id1B, {
      RevisionType: 'drawingCorrection',
      RevisionCause: 'Internal',
      ProjectPhase: 'In Design',
      ItemsUnderConstruction: 'Modify',
      ItemsManufactured: 'Use As-Is',
      ItemsDelivered: 'Use As-Is',
      RevisionDescription: 'Clarified dimensions per RFI'
    });

    const id1C = await insertDoc({
      ProjectId: projectId,
      DocNumber: 'REV-TEST-001',
      DocTitle: 'Test Drawing Family 1 – Rev C',
      RevInternal: 'C',
      DocTypeId: docTypeId,
      DocumentStatusId: releasedId,
      OriginalDocumentId: id1A,
      GroupId: groupId,
      DateReleased: now,
      DateRevised: now,
      ReleasedBy: 'Engineer One',
      RevisedBy: 'Engineer One',
      CreatedBy: 'seed-script'
    });
    created.docs.push(id1C);
    await insertMeta(id1C, {
      RevisionType: 'projectModification',
      RevisionCause: 'Customer',
      ProjectPhase: 'In Construction',
      ItemsUnderConstruction: 'Scrap and Replace',
      ItemsManufactured: 'Modify',
      ItemsDelivered: 'Use As-Is',
      RevisionDescription: 'Scope change from client'
    });

    // ---- Family 2: REV-TEST-002 — Rev A (released), B (released) — 1 revision ----
    const id2A = await insertDoc({
      ProjectId: projectId,
      DocNumber: 'REV-TEST-002',
      DocTitle: 'Test Drawing Family 2 – Original',
      RevInternal: 'A',
      DocTypeId: docTypeId,
      DocumentStatusId: releasedId,
      GroupId: groupId,
      DateReleased: lastWeek,
      ReleasedBy: 'Engineer Two',
      CreatedBy: 'seed-script'
    });
    created.docs.push(id2A);

    const id2B = await insertDoc({
      ProjectId: projectId,
      DocNumber: 'REV-TEST-002',
      DocTitle: 'Test Drawing Family 2 – Rev B',
      RevInternal: 'B',
      DocTypeId: docTypeId,
      DocumentStatusId: releasedId,
      OriginalDocumentId: id2A,
      GroupId: groupId,
      DateReleased: now,
      DateRevised: now,
      ReleasedBy: 'Engineer Three',
      RevisedBy: 'Engineer Three',
      CreatedBy: 'seed-script'
    });
    created.docs.push(id2B);
    await insertMeta(id2B, {
      RevisionType: 'drawingCorrection',
      RevisionCause: 'Vendor',
      ProjectPhase: 'In Installation',
      ItemsUnderConstruction: 'Use As-Is',
      ItemsManufactured: 'Modify',
      ItemsDelivered: 'Modify',
      RevisionDescription: 'Vendor feedback on tolerances'
    });

    // ---- Family 3: REV-TEST-003 — Rev A (released) only — 0 revisions ----
    const id3A = await insertDoc({
      ProjectId: projectId,
      DocNumber: 'REV-TEST-003',
      DocTitle: 'Test Drawing Family 3 – Original Only',
      RevInternal: 'A',
      DocTypeId: docTypeId,
      DocumentStatusId: releasedId,
      GroupId: groupId,
      DateReleased: lastWeek,
      ReleasedBy: 'Engineer One',
      CreatedBy: 'seed-script'
    });
    created.docs.push(id3A);

    // ---- Family 4: REV-TEST-004 — Rev A, B, C, D, E — 4 revisions (>4 bucket) ----
    const id4A = await insertDoc({
      ProjectId: projectId,
      DocNumber: 'REV-TEST-004',
      DocTitle: 'Test Drawing Family 4 – Original',
      RevInternal: 'A',
      DocTypeId: docTypeId,
      DocumentStatusId: releasedId,
      GroupId: groupId,
      DateReleased: lastWeek,
      ReleasedBy: 'Engineer Three',
      CreatedBy: 'seed-script'
    });
    created.docs.push(id4A);

    const revs = [
      { rev: 'B', phase: 'In Design', cause: 'Internal', effect: 'Modify', by: 'Engineer One' },
      { rev: 'C', phase: 'In Construction', cause: 'Customer', effect: 'Scrap and Replace', by: 'Engineer Two' },
      { rev: 'D', phase: 'In Installation', cause: 'Vendor', effect: 'Use As-Is', by: 'Engineer Three' },
      { rev: 'E', phase: 'Installed', cause: 'Internal', effect: 'Modify', by: 'Engineer One' }
    ];
    for (const r of revs) {
      const id = await insertDoc({
        ProjectId: projectId,
        DocNumber: 'REV-TEST-004',
        DocTitle: `Test Drawing Family 4 – Rev ${r.rev}`,
        RevInternal: r.rev,
        DocTypeId: docTypeId,
        DocumentStatusId: releasedId,
        OriginalDocumentId: id4A,
        GroupId: groupId,
        DateReleased: now,
        DateRevised: now,
        ReleasedBy: r.by,
        RevisedBy: r.by,
        CreatedBy: 'seed-script'
      });
      created.docs.push(id);
      await insertMeta(id, {
        RevisionType: r.rev === 'B' ? 'drawingCorrection' : 'projectModification',
        RevisionCause: r.cause,
        ProjectPhase: r.phase,
        ItemsUnderConstruction: r.effect,
        ItemsManufactured: r.effect,
        ItemsDelivered: r.effect,
        RevisionDescription: `Revision ${r.rev} – ${r.phase}`
      });
    }

    console.log('Created', created.docs.length, 'documents and', created.meta.length, 'revision metadata rows for ProjectId', projectId);
    console.log('Document IDs:', created.docs.join(', '));
    console.log('Metadata for revision document IDs:', created.meta.join(', '));
  } catch (err) {
    console.error('Seed failed:', err.message);
    if (err.message && (err.message.includes('UNIQUE') || err.message.includes('duplicate') || err.message.includes('UQ_'))) {
      console.error('Some REV-TEST-* documents may already exist. Delete them first or use different DocNumbers.');
    }
    process.exit(1);
  } finally {
    await pool.close();
  }
}

main();
