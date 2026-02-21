/**
 * Validates Document Revision KPIs page numbers against the database.
 * Replicates the exact frontend logic (family key = ProjectId|DocNumber|DocTypeId|GroupId,
 * Total Documents = released families, Total Revision Count = released revision rows, etc.).
 *
 * Run from server folder:
 *   node scripts/validate-document-revision-kpis-frontend.js [projectId]     -- uses DB (needs .env)
 *   node scripts/validate-document-revision-kpis-frontend.js --api [projectId] -- uses API only (no DB)
 *
 * To confirm with DB using MCP, run the SQL queries from this script in your MSSQL MCP tool.
 * Default projectId = 1.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env.azure') });
}

const { getPool, sql } = require('../db');

const args = process.argv.slice(2);
const useApiOnly = args[0] === '--api';
const PROJECT_ID = parseInt(useApiOnly ? args[1] : args[0], 10) || 1;

async function runFromDb(pool) {
  console.log('--- Document Revision KPIs validation (frontend logic) ---');
    console.log('ProjectId:', PROJECT_ID);
    console.log('');

    // 1) Total Documents (released families): distinct families with at least one Released document
    const releasedFamilies = await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .query(`
        ;WITH DocWithStatus AS (
          SELECT d.ProjectId, d.DocNumber, d.DocTypeId, d.GroupId,
                 LOWER(ISNULL(ds.StatusName, '')) AS DocumentStatus
          FROM dbo.Documents d
          LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
          WHERE d.ProjectId = @ProjectId
        ),
        FamilyReleased AS (
          SELECT ProjectId, DocNumber, DocTypeId, GroupId,
                 MAX(CASE WHEN DocumentStatus = 'released' THEN 1 ELSE 0 END) AS HasReleased
          FROM DocWithStatus
          GROUP BY ProjectId, DocNumber, DocTypeId, GroupId
        )
        SELECT COUNT(*) AS TotalDocuments
        FROM FamilyReleased
        WHERE HasReleased = 1
      `);
    const totalDocumentsFromDb = releasedFamilies.recordset[0].TotalDocuments;

    // 2) Total Revision Count: released rows that are revisions (OriginalDocumentId IS NOT NULL OR RevInternal <> 'A')
    const totalRevisionCount = await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .query(`
        SELECT COUNT(*) AS TotalRevisionCount
        FROM dbo.Documents d
        LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
        WHERE d.ProjectId = @ProjectId
          AND LOWER(ISNULL(ds.StatusName, '')) = 'released'
          AND (d.OriginalDocumentId IS NOT NULL OR UPPER(ISNULL(d.RevInternal, '')) <> 'A')
      `);
    const totalRevisionCountFromDb = totalRevisionCount.recordset[0].TotalRevisionCount;

    // 3) Revision buckets: per family, revision count = (rows in family - 1); count families in each bucket
    const buckets = await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .query(`
        ;WITH FamilyRevs AS (
          SELECT ProjectId, DocNumber, DocTypeId, GroupId,
                 COUNT(*) AS DocCount,
                 COUNT(*) - 1 AS RevisionCount
          FROM dbo.Documents
          WHERE ProjectId = @ProjectId
          GROUP BY ProjectId, DocNumber, DocTypeId, GroupId
        )
        SELECT RevisionCount, COUNT(*) AS FamilyCount
        FROM FamilyRevs
        GROUP BY RevisionCount
        ORDER BY RevisionCount
      `);

    const rev1 = (buckets.recordset.find(r => r.RevisionCount === 1) || {}).FamilyCount || 0;
    const rev2 = (buckets.recordset.find(r => r.RevisionCount === 2) || {}).FamilyCount || 0;
    const rev3 = (buckets.recordset.find(r => r.RevisionCount === 3) || {}).FamilyCount || 0;
    const rev4 = (buckets.recordset.find(r => r.RevisionCount === 4) || {}).FamilyCount || 0;
    const rev4Plus = buckets.recordset
      .filter(r => r.RevisionCount > 4)
      .reduce((s, r) => s + (r.FamilyCount || 0), 0);

    // Sanity: total revision count should equal sum over families of (revision count) if all docs were released
    // (Frontend uses released revision rows for Total Revision Count but all families for buckets - so they can differ)
    const totalFamilies = await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .query(`
        SELECT COUNT(DISTINCT CONCAT(ProjectId, '|', DocNumber, '|', ISNULL(DocTypeId,''), '|', ISNULL(CAST(GroupId AS NVARCHAR(20)), ''))) AS FamilyCount
        FROM dbo.Documents WHERE ProjectId = @ProjectId
      `);
    const familyCountFromDb = totalFamilies.recordset[0].FamilyCount;

    const sumRevisionRowsFromBuckets = rev1 * 1 + rev2 * 2 + rev3 * 3 + rev4 * 4 +
      buckets.recordset.filter(r => r.RevisionCount > 4).reduce((s, r) => s + r.RevisionCount * (r.FamilyCount || 0), 0);

    console.log('--- Summary table (compare with frontend "Documents & Revisions Summary") ---');
    console.log('Category                 | DB value');
    console.log('------------------------|--------');
    console.log('Total Documents          |', totalDocumentsFromDb);
    console.log('Total Revision Count     |', totalRevisionCountFromDb);
    console.log('1 Revision              |', rev1);
    console.log('2 Revisions             |', rev2);
    console.log('3 Revisions             |', rev3);
    console.log('4 Revisions             |', rev4);
    console.log('> 4 Revisions           |', rev4Plus);
    console.log('');
    console.log('--- Consistency checks ---');
    console.log('Total families (any status):', familyCountFromDb);
    console.log('Released families (Total Documents):', totalDocumentsFromDb);
    console.log('Sum of bucket counts (1+2+3+4+>4):', rev1 + rev2 + rev3 + rev4 + rev4Plus);
    console.log('If all revision rows were released, total revision rows would be:', sumRevisionRowsFromBuckets);
    console.log('Actual released revision rows (Total Revision Count):', totalRevisionCountFromDb);
    if (sumRevisionRowsFromBuckets !== totalRevisionCountFromDb) {
      console.log('');
      console.log('>>> NOTE: Total Revision Count on the frontend counts only RELEASED revision rows.');
      console.log('    The buckets (1 Revision, 2 Revisions, ...) count ALL families by revision count.');
      console.log('    So Total Revision Count can be less than (sum of bucket * revisions) if some revision rows are not Released.');
    }
  console.log('');
  console.log('Copy the DB values above and compare with the numbers on the Document Revision KPIs page.');
}

async function runFromApi() {
  const baseUrl = process.env.API_BASE_URL || 'http://localhost:5000';
  const url = `${baseUrl}/api/documents${PROJECT_ID ? `?projectId=${PROJECT_ID}` : ''}`;
  console.log('--- Document Revision KPIs validation (from API) ---');
  console.log('ProjectId:', PROJECT_ID);
  console.log('Fetching:', url);
  const res = await fetch(url);
  if (!res.ok) {
    console.error('API request failed:', res.status, res.statusText);
    process.exit(1);
  }
  const documents = await res.json();
  if (!Array.isArray(documents)) {
    console.error('API did not return an array');
    process.exit(1);
  }
  const filteredDocs = documents.filter(d => d.ProjectId == null || d.ProjectId === PROJECT_ID);
  const familyKey = (d) => `${d.ProjectId}|${d.DocNumber}|${d.DocTypeId || ''}|${d.GroupId ?? ''}`;
  const familiesMap = new Map();
  filteredDocs.forEach(d => {
    const key = familyKey(d);
    if (!familiesMap.has(key)) familiesMap.set(key, []);
    familiesMap.get(key).push(d);
  });
  familiesMap.forEach(list => {
    list.sort((a, b) => (a.RevInternal || '').localeCompare(b.RevInternal || '', undefined, { numeric: true }));
  });
  let releasedFamiliesCount = 0;
  familiesMap.forEach((list) => {
    if (list.some(d => (d.DocumentStatus || '').toLowerCase() === 'released')) releasedFamiliesCount++;
  });
  const releasedDocs = filteredDocs.filter(d => (d.DocumentStatus || '').toLowerCase() === 'released');
  const revisionDocs = releasedDocs.filter(d => d.OriginalDocumentId != null || (d.RevInternal || '').toUpperCase() !== 'A');
  const revisionCountByFamily = new Map();
  familiesMap.forEach((list, key) => {
    revisionCountByFamily.set(key, Math.max(0, list.length - 1));
  });
  const rev1 = [...revisionCountByFamily.values()].filter(c => c === 1).length;
  const rev2 = [...revisionCountByFamily.values()].filter(c => c === 2).length;
  const rev3 = [...revisionCountByFamily.values()].filter(c => c === 3).length;
  const rev4 = [...revisionCountByFamily.values()].filter(c => c === 4).length;
  const rev4Plus = [...revisionCountByFamily.values()].filter(c => c > 4).length;
  console.log('');
  console.log('--- Summary (from API – compare with frontend) ---');
  console.log('Category                 | Value');
  console.log('------------------------|--------');
  console.log('Total Documents          |', releasedFamiliesCount);
  console.log('Total Revision Count     |', revisionDocs.length);
  console.log('1 Revision               |', rev1);
  console.log('2 Revisions              |', rev2);
  console.log('3 Revisions              |', rev3);
  console.log('4 Revisions              |', rev4);
  console.log('> 4 Revisions             |', rev4Plus);
}

async function main() {
  if (useApiOnly) {
    await runFromApi();
    return;
  }
  let pool;
  try {
    pool = await getPool();
    await runFromDb(pool);
  } catch (err) {
    console.error('Validation failed:', err.message);
    process.exit(1);
  } finally {
    if (pool) await pool.close();
  }
}

main();
