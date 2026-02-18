/**
 * Seed 20 documents and 20 submittals with varied required dates, replanned dates,
 * transmittal dates, and customer response dates for testing the system.
 * Run from project root: node scripts/seed-submittals-documents.js
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../server/.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: path.join(__dirname, '../server/.env.azure') });
}

const { getPool, sql } = require('../server/db');

const PROJECT_ID = 1;

function addMonths(d, months) {
  const out = new Date(d);
  out.setMonth(out.getMonth() + months);
  return out;
}

function toSqlDate(d) {
  return d ? d.toISOString().slice(0, 10) : null;
}

function toSqlDateTime(d) {
  return d ? d.toISOString().slice(0, 19).replace('T', ' ') : null;
}

async function getStatusIds(pool) {
  const pending = (await pool.request().query("SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Pending'")).recordset[0]?.Id;
  const transmitted = (await pool.request().query("SELECT Id FROM dbo.SubmittalStatus WHERE StatusName = 'Transmitted'")).recordset[0]?.Id;
  const returnPending = (await pool.request()
    .input('ProjectId', sql.Int, PROJECT_ID)
    .query("SELECT Id FROM dbo.SubmittalReturnStatus WHERE StatusName = 'Pending' AND ProjectId = @ProjectId")).recordset[0]?.Id;
  const returnStatuses = (await pool.request()
    .input('ProjectId', sql.Int, PROJECT_ID)
    .query("SELECT Id, StatusName FROM dbo.SubmittalReturnStatus WHERE ProjectId = @ProjectId")).recordset;
  const approved = returnStatuses.find(r => /approved|accepted|released/i.test(r.StatusName))?.Id || returnStatuses[0]?.Id;
  const returnPendingId = returnPending || returnStatuses[0]?.Id;
  let docStatus = (await pool.request().query("SELECT Id FROM dbo.DocumentStatus WHERE StatusName = 'In Progress'")).recordset[0]?.Id;
  if (!docStatus) {
    const first = (await pool.request().query("SELECT TOP 1 Id FROM dbo.DocumentStatus ORDER BY Id")).recordset[0]?.Id;
    docStatus = first;
  }

  return { pending, transmitted, returnPending: returnPendingId, returnApproved: approved || returnPendingId, docStatus };
}

async function seedSubmittals(pool, ids) {
  const types = ['Shop Drawings', 'Product Data', 'Samples', 'Design Data', 'Record Documents'];
  const sections = ['Section 03', 'Section 05', 'Section 08', 'Section 15', 'Section 16'];
  const baseDate = new Date(new Date().getFullYear(), 0, 1); // Jan 1 this year

  const maxNum = (await pool.request()
    .input('ProjectId', sql.Int, PROJECT_ID)
    .query(`
      SELECT MAX(CAST(SUBSTRING(SubmittalNumber, 5, 10) AS INT)) AS MaxNum
      FROM dbo.SubmittalItems WHERE ProjectId = @ProjectId AND SubmittalNumber LIKE 'SUB-%'
    `)).recordset[0]?.MaxNum || 0;

  for (let i = 1; i <= 20; i++) {
    const num = maxNum + i;
    const submittalNumber = 'SUB-' + String(num).padStart(3, '0');
    const monthOffset = (i % 12) - 1;
    const baselineReq = addMonths(baseDate, monthOffset + 1);
    const actualReq = addMonths(baseDate, monthOffset + (i % 3 === 0 ? 2 : 0)); // some replanned
    const transmitted = i <= 14; // 14 transmitted, 6 still pending
    const transDate = transmitted ? addMonths(baselineReq, (i % 4) - 1) : null;
    const hasResponse = i <= 10 && transmitted; // 10 with customer response
    const responseDate = hasResponse && transDate ? addMonths(transDate, 1) : null;

    await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .input('SubmittalNumber', sql.NVarChar(50), submittalNumber)
      .input('SubmittalType', sql.NVarChar(200), types[i % types.length])
      .input('ItemNumber', sql.NVarChar(50), String(i))
      .input('SubmittalRevision', sql.Int, i % 3)
      .input('SubmittalStatusId', sql.Int, transmitted ? ids.transmitted : ids.pending)
      .input('Description', sql.NVarChar(500), `Seed submittal ${i} for testing`)
      .input('ContractSection', sql.NVarChar(250), sections[i % sections.length])
      .input('ParagraphName', sql.NVarChar(100), `Para ${i}`)
      .input('ParagraphDescription', sql.NVarChar(500), '')
      .input('Priority', sql.NVarChar(50), i % 4 === 0 ? 'High' : 'Normal')
      .input('BaselineRequiredDate', sql.Date, baselineReq)
      .input('ActualRequiredDate', sql.Date, actualReq)
      .input('SubmittedDate', sql.Date, toSqlDate(addMonths(baselineReq, -1)))
      .input('ReviewDueDate', sql.Date, transDate ? toSqlDate(addMonths(transDate, 2)) : null)
      .input('ReviewIntent', sql.NVarChar(100), 'For Information')
      .input('DateTransmitted', sql.DateTime, transDate)
      .input('TransmittedBy', sql.NVarChar(100), transmitted ? 'seed-script' : null)
      .input('ReturnStatusId', sql.Int, hasResponse ? ids.returnApproved : ids.returnPending)
      .input('ReturnStatusDate', sql.DateTime, responseDate)
      .input('ReturnStatusBy', sql.NVarChar(100), hasResponse ? 'customer' : null)
      .input('CreatedBy', sql.NVarChar(100), 'seed-script')
      .input('ModifiedBy', sql.NVarChar(100), 'seed-script')
      .input('IsActive', sql.Bit, 1)
      .query(`
        INSERT INTO dbo.SubmittalItems 
        (ProjectId, SubmittalNumber, SubmittalType, ItemNumber, SubmittalRevision, SubmittalStatusId,
         Description, ContractSection, ParagraphName, ParagraphDescription, Priority,
         BaselineRequiredDate, ActualRequiredDate, SubmittedDate, ReviewDueDate, ReviewIntent,
         DateTransmitted, TransmittedBy, ReturnStatusId, ReturnStatusDate, ReturnStatusBy,
         IsActive, CreatedBy, ModifiedBy)
        VALUES 
        (@ProjectId, @SubmittalNumber, @SubmittalType, @ItemNumber, @SubmittalRevision, @SubmittalStatusId,
         @Description, @ContractSection, @ParagraphName, @ParagraphDescription, @Priority,
         @BaselineRequiredDate, @ActualRequiredDate, @SubmittedDate, @ReviewDueDate, @ReviewIntent,
         @DateTransmitted, @TransmittedBy, @ReturnStatusId, @ReturnStatusDate, @ReturnStatusBy,
         @IsActive, @CreatedBy, @ModifiedBy)
      `);
  }
  console.log('Inserted 20 submittals');
}

async function seedDocuments(pool, docStatusId) {
  const types = ['DRW', 'SPE', 'REP', 'DRW', 'SPE'];
  const baseDate = new Date(new Date().getFullYear(), 0, 1);

  const maxDoc = (await pool.request()
    .input('ProjectId', sql.Int, PROJECT_ID)
    .query(`
      SELECT MAX(CAST(SUBSTRING(DocNumber, 5, 10) AS INT)) AS MaxNum
      FROM dbo.Documents WHERE ProjectId = @ProjectId AND DocNumber LIKE 'DOC-%'
    `)).recordset[0]?.MaxNum || 0;

  for (let i = 1; i <= 20; i++) {
    const num = (maxDoc || 0) + i;
    const docNumber = 'DOC-' + String(num).padStart(3, '0');
    const monthOffset = (i % 12);
    const baselineStart = addMonths(baseDate, monthOffset);
    const baselineFinish = addMonths(baselineStart, 2);
    const actualStart = addMonths(baselineStart, i % 2);
    const actualFinish = i <= 15 ? addMonths(baselineFinish, (i % 3) - 1) : null;

    await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .input('DocNumber', sql.NVarChar(100), docNumber)
      .input('DocTitle', sql.NVarChar(500), `Seed document ${i} for testing`)
      .input('RevInternal', sql.NVarChar(50), String.fromCharCode(65 + (i % 5)))
      .input('DocTypeId', sql.NVarChar(150), types[i % types.length])
      .input('DocumentStatusId', sql.Int, docStatusId)
      .input('PlannedHours', sql.Float, 8 + (i % 10))
      .input('BaselineStartDate', sql.Date, baselineStart)
      .input('BaselineFinishDate', sql.Date, baselineFinish)
      .input('ActualStartDate', sql.Date, actualStart)
      .input('ActualFinishDate', sql.Date, actualFinish)
      .input('CreatedBy', sql.NVarChar(100), 'seed-script')
      .input('ModifiedBy', sql.NVarChar(100), 'seed-script')
      .input('HoursOverridden', sql.Bit, 0)
      .query(`
        INSERT INTO dbo.Documents 
        (ProjectId, DocNumber, DocTitle, RevInternal, DocTypeId, DocumentStatusId,
         PlannedHours, BaselineStartDate, BaselineFinishDate, ActualStartDate, ActualFinishDate,
         HoursOverridden, CreatedBy, ModifiedBy)
        VALUES 
        (@ProjectId, @DocNumber, @DocTitle, @RevInternal, @DocTypeId, @DocumentStatusId,
         @PlannedHours, @BaselineStartDate, @BaselineFinishDate, @ActualStartDate, @ActualFinishDate,
         @HoursOverridden, @CreatedBy, @ModifiedBy)
      `);
  }
  console.log('Inserted 20 documents');
}

async function main() {
  console.log('Connecting to database...');
  const pool = await getPool();
  const ids = await getStatusIds(pool);
  if (!ids.pending || !ids.transmitted) {
    console.error('SubmittalStatus Pending/Transmitted not found. Ensure workflow statuses exist.');
    process.exit(1);
  }
  if (!ids.docStatus) {
    console.error('DocumentStatus "In Progress" not found.');
    process.exit(1);
  }
  await seedSubmittals(pool, ids);
  await seedDocuments(pool, ids.docStatus);
  console.log('Done. 20 submittals and 20 documents created for project', PROJECT_ID);
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
