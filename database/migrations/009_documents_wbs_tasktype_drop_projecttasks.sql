-- Documents: store WBS + task type directly; remove ProjectTasks / Documents.TaskId
-- Run after application code that still reads TaskId is deployed (or run during maintenance window).

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'TaskTypeId')
  ALTER TABLE dbo.Documents ADD TaskTypeId INT NULL;
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'WBSId')
  ALTER TABLE dbo.Documents ADD WBSId INT NULL;
GO

IF OBJECT_ID('dbo.ProjectTasks', 'U') IS NOT NULL
BEGIN
  UPDATE d
  SET d.WBSId = pt.WBSId, d.TaskTypeId = pt.TaskTypeId
  FROM dbo.Documents d
  INNER JOIN dbo.ProjectTasks pt ON d.TaskId = pt.Id
  WHERE d.TaskId IS NOT NULL;
END
GO

-- Drop FK Documents -> ProjectTasks (standard name in azure_schema / restores)
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Documents_ProjectTasks' AND parent_object_id = OBJECT_ID('dbo.Documents'))
  ALTER TABLE dbo.Documents DROP CONSTRAINT FK_Documents_ProjectTasks;
GO

IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Documents_TaskId' AND object_id = OBJECT_ID('dbo.Documents'))
  DROP INDEX IX_Documents_TaskId ON dbo.Documents;
GO

IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = N'TaskId')
  ALTER TABLE dbo.Documents DROP COLUMN TaskId;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Documents_TaskTypes' AND parent_object_id = OBJECT_ID('dbo.Documents'))
  ALTER TABLE dbo.Documents WITH CHECK ADD CONSTRAINT FK_Documents_TaskTypes FOREIGN KEY(TaskTypeId) REFERENCES dbo.TaskTypes(Id);
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Documents_WBSItems' AND parent_object_id = OBJECT_ID('dbo.Documents'))
  ALTER TABLE dbo.Documents WITH CHECK ADD CONSTRAINT FK_Documents_WBSItems FOREIGN KEY(WBSId) REFERENCES dbo.WBSItems(WBSId);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Documents_TaskTypeId' AND object_id = OBJECT_ID('dbo.Documents'))
  CREATE NONCLUSTERED INDEX IX_Documents_TaskTypeId ON dbo.Documents (TaskTypeId ASC);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Documents_WBSId' AND object_id = OBJECT_ID('dbo.Documents'))
  CREATE NONCLUSTERED INDEX IX_Documents_WBSId ON dbo.Documents (WBSId ASC);
GO

IF OBJECT_ID('dbo.ProjectTasks', 'U') IS NOT NULL
  DROP TABLE dbo.ProjectTasks;
GO
