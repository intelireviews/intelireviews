-- Migration 006: Rename AssigneeMemberId to ResourceMemberId (for engineering capacity calculations)
-- Documents.ResourceMemberId = person (resource) assigned to the document.

IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'AssigneeMemberId')
  AND NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'ResourceMemberId')
BEGIN
  -- Drop FK and index (reference old column name)
  IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Documents_AssigneeMember')
    ALTER TABLE dbo.Documents DROP CONSTRAINT FK_Documents_AssigneeMember;
  IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'IX_Documents_AssigneeMemberId')
    DROP INDEX IX_Documents_AssigneeMemberId ON dbo.Documents;

  EXEC sp_rename 'dbo.Documents.AssigneeMemberId', 'ResourceMemberId', 'COLUMN';

  IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Documents_ResourceMember')
    ALTER TABLE dbo.Documents WITH CHECK ADD CONSTRAINT FK_Documents_ResourceMember
      FOREIGN KEY (ResourceMemberId) REFERENCES dbo.Members (Id) ON DELETE SET NULL;
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'IX_Documents_ResourceMemberId')
    CREATE NONCLUSTERED INDEX IX_Documents_ResourceMemberId ON dbo.Documents (ResourceMemberId);

  PRINT 'Renamed Documents.AssigneeMemberId to ResourceMemberId';
END
GO
