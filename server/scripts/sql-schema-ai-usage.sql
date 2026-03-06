-- AI usage log for token and billing monitoring.
-- Populated by the AI chat route from Foundry/OpenAI response usage (input_tokens, output_tokens).
-- Run once; idempotent.

IF OBJECT_ID('dbo.AIUsageLog', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.AIUsageLog (
    Id BIGINT IDENTITY(1,1) NOT NULL,
    ProjectId INT NOT NULL,
    CompanyId INT NOT NULL,
    ThreadId UNIQUEIDENTIFIER NULL,
    Model NVARCHAR(100) NOT NULL,
    InputTokens INT NOT NULL,
    OutputTokens INT NOT NULL,
    TotalTokens INT NOT NULL,
    CreatedAt DATETIME2(7) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_AIUsageLog PRIMARY KEY (Id)
  );

  CREATE NONCLUSTERED INDEX IX_AIUsageLog_ProjectCompanyCreated
    ON dbo.AIUsageLog (ProjectId, CompanyId, CreatedAt);
END
GO
