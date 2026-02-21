-- Document Revision KPIs: run these in MSSQL (e.g. via MCP) and compare with the frontend "Documents & Revisions Summary" table.
-- Replace @ProjectId with your project id (e.g. 1 or 2).

DECLARE @ProjectId INT = 1;

-- 1) Total Documents (released families)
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
SELECT COUNT(*) AS TotalDocuments FROM FamilyReleased WHERE HasReleased = 1;

-- 2) Total Revision Count (released rows that are revisions: Rev B, C, D, ...)
SELECT COUNT(*) AS TotalRevisionCount
FROM dbo.Documents d
LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
WHERE d.ProjectId = @ProjectId
  AND LOWER(ISNULL(ds.StatusName, '')) = 'released'
  AND (d.OriginalDocumentId IS NOT NULL OR UPPER(ISNULL(d.RevInternal, '')) <> 'A');

-- 3) Buckets: how many families have 1 revision, 2 revisions, ...
;WITH FamilyRevs AS (
  SELECT ProjectId, DocNumber, DocTypeId, GroupId,
         COUNT(*) - 1 AS RevisionCount
  FROM dbo.Documents
  WHERE ProjectId = @ProjectId
  GROUP BY ProjectId, DocNumber, DocTypeId, GroupId
)
SELECT RevisionCount, COUNT(*) AS FamilyCount
FROM FamilyRevs
GROUP BY RevisionCount
ORDER BY RevisionCount;
