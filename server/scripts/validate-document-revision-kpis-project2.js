/**
 * Validation script: run MCP/plan validation queries (3.1–3.5) for Project 2
 * document revision KPIs. Prints counts for quick regression.
 *
 * Run from server folder: node scripts/validate-document-revision-kpis-project2.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.azure') });
}

const { getPool, sql } = require('../db');

const PROJECT_ID = 2;

async function main() {
  const pool = await getPool();

  try {
    console.log('--- Validation for Project', PROJECT_ID, '---\n');

    const totalDocs = await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .query('SELECT COUNT(*) AS TotalDocuments FROM dbo.Documents WHERE ProjectId = @ProjectId');
    console.log('3.1 Total documents:', totalDocs.recordset[0].TotalDocuments);

    const familyCount = await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .query(`
        SELECT COUNT(DISTINCT CONCAT(ProjectId, '|', DocNumber, '|', ISNULL(DocTypeId,''), '|', ISNULL(CAST(GroupId AS NVARCHAR(20)), ''))) AS FamilyCount
        FROM dbo.Documents WHERE ProjectId = @ProjectId
      `);
    console.log('3.1 Family count:', familyCount.recordset[0].FamilyCount);

    const revisionDocCount = await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .query(`
        SELECT COUNT(*) AS RevisionDocCount FROM dbo.Documents d
        WHERE d.ProjectId = @ProjectId AND (d.OriginalDocumentId IS NOT NULL OR UPPER(ISNULL(d.RevInternal,'')) <> 'A')
      `);
    console.log('3.1 Revision doc count (B/C/D):', revisionDocCount.recordset[0].RevisionDocCount);

    const metaCount = await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .query(`
        SELECT COUNT(*) AS RevisionMetadataCount
        FROM dbo.DocumentRevisionMetadata drm
        JOIN dbo.Documents d ON drm.DocumentId = d.Id
        WHERE d.ProjectId = @ProjectId
      `);
    console.log('3.2 Revision metadata count:', metaCount.recordset[0].RevisionMetadataCount);

    console.log('\n3.3 Status breakdown:');
    const statusBreakdown = await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .query(`
        SELECT ds.StatusName, COUNT(*) AS Cnt
        FROM dbo.Documents d
        LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
        WHERE d.ProjectId = @ProjectId
        GROUP BY ds.StatusName
        ORDER BY ds.StatusName
      `);
    statusBreakdown.recordset.forEach(r => console.log('  ', r.StatusName || '(null)', ':', r.Cnt));

    console.log('\n3.4 Phase distribution (latest meta per doc):');
    const phaseDist = await pool.request()
      .input('ProjectId', sql.Int, PROJECT_ID)
      .query(`
        ;WITH LatestMeta AS (
          SELECT DocumentId, ProjectPhase,
                 ROW_NUMBER() OVER (PARTITION BY DocumentId ORDER BY Id DESC) AS rn
          FROM dbo.DocumentRevisionMetadata
        )
        SELECT lm.ProjectPhase, COUNT(*) AS Cnt
        FROM LatestMeta lm
        JOIN dbo.Documents d ON lm.DocumentId = d.Id
        WHERE d.ProjectId = @ProjectId AND lm.rn = 1
        GROUP BY lm.ProjectPhase
        ORDER BY lm.ProjectPhase
      `);
    phaseDist.recordset.forEach(r => console.log('  ', r.ProjectPhase || '(null)', ':', r.Cnt));

    console.log('\n3.5 Revision count per family:');
    const familyRevs = await pool.request()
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
    familyRevs.recordset.forEach(r => console.log('  ', r.RevisionCount, 'revisions:', r.FamilyCount, 'families'));

    const expectedDocs = 200;
    const expectedFamilies = 50;
    const expectedMeta = 150;
    const actualDocs = totalDocs.recordset[0].TotalDocuments;
    const actualFamilies = familyCount.recordset[0].FamilyCount;
    const actualMeta = metaCount.recordset[0].RevisionMetadataCount;

    console.log('\n--- Summary ---');
    console.log('Expected: 200 docs, 50 families, 150 metadata. Actual:', actualDocs, 'docs,', actualFamilies, 'families,', actualMeta, 'metadata.');
    if (actualDocs === expectedDocs && actualFamilies === expectedFamilies && actualMeta === expectedMeta) {
      console.log('Validation PASSED.');
    } else {
      console.log('Validation FAILED (counts do not match expected).');
      process.exitCode = 1;
    }
  } catch (err) {
    console.error('Validation failed:', err.message);
    process.exit(1);
  } finally {
    await pool.close();
  }
}

main();
