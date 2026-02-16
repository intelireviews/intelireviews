-- Migration 002: Add missing audit columns to tables that lack them

-- Statuses table
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Statuses') AND name = 'CreatedBy')
BEGIN
  ALTER TABLE dbo.Statuses ADD
    CreatedBy NVARCHAR(100) NULL,
    ModifiedBy NVARCHAR(100) NULL,
    CreatedDate DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
    ModifiedDate DATETIME2(7) NOT NULL DEFAULT(GETDATE());
  PRINT 'Statuses: added audit columns';
END
GO

-- RFICoReviewers table
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.RFICoReviewers') AND name = 'CreatedBy')
BEGIN
  ALTER TABLE dbo.RFICoReviewers ADD
    CreatedBy NVARCHAR(100) NULL,
    CreatedDate DATETIME2(7) NOT NULL DEFAULT(GETDATE());
  PRINT 'RFICoReviewers: added audit columns';
END
GO

-- RFIReferences table
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.RFIReferences') AND name = 'CreatedBy')
BEGIN
  ALTER TABLE dbo.RFIReferences ADD
    CreatedBy NVARCHAR(100) NULL,
    CreatedDate DATETIME2(7) NOT NULL DEFAULT(GETDATE());
  PRINT 'RFIReferences: added audit columns';
END
GO

PRINT 'Migration 002: Audit columns added.';
GO
