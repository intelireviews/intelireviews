-- Migration 001: Standardize all DATETIME columns to DATETIME2(7)
-- Run this against the InteliPlanning database

-- Companies
ALTER TABLE dbo.Companies ALTER COLUMN CreatedDate DATETIME2(7) NOT NULL;
ALTER TABLE dbo.Companies ALTER COLUMN ModifiedDate DATETIME2(7) NOT NULL;
GO

-- DocumentStatus
ALTER TABLE dbo.DocumentStatus ALTER COLUMN CreatedDate DATETIME2(7) NULL;
ALTER TABLE dbo.DocumentStatus ALTER COLUMN ModifiedDate DATETIME2(7) NULL;
GO

-- ProductTypes
ALTER TABLE dbo.ProductTypes ALTER COLUMN CreatedDate DATETIME2(7) NULL;
ALTER TABLE dbo.ProductTypes ALTER COLUMN ModifiedDate DATETIME2(7) NULL;
GO

-- ProjectTypes
ALTER TABLE dbo.ProjectTypes ALTER COLUMN CreatedDate DATETIME2(7) NULL;
ALTER TABLE dbo.ProjectTypes ALTER COLUMN ModifiedDate DATETIME2(7) NULL;
GO

-- SubmittalStatus
ALTER TABLE dbo.SubmittalStatus ALTER COLUMN CreatedDate DATETIME2(7) NULL;
ALTER TABLE dbo.SubmittalStatus ALTER COLUMN ModifiedDate DATETIME2(7) NULL;
GO

-- Users
ALTER TABLE dbo.Users ALTER COLUMN CreatedDate DATETIME2(7) NOT NULL;
ALTER TABLE dbo.Users ALTER COLUMN ModifiedDate DATETIME2(7) NOT NULL;
GO

-- Projects
ALTER TABLE dbo.Projects ALTER COLUMN CreatedDate DATETIME2(7) NOT NULL;
ALTER TABLE dbo.Projects ALTER COLUMN ModifiedDate DATETIME2(7) NOT NULL;
GO

-- RFIStatuses
ALTER TABLE dbo.RFIStatuses ALTER COLUMN CreatedDate DATETIME2(7) NULL;
ALTER TABLE dbo.RFIStatuses ALTER COLUMN ModifiedDate DATETIME2(7) NULL;
GO

-- TaskTypes
ALTER TABLE dbo.TaskTypes ALTER COLUMN CreatedDate DATETIME2(7) NOT NULL;
ALTER TABLE dbo.TaskTypes ALTER COLUMN ModifiedDate DATETIME2(7) NOT NULL;
GO

-- SubmittalTypes
ALTER TABLE dbo.SubmittalTypes ALTER COLUMN CreatedDate DATETIME2(7) NULL;
ALTER TABLE dbo.SubmittalTypes ALTER COLUMN ModifiedDate DATETIME2(7) NULL;
GO

-- UserProjects
ALTER TABLE dbo.UserProjects ALTER COLUMN CreatedDate DATETIME2(7) NOT NULL;
GO

-- ContractSections
ALTER TABLE dbo.ContractSections ALTER COLUMN CreatedDate DATETIME2(7) NULL;
ALTER TABLE dbo.ContractSections ALTER COLUMN ModifiedDate DATETIME2(7) NULL;
GO

-- Outages
ALTER TABLE dbo.Outages ALTER COLUMN CreatedDate DATETIME2(7) NOT NULL;
ALTER TABLE dbo.Outages ALTER COLUMN ModifiedDate DATETIME2(7) NOT NULL;
GO

-- SubmittalReturnStatus
ALTER TABLE dbo.SubmittalReturnStatus ALTER COLUMN CreatedDate DATETIME2(7) NULL;
ALTER TABLE dbo.SubmittalReturnStatus ALTER COLUMN ModifiedDate DATETIME2(7) NULL;
GO

-- WBSItems
ALTER TABLE dbo.WBSItems ALTER COLUMN CreatedDate DATETIME2(7) NULL;
ALTER TABLE dbo.WBSItems ALTER COLUMN ModifiedDate DATETIME2(7) NULL;
GO

-- ProjectTasks
ALTER TABLE dbo.ProjectTasks ALTER COLUMN CreatedDate DATETIME2(7) NOT NULL;
ALTER TABLE dbo.ProjectTasks ALTER COLUMN ModifiedDate DATETIME2(7) NOT NULL;
GO

-- SubmittalItems
ALTER TABLE dbo.SubmittalItems ALTER COLUMN CreatedDate DATETIME2(7) NULL;
ALTER TABLE dbo.SubmittalItems ALTER COLUMN ModifiedDate DATETIME2(7) NULL;
ALTER TABLE dbo.SubmittalItems ALTER COLUMN DateReleased DATETIME2(7) NULL;
ALTER TABLE dbo.SubmittalItems ALTER COLUMN DateRevised DATETIME2(7) NULL;
ALTER TABLE dbo.SubmittalItems ALTER COLUMN DateTransmitted DATETIME2(7) NULL;
ALTER TABLE dbo.SubmittalItems ALTER COLUMN ReturnStatusDate DATETIME2(7) NULL;
GO

-- Documents
ALTER TABLE dbo.Documents ALTER COLUMN CreatedDate DATETIME2(7) NULL;
ALTER TABLE dbo.Documents ALTER COLUMN ModifiedDate DATETIME2(7) NULL;
ALTER TABLE dbo.Documents ALTER COLUMN DateReleased DATETIME2(7) NULL;
ALTER TABLE dbo.Documents ALTER COLUMN DateRevised DATETIME2(7) NULL;
GO

-- Documents.PlannedHours: change FLOAT to DECIMAL(10,2) for precision
ALTER TABLE dbo.Documents ALTER COLUMN PlannedHours DECIMAL(10,2) NULL;
GO

-- RFIs
ALTER TABLE dbo.RFIs ALTER COLUMN CreatedDate DATETIME2(7) NULL;
ALTER TABLE dbo.RFIs ALTER COLUMN ModifiedDate DATETIME2(7) NULL;
ALTER TABLE dbo.RFIs ALTER COLUMN DateAnswered DATETIME2(7) NULL;
GO

-- SubmittalAttachments
ALTER TABLE dbo.SubmittalAttachments ALTER COLUMN CreatedDate DATETIME2(7) NULL;
GO

-- RFIAttachments
ALTER TABLE dbo.RFIAttachments ALTER COLUMN UploadedDate DATETIME2(7) NULL;
GO

-- SubmittalDocuments
ALTER TABLE dbo.SubmittalDocuments ALTER COLUMN AddedDate DATETIME2(7) NULL;
GO

PRINT 'Migration 001: All DATETIME columns standardized to DATETIME2(7), PlannedHours changed to DECIMAL(10,2).';
GO
