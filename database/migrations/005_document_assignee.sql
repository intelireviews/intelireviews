-- Migration 005: Add AssigneeMemberId to Documents for document assignee feature
-- Allows assigning a project member to a document for ownership/tracking

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'AssigneeMemberId')
BEGIN
  ALTER TABLE dbo.Documents ADD AssigneeMemberId INT NULL;
  PRINT 'Added Documents.AssigneeMemberId column';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Documents_AssigneeMember')
BEGIN
  ALTER TABLE dbo.Documents WITH CHECK ADD CONSTRAINT FK_Documents_AssigneeMember
    FOREIGN KEY (AssigneeMemberId) REFERENCES dbo.Members (Id) ON DELETE SET NULL;
  PRINT 'Added FK_Documents_AssigneeMember';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'IX_Documents_AssigneeMemberId')
BEGIN
  CREATE NONCLUSTERED INDEX IX_Documents_AssigneeMemberId ON dbo.Documents (AssigneeMemberId);
  PRINT 'Added IX_Documents_AssigneeMemberId';
END
GO
