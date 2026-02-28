-- =====================================================
-- MemberSettings Table
-- Stores per-user preferences (notifications, extensible JSON)
-- =====================================================

IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'dbo.MemberSettings') AND type = 'U')
BEGIN
    CREATE TABLE dbo.MemberSettings (
        Id                          INT IDENTITY(1,1) PRIMARY KEY,
        MemberId                    INT NOT NULL,
        EmailNotificationsEnabled   BIT NOT NULL DEFAULT 1,
        InAppNotificationsEnabled   BIT NOT NULL DEFAULT 1,
        Preferences                 NVARCHAR(MAX) NULL,
        ModifiedAt                  DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT UQ_MemberSettings_MemberId UNIQUE (MemberId),
        CONSTRAINT FK_MemberSettings_Member FOREIGN KEY (MemberId) REFERENCES dbo.Members(Id)
    );
    CREATE INDEX IX_MemberSettings_MemberId ON dbo.MemberSettings(MemberId);
    PRINT 'Created MemberSettings table';
END
GO

PRINT 'MemberSettings schema setup complete';
GO
