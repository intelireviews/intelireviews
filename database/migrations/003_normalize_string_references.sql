-- Migration 003: Normalize denormalized string references to FK integer IDs
-- This requires careful data migration. Run in a transaction.

BEGIN TRANSACTION;

-- 1. SubmittalItems.SubmittalType (NVARCHAR) -> SubmittalTypeId (INT FK to SubmittalTypes)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.SubmittalItems') AND name = 'SubmittalTypeId')
BEGIN
  ALTER TABLE dbo.SubmittalItems ADD SubmittalTypeId INT NULL;
  PRINT 'Added SubmittalItems.SubmittalTypeId column';

  -- Backfill based on existing string data matching SubmittalTypes.Name
  UPDATE si
  SET si.SubmittalTypeId = st.Id
  FROM dbo.SubmittalItems si
  JOIN dbo.SubmittalTypes st ON si.SubmittalType = st.Name
  WHERE si.SubmittalType IS NOT NULL;
  PRINT 'Backfilled SubmittalItems.SubmittalTypeId from SubmittalType string';

  -- Add FK constraint
  ALTER TABLE dbo.SubmittalItems WITH CHECK ADD CONSTRAINT FK_SubmittalItems_SubmittalTypes
    FOREIGN KEY (SubmittalTypeId) REFERENCES dbo.SubmittalTypes (Id);
  PRINT 'Added FK_SubmittalItems_SubmittalTypes';

  -- Add index
  CREATE NONCLUSTERED INDEX IX_SubmittalItems_SubmittalTypeId ON dbo.SubmittalItems (SubmittalTypeId);
  PRINT 'Added IX_SubmittalItems_SubmittalTypeId';
END
GO

-- 2. Documents.DocTypeId (NVARCHAR) -> DocumentTypeId (INT FK to DocumentTypes)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'DocumentTypeId')
BEGIN
  ALTER TABLE dbo.Documents ADD DocumentTypeId INT NULL;
  PRINT 'Added Documents.DocumentTypeId column';

  -- Backfill based on existing string data matching DocumentTypes.Name
  UPDATE d
  SET d.DocumentTypeId = dt.Id
  FROM dbo.Documents d
  JOIN dbo.DocumentTypes dt ON d.DocTypeId = dt.Name
  WHERE d.DocTypeId IS NOT NULL;
  PRINT 'Backfilled Documents.DocumentTypeId from DocTypeId string';

  -- Add FK constraint
  ALTER TABLE dbo.Documents WITH CHECK ADD CONSTRAINT FK_Documents_DocumentTypes
    FOREIGN KEY (DocumentTypeId) REFERENCES dbo.DocumentTypes (Id);
  PRINT 'Added FK_Documents_DocumentTypes';

  -- Add index
  CREATE NONCLUSTERED INDEX IX_Documents_DocumentTypeId ON dbo.Documents (DocumentTypeId);
  PRINT 'Added IX_Documents_DocumentTypeId';
END
GO

-- 3. Documents.[Group] (NVARCHAR) -> GroupId already exists as FK, but verify backfill
-- If GroupId is NULL but [Group] has a value, backfill GroupId from Groups table
UPDATE d
SET d.GroupId = g.Id
FROM dbo.Documents d
JOIN dbo.Groups g ON d.[Group] = g.GroupName AND d.ProjectId = g.ProjectId
WHERE d.GroupId IS NULL AND d.[Group] IS NOT NULL;
PRINT 'Backfilled Documents.GroupId from Group string';
GO

-- NOTE: The old string columns (SubmittalType, DocTypeId, [Group]) are kept for now.
-- After verifying data integrity, they can be dropped in a future migration:
-- ALTER TABLE dbo.SubmittalItems DROP COLUMN SubmittalType;
-- ALTER TABLE dbo.Documents DROP COLUMN DocTypeId;
-- ALTER TABLE dbo.Documents DROP COLUMN [Group];

COMMIT;
PRINT 'Migration 003: String references normalized to FK IDs.';
GO
