-- Project-level user filter for Time Control and Capacity
-- Excludes selected users from hours/capacity calculations (e.g. mischarges)
-- One filter per project, shared by all users

IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'dbo.ProjectUserFilter') AND type = 'U')
BEGIN
    CREATE TABLE dbo.ProjectUserFilter (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        ProjectId INT NOT NULL,
        ExcludedUserEmails NVARCHAR(MAX) NULL,
        ModifiedAt DATETIME2(7) NOT NULL DEFAULT GETUTCDATE(),
        ModifiedBy NVARCHAR(100) NULL,
        CONSTRAINT UQ_ProjectUserFilter_ProjectId UNIQUE (ProjectId),
        CONSTRAINT FK_ProjectUserFilter_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id) ON DELETE CASCADE
    );
    CREATE INDEX IX_ProjectUserFilter_ProjectId ON dbo.ProjectUserFilter(ProjectId);
    PRINT 'Created ProjectUserFilter table';
END
GO
