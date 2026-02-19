-- =====================================================
-- InteliPlanning Database Restore Script
-- Date: 2026-02-16 12:00 PM
-- Target: InteliPlanning (Azure SQL / SQL Server)
-- =====================================================
-- 
-- PURPOSE: 
--   Drops and recreates the entire InteliPlanning database schema.
--   Use this to restore the database to a clean state.
--
-- USAGE:
--   Option 1 (SSMS): Open in SQL Server Management Studio and execute
--   Option 2 (sqlcmd): sqlcmd -S <server> -d InteliPlanning -U <user> -P <pass> -i restore_2026-02-16_1200.sql
--   Option 3 (Azure): Run via Azure Data Studio or Azure Portal Query Editor
--
-- WARNING: This script DROPS all existing tables and data!
-- =====================================================

SET NOCOUNT ON;
SET XACT_ABORT ON;

PRINT '=====================================================';
PRINT 'InteliPlanning Database Restore';
PRINT 'Date: 2026-02-16 12:00 PM';
PRINT 'Starting restore process...';
PRINT '=====================================================';
PRINT '';

-- =====================================================
-- PHASE 1: DROP ALL FOREIGN KEY CONSTRAINTS
-- (Must drop FKs before dropping tables)
-- =====================================================

PRINT 'PHASE 1: Dropping foreign key constraints...';

DECLARE @sql NVARCHAR(MAX) = N'';

SELECT @sql += N'ALTER TABLE ' + QUOTENAME(OBJECT_SCHEMA_NAME(parent_object_id)) 
    + '.' + QUOTENAME(OBJECT_NAME(parent_object_id)) 
    + ' DROP CONSTRAINT ' + QUOTENAME(name) + ';' + CHAR(13)
FROM sys.foreign_keys
WHERE OBJECT_SCHEMA_NAME(parent_object_id) = 'dbo';

IF LEN(@sql) > 0
BEGIN
    EXEC sp_executesql @sql;
    PRINT '  Foreign key constraints dropped.';
END
ELSE
    PRINT '  No foreign key constraints found.';
GO

-- =====================================================
-- PHASE 2: DROP ALL TABLES (reverse dependency order)
-- =====================================================

PRINT '';
PRINT 'PHASE 2: Dropping existing tables...';

-- Phase 5 tables (deepest dependencies)
IF OBJECT_ID('dbo.RFIReferences', 'U') IS NOT NULL DROP TABLE dbo.RFIReferences;
IF OBJECT_ID('dbo.RFICoReviewers', 'U') IS NOT NULL DROP TABLE dbo.RFICoReviewers;
IF OBJECT_ID('dbo.RFIAttachments', 'U') IS NOT NULL DROP TABLE dbo.RFIAttachments;

-- Phase 4 tables
IF OBJECT_ID('dbo.SubmittalDocuments', 'U') IS NOT NULL DROP TABLE dbo.SubmittalDocuments;
IF OBJECT_ID('dbo.SubmittalAttachments', 'U') IS NOT NULL DROP TABLE dbo.SubmittalAttachments;
IF OBJECT_ID('dbo.RFIs', 'U') IS NOT NULL DROP TABLE dbo.RFIs;

-- Phase 3 tables
IF OBJECT_ID('dbo.Documents', 'U') IS NOT NULL DROP TABLE dbo.Documents;
IF OBJECT_ID('dbo.SubmittalItems', 'U') IS NOT NULL DROP TABLE dbo.SubmittalItems;
IF OBJECT_ID('dbo.ProjectTasks', 'U') IS NOT NULL DROP TABLE dbo.ProjectTasks;
IF OBJECT_ID('dbo.WBSItems', 'U') IS NOT NULL DROP TABLE dbo.WBSItems;
IF OBJECT_ID('dbo.SubmittalReturnStatus', 'U') IS NOT NULL DROP TABLE dbo.SubmittalReturnStatus;
IF OBJECT_ID('dbo.Outages', 'U') IS NOT NULL DROP TABLE dbo.Outages;
IF OBJECT_ID('dbo.ContractSections', 'U') IS NOT NULL DROP TABLE dbo.ContractSections;
IF OBJECT_ID('dbo.UserProjects', 'U') IS NOT NULL DROP TABLE dbo.UserProjects;

-- Phase 2 tables
IF OBJECT_ID('dbo.SubmittalTypes', 'U') IS NOT NULL DROP TABLE dbo.SubmittalTypes;
IF OBJECT_ID('dbo.TaskTypes', 'U') IS NOT NULL DROP TABLE dbo.TaskTypes;
IF OBJECT_ID('dbo.RFIStatuses', 'U') IS NOT NULL DROP TABLE dbo.RFIStatuses;
IF OBJECT_ID('dbo.Groups', 'U') IS NOT NULL DROP TABLE dbo.Groups;
IF OBJECT_ID('dbo.Projects', 'U') IS NOT NULL DROP TABLE dbo.Projects;
IF OBJECT_ID('dbo.Users', 'U') IS NOT NULL DROP TABLE dbo.Users;

-- Phase 1 tables (no dependencies)
IF OBJECT_ID('dbo.SubmittalStatus', 'U') IS NOT NULL DROP TABLE dbo.SubmittalStatus;
IF OBJECT_ID('dbo.Statuses', 'U') IS NOT NULL DROP TABLE dbo.Statuses;
IF OBJECT_ID('dbo.ProjectTypes', 'U') IS NOT NULL DROP TABLE dbo.ProjectTypes;
IF OBJECT_ID('dbo.ProductTypes', 'U') IS NOT NULL DROP TABLE dbo.ProductTypes;
IF OBJECT_ID('dbo.DocumentTypes', 'U') IS NOT NULL DROP TABLE dbo.DocumentTypes;
IF OBJECT_ID('dbo.DocumentStatus', 'U') IS NOT NULL DROP TABLE dbo.DocumentStatus;
IF OBJECT_ID('dbo.Companies', 'U') IS NOT NULL DROP TABLE dbo.Companies;

PRINT '  All tables dropped.';
GO

-- =====================================================
-- PHASE 3: CREATE TABLES (dependency order)
-- =====================================================

PRINT '';
PRINT 'PHASE 3: Creating tables...';
PRINT '';

-- -------------------------------------------------
-- Phase 3a: Tables with NO foreign key dependencies
-- -------------------------------------------------

PRINT '  Creating Phase 1 tables (no FK dependencies)...';

CREATE TABLE [dbo].[Companies](
    [Id] INT NOT NULL IDENTITY(1,1),
    [CompanyName] NVARCHAR(200) NOT NULL,
    [CompanyCode] NVARCHAR(50) NULL,
    [Address] NVARCHAR(500) NULL,
    [City] NVARCHAR(100) NULL,
    [State] NVARCHAR(50) NULL,
    [ZipCode] NVARCHAR(20) NULL,
    [Country] NVARCHAR(100) NULL,
    [Phone] NVARCHAR(50) NULL,
    [Email] NVARCHAR(200) NULL,
    [Website] NVARCHAR(200) NULL,
    [IsActive] BIT NOT NULL DEFAULT((1)),
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NOT NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NOT NULL DEFAULT(GETDATE()),
    CONSTRAINT [PK_Companies] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[DocumentStatus](
    [Id] INT NOT NULL IDENTITY(1,1),
    [StatusName] NVARCHAR(150) NOT NULL,
    [Description] NVARCHAR(500) NULL,
    [Color] NVARCHAR(20) NULL,
    [State] NVARCHAR(50) NOT NULL DEFAULT('Active'),
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NULL DEFAULT(GETDATE()),
    CONSTRAINT [PK__Document__3214EC075F87273E] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[DocumentTypes](
    [Id] INT NOT NULL IDENTITY(1,1),
    [Type] NVARCHAR(150) NOT NULL,
    [TypeDescription] NVARCHAR(255) NOT NULL,
    [ADMSType] NVARCHAR(120) NOT NULL,
    [ADMSTypeDescription] NVARCHAR(255) NOT NULL,
    [State] NVARCHAR(50) NOT NULL DEFAULT('Active'),
    [CreatedBy] NVARCHAR(100) NOT NULL DEFAULT('system'),
    [ModifiedBy] NVARCHAR(100) NOT NULL DEFAULT('system'),
    [CreatedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
    CONSTRAINT [PK__Document__3214EC076CF2A3D7] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[ProductTypes](
    [Id] INT NOT NULL IDENTITY(1,1),
    [ProductTypeCode] NVARCHAR(10) NOT NULL,
    [Name] NVARCHAR(100) NOT NULL,
    [WBSNumber] NVARCHAR(20) NOT NULL,
    [Status] NVARCHAR(50) NULL DEFAULT('Active'),
    [CreatedBy] NVARCHAR(100) NULL DEFAULT('system'),
    [ModifiedBy] NVARCHAR(100) NULL DEFAULT('system'),
    [CreatedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NULL DEFAULT(GETDATE()),
    CONSTRAINT [PK__ProductT__3214EC072AD61B25] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[ProjectTypes](
    [Id] INT NOT NULL IDENTITY(1,1),
    [Name] NVARCHAR(100) NOT NULL,
    [Status] NVARCHAR(50) NOT NULL DEFAULT('Active'),
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NULL DEFAULT(GETDATE()),
    CONSTRAINT [PK__ProjectT__3214EC07C60CA961] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[Statuses](
    [Id] INT NOT NULL IDENTITY(1,1),
    [Name] NVARCHAR(50) NOT NULL,
    CONSTRAINT [PK__Statuses__3214EC07788EC78E] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[SubmittalStatus](
    [Id] INT NOT NULL IDENTITY(1,1),
    [StatusName] NVARCHAR(150) NOT NULL,
    [Description] NVARCHAR(500) NULL,
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NULL DEFAULT(GETDATE()),
    [Color] NVARCHAR(20) NULL,
    [State] NVARCHAR(50) NOT NULL DEFAULT('Active'),
    CONSTRAINT [PK__Submitta__3214EC07F2AAA397] PRIMARY KEY ([Id] ASC)
);
GO

PRINT '  Phase 1 tables created (7 tables).';

-- -------------------------------------------------
-- Phase 3b: Tables with FK to Phase 1 tables
-- -------------------------------------------------

PRINT '  Creating Phase 2 tables (FK to Phase 1)...';

CREATE TABLE [dbo].[Users](
    [Id] INT NOT NULL IDENTITY(1,1),
    [Username] NVARCHAR(100) NOT NULL,
    [Email] NVARCHAR(200) NULL,
    [FirstName] NVARCHAR(100) NULL,
    [LastName] NVARCHAR(100) NULL,
    [CompanyId] INT NULL,
    [IsActive] BIT NOT NULL DEFAULT((1)),
    [IsAdmin] BIT NOT NULL DEFAULT((0)),
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NOT NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NOT NULL DEFAULT(GETDATE()),
    CONSTRAINT [PK_Users] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[Projects](
    [Id] INT NOT NULL IDENTITY(1,1),
    [ProjectNumber] NVARCHAR(50) NOT NULL,
    [Plant] NVARCHAR(100) NOT NULL,
    [Engineer] NVARCHAR(100) NULL,
    [Customer] NVARCHAR(200) NULL,
    [State] NVARCHAR(50) NOT NULL DEFAULT('Active'),
    [Manager] NVARCHAR(100) NULL,
    [ContractNumber] NVARCHAR(50) NULL,
    [ResubmittalTime] INT NULL,
    [ReviewTime] INT NULL,
    [CreatedBy] NVARCHAR(100) NOT NULL DEFAULT('system'),
    [ModifiedBy] NVARCHAR(100) NOT NULL DEFAULT('system'),
    [CreatedDate] DATETIME NOT NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NOT NULL DEFAULT(GETDATE()),
    [ProjectTypeId] INT NULL,
    [CompanyId] INT NULL,
    [DocumentNumberPrefix] NVARCHAR(50) NULL,
    CONSTRAINT [PK__Projects__3214EC07A1239339] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[Groups](
    [Id] INT NOT NULL IDENTITY(1,1),
    [GroupNumber] NVARCHAR(50) NOT NULL,
    [Description] NVARCHAR(255) NOT NULL,
    [Status] NVARCHAR(50) NOT NULL DEFAULT('Active'),
    [CreatedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
    [CreatedBy] NVARCHAR(100) NULL DEFAULT('system'),
    [ModifiedBy] NVARCHAR(100) NULL DEFAULT('system'),
    [ProjectId] INT NULL,
    CONSTRAINT [PK__Groups__3214EC0740608837] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[RFIStatuses](
    [Id] INT NOT NULL IDENTITY(1,1),
    [StatusName] NVARCHAR(100) NOT NULL,
    [StatusDescription] NVARCHAR(500) NULL,
    [DisplayOrder] INT NULL DEFAULT((0)),
    [Color] NVARCHAR(20) NULL,
    [State] NVARCHAR(50) NOT NULL DEFAULT('Active'),
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ProjectId] INT NOT NULL,
    CONSTRAINT [PK__RFIStatu__3214EC07FCB7A28B] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[TaskTypes](
    [Id] INT NOT NULL IDENTITY(1,1),
    [Name] NVARCHAR(100) NOT NULL,
    [State] NVARCHAR(50) NOT NULL DEFAULT('Active'),
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NOT NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NOT NULL DEFAULT(GETDATE()),
    [KPIRelevance] NVARCHAR(10) NOT NULL DEFAULT('Yes'),
    [DocumentLinkable] BIT NOT NULL DEFAULT((0)),
    [ProjectId] INT NULL,
    CONSTRAINT [PK__TaskType__3214EC0722EE0B7D] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[SubmittalTypes](
    [Id] INT NOT NULL IDENTITY(1,1),
    [ProjectId] INT NOT NULL DEFAULT((1)),
    [SubmittalType] NVARCHAR(150) NOT NULL,
    [Description] NVARCHAR(500) NULL,
    [State] NVARCHAR(50) NULL DEFAULT('Active'),
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NULL DEFAULT(GETDATE()),
    CONSTRAINT [PK__Submitta__3214EC0705EFF8DA] PRIMARY KEY ([Id] ASC)
);
GO

PRINT '  Phase 2 tables created (6 tables).';

-- -------------------------------------------------
-- Phase 3c: Tables with FK to Phase 2 tables
-- -------------------------------------------------

PRINT '  Creating Phase 3 tables (FK to Phase 2)...';

CREATE TABLE [dbo].[UserProjects](
    [Id] INT NOT NULL IDENTITY(1,1),
    [UserId] INT NOT NULL,
    [ProjectId] INT NOT NULL,
    [CreatedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NOT NULL DEFAULT(GETDATE()),
    CONSTRAINT [PK_UserProjects] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[ContractSections](
    [Id] INT NOT NULL IDENTITY(1,1),
    [SectionName] NVARCHAR(200) NOT NULL,
    [SectionDescription] NVARCHAR(500) NULL,
    [ParagraphName] NVARCHAR(50) NULL,
    [ParagraphDescription] NVARCHAR(500) NULL,
    [ProjectId] INT NOT NULL,
    [State] NVARCHAR(50) NOT NULL DEFAULT('Active'),
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NULL DEFAULT(GETDATE()),
    [Division] NVARCHAR(100) NULL,
    [PdfUrl] NVARCHAR(500) NULL,
    CONSTRAINT [PK__Contract__3214EC073A12BE74] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[Outages](
    [Id] INT NOT NULL IDENTITY(1,1),
    [ProjectId] INT NOT NULL,
    [BaselineStartDate] DATE NULL,
    [BaselineFinishDate] DATE NULL,
    [CurrentStartDate] DATE NULL,
    [CurrentFinishDate] DATE NULL,
    [Description] NVARCHAR(500) NULL,
    [CreatedBy] NVARCHAR(100) NOT NULL DEFAULT('system'),
    [ModifiedBy] NVARCHAR(100) NOT NULL DEFAULT('system'),
    [CreatedDate] DATETIME NOT NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NOT NULL DEFAULT(GETDATE()),
    [UnitNumber] NVARCHAR(50) NULL,
    [OutageNumber] INT NOT NULL,
    CONSTRAINT [PK__Outages__3214EC07DCACD683] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[SubmittalReturnStatus](
    [Id] INT NOT NULL IDENTITY(1,1),
    [StatusName] NVARCHAR(100) NOT NULL,
    [StatusDescription] NVARCHAR(500) NULL,
    [DisplayOrder] INT NULL DEFAULT((0)),
    [Color] NVARCHAR(20) NULL,
    [State] NVARCHAR(50) NOT NULL DEFAULT('Active'),
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ProjectId] INT NULL,
    [ResubmittalRequired] NVARCHAR(10) NULL,
    CONSTRAINT [PK__Submitta__3214EC072AB5C83F] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[WBSItems](
    [WBSId] INT NOT NULL IDENTITY(1,1),
    [ParentId] INT NULL,
    [WBSNumber] NVARCHAR(20) NOT NULL,
    [Description] NVARCHAR(255) NOT NULL,
    [ProductType] NVARCHAR(100) NOT NULL,
    [Status] NVARCHAR(50) NULL DEFAULT('Active'),
    [CreatedBy] NVARCHAR(100) NULL DEFAULT('system'),
    [ModifiedBy] NVARCHAR(100) NULL DEFAULT('system'),
    [CreatedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ProductTypeId] INT NULL,
    [ProjectId] INT NULL,
    CONSTRAINT [PK__WBSItems__F36ABF2C14658AB8] PRIMARY KEY ([WBSId] ASC)
);
GO

CREATE TABLE [dbo].[ProjectTasks](
    [Id] INT NOT NULL IDENTITY(1,1),
    [ProjectId] INT NOT NULL,
    [WBSId] INT NULL,
    [TaskTypeId] INT NULL,
    [Description] NVARCHAR(MAX) NULL,
    [BaselineStartDate] DATE NULL,
    [BaselineFinishDate] DATE NULL,
    [CurrentStartDate] DATE NULL,
    [CurrentFinishDate] DATE NULL,
    [BaselineHours] DECIMAL(10,2) NULL DEFAULT((0)),
    [CurrentHours] DECIMAL(10,2) NULL DEFAULT((0)),
    [KPIRelevance] NVARCHAR(10) NOT NULL DEFAULT('Yes'),
    [IsActive] BIT NOT NULL DEFAULT((1)),
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NOT NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NOT NULL DEFAULT(GETDATE()),
    [ProductTypeId] INT NULL,
    [ReplannedHours] DECIMAL(10,2) NULL,
    CONSTRAINT [PK__ProjectT__3214EC0715AE4587] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[SubmittalItems](
    [Id] INT NOT NULL IDENTITY(1,1),
    [ProjectId] INT NOT NULL,
    [SubmittalNumber] NVARCHAR(50) NULL,
    [SubmittalType] NVARCHAR(200) NULL,
    [ItemNumber] NVARCHAR(50) NULL,
    [SubmittalRevision] INT NULL DEFAULT((0)),
    [Description] NVARCHAR(500) NULL,
    [ContractSection] NVARCHAR(250) NULL,
    [ParagraphName] NVARCHAR(100) NULL,
    [ParagraphDescription] NVARCHAR(500) NULL,
    [Priority] NVARCHAR(50) NULL,
    [BaselineRequiredDate] DATE NULL,
    [ActualRequiredDate] DATE NULL,
    [SubmittedDate] DATE NULL,
    [ReviewDueDate] DATE NULL,
    [Predecessor] NVARCHAR(100) NULL,
    [Lag] NVARCHAR(50) NULL,
    [Remarks] NVARCHAR(MAX) NULL,
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NULL DEFAULT(GETDATE()),
    [DateReleased] DATETIME NULL,
    [ReleasedBy] NVARCHAR(100) NULL,
    [DateRevised] DATETIME NULL,
    [RevisedBy] NVARCHAR(100) NULL,
    [DateTransmitted] DATETIME NULL,
    [TransmittedBy] NVARCHAR(100) NULL,
    [ReturnStatus] NVARCHAR(200) NULL,
    [ReturnStatusDate] DATETIME NULL,
    [ReturnStatusComments] NVARCHAR(1000) NULL,
    [ReturnStatusDocLink] NVARCHAR(500) NULL,
    [ReturnStatusBy] NVARCHAR(100) NULL,
    [OriginalSubmittalItemId] INT NULL,
    [IsActive] BIT NULL DEFAULT((1)),
    [SubmittalStatusId] INT NULL,
    [HasVariance] BIT NULL DEFAULT((0)),
    [VarianceRemarks] NVARCHAR(MAX) NULL,
    [ReviewIntent] NVARCHAR(50) NULL,
    [PdfUrl] NVARCHAR(500) NULL,
    [TransmittalNumber] NVARCHAR(100) NULL,
    [ReturnStatusId] INT NULL,
    CONSTRAINT [PK__Submitta__3214EC07F0BDDAB7] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[Documents](
    [Id] INT NOT NULL IDENTITY(1,1),
    [ProjectId] INT NOT NULL,
    [DocNumber] NVARCHAR(100) NOT NULL,
    [DocTitle] NVARCHAR(500) NULL,
    [RevInternal] NVARCHAR(50) NULL,
    [DocTypeId] NVARCHAR(150) NULL,
    [Group] NVARCHAR(100) NULL,
    [DateReleased] DATETIME NULL,
    [DateRevised] DATETIME NULL,
    [ReleasedBy] NVARCHAR(100) NULL,
    [RevisedBy] NVARCHAR(100) NULL,
    [PlannedHours] FLOAT NULL DEFAULT((0)),
    [BaselineStartDate] DATE NULL,
    [BaselineFinishDate] DATE NULL,
    [ActualStartDate] DATE NULL,
    [ActualFinishDate] DATE NULL,
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ReleaseDocLink] NVARCHAR(500) NULL,
    [DocumentStatusId] INT NULL,
    [OriginalDocumentId] INT NULL,
    [TaskId] INT NULL,
    [HoursOverridden] BIT NOT NULL DEFAULT((0)),
    [GroupId] INT NULL,
    CONSTRAINT [PK__Document__3214EC07753A6813] PRIMARY KEY ([Id] ASC)
);
GO

PRINT '  Phase 3 tables created (8 tables).';

-- -------------------------------------------------
-- Phase 3d: Tables with FK to Phase 3 tables
-- -------------------------------------------------

PRINT '  Creating Phase 4 tables (FK to Phase 3)...';

CREATE TABLE [dbo].[RFIs](
    [Id] INT NOT NULL IDENTITY(1,1),
    [RFINumber] INT NOT NULL,
    [Title] NVARCHAR(500) NOT NULL,
    [Status] NVARCHAR(50) NOT NULL DEFAULT('Open'),
    [BallInCourt] NVARCHAR(200) NULL,
    [DueDate] DATE NULL,
    [CostImpact] NVARCHAR(50) NULL DEFAULT('Unknown'),
    [ScheduleImpact] NVARCHAR(50) NULL DEFAULT('No'),
    [Priority] NVARCHAR(50) NULL DEFAULT('Normal'),
    [Discipline] NVARCHAR(100) NULL,
    [Location] NVARCHAR(200) NULL,
    [Question] NVARCHAR(MAX) NULL,
    [SuggestedAnswer] NVARCHAR(MAX) NULL,
    [OfficialResponse] NVARCHAR(MAX) NULL,
    [ProjectId] INT NOT NULL,
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME NULL DEFAULT(GETDATE()),
    [RequestedDate] DATE NULL,
    [ContractSectionId] INT NULL,
    [AnsweredBy] NVARCHAR(200) NULL,
    [DateAnswered] DATETIME NULL,
    [PdfUrl] NVARCHAR(500) NULL,
    [PreviousRFIReference] NVARCHAR(100) NULL,
    CONSTRAINT [PK__RFIs__3214EC073CFA2492] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[SubmittalDocuments](
    [Id] INT NOT NULL IDENTITY(1,1),
    [SubmittalItemId] INT NOT NULL,
    [DocumentId] INT NOT NULL,
    [IsRevised] BIT NULL DEFAULT((0)),
    [CarriedForward] BIT NULL DEFAULT((0)),
    [ReplacedDocumentId] INT NULL,
    [PreviousSubmittalStatus] NVARCHAR(100) NULL,
    [AddedDate] DATETIME NULL DEFAULT(GETDATE()),
    [AddedBy] NVARCHAR(100) NULL,
    [IsRemoved] BIT NULL DEFAULT((0)),
    CONSTRAINT [PK__Submitta__3214EC07D3DBE910] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[SubmittalAttachments](
    [Id] INT NOT NULL IDENTITY(1,1),
    [SubmittalItemId] INT NOT NULL,
    [AttachmentType] NVARCHAR(50) NOT NULL,
    [FileName] NVARCHAR(500) NULL,
    [BlobUrl] NVARCHAR(1000) NULL,
    [SortOrder] INT NULL DEFAULT((0)),
    [CreatedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NULL DEFAULT(GETDATE()),
    CONSTRAINT [PK__Submitta__3214EC0773AD5D2F] PRIMARY KEY ([Id] ASC)
);
GO

PRINT '  Phase 4 tables created (3 tables).';

-- -------------------------------------------------
-- Phase 3e: Tables with FK to Phase 4 tables
-- -------------------------------------------------

PRINT '  Creating Phase 5 tables (FK to Phase 4)...';

CREATE TABLE [dbo].[RFIAttachments](
    [Id] INT NOT NULL IDENTITY(1,1),
    [RFIId] INT NOT NULL,
    [AttachmentType] NVARCHAR(50) NOT NULL,
    [FileName] NVARCHAR(500) NOT NULL,
    [FileUrl] NVARCHAR(1000) NOT NULL,
    [UploadedBy] NVARCHAR(100) NULL,
    [UploadedDate] DATETIME NULL DEFAULT(GETDATE()),
    [Description] NVARCHAR(500) NULL,
    [SortOrder] INT NULL,
    CONSTRAINT [PK__RFIAttac__3214EC0764D56C1D] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[RFICoReviewers](
    [Id] INT NOT NULL IDENTITY(1,1),
    [RFIId] INT NOT NULL,
    [ReviewerName] NVARCHAR(200) NOT NULL,
    [ReviewerCompany] NVARCHAR(200) NULL,
    CONSTRAINT [PK__RFICoRev__3214EC071CDA6D8F] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[RFIReferences](
    [Id] INT NOT NULL IDENTITY(1,1),
    [RFIId] INT NOT NULL,
    [SheetNumber] NVARCHAR(50) NULL,
    [SheetTitle] NVARCHAR(200) NULL,
    [Addendum] NVARCHAR(50) NULL,
    CONSTRAINT [PK__RFIRefer__3214EC071A406B06] PRIMARY KEY ([Id] ASC)
);
GO

PRINT '  Phase 5 tables created (3 tables).';
PRINT '';
PRINT '  Total: 27 tables created.';
GO

-- =====================================================
-- PHASE 4: ADD FOREIGN KEY CONSTRAINTS
-- =====================================================

PRINT '';
PRINT 'PHASE 4: Adding foreign key constraints...';

-- Users -> Companies
ALTER TABLE [dbo].[Users] WITH CHECK ADD CONSTRAINT [FK_Users_Companies] 
    FOREIGN KEY([CompanyId]) REFERENCES [dbo].[Companies] ([Id]);
GO

-- Projects -> Companies
ALTER TABLE [dbo].[Projects] WITH CHECK ADD CONSTRAINT [FK_Projects_Companies] 
    FOREIGN KEY([CompanyId]) REFERENCES [dbo].[Companies] ([Id]);
GO

-- Projects -> ProjectTypes
ALTER TABLE [dbo].[Projects] WITH CHECK ADD CONSTRAINT [FK_Projects_ProjectTypes] 
    FOREIGN KEY([ProjectTypeId]) REFERENCES [dbo].[ProjectTypes] ([Id]);
GO

-- UserProjects -> Users
ALTER TABLE [dbo].[UserProjects] WITH CHECK ADD CONSTRAINT [FK_UserProjects_Users] 
    FOREIGN KEY([UserId]) REFERENCES [dbo].[Users] ([Id]);
GO

-- UserProjects -> Projects
ALTER TABLE [dbo].[UserProjects] WITH CHECK ADD CONSTRAINT [FK_UserProjects_Projects] 
    FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO

-- ContractSections -> Projects
ALTER TABLE [dbo].[ContractSections] WITH CHECK ADD CONSTRAINT [FK__ContractS__Proje__14270015] 
    FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO

-- Outages -> Projects
ALTER TABLE [dbo].[Outages] WITH CHECK ADD CONSTRAINT [FK_Outages_Project] 
    FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO

-- SubmittalReturnStatus -> Projects
ALTER TABLE [dbo].[SubmittalReturnStatus] WITH CHECK ADD CONSTRAINT [FK_SubmittalReturnStatus_Projects] 
    FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO

-- Groups -> Projects
ALTER TABLE [dbo].[Groups] WITH CHECK ADD CONSTRAINT [FK_Groups_Projects] 
    FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO

-- RFIStatuses -> Projects
ALTER TABLE [dbo].[RFIStatuses] WITH CHECK ADD CONSTRAINT [FK_RFIStatuses_Projects] 
    FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO

-- TaskTypes -> Projects
ALTER TABLE [dbo].[TaskTypes] WITH CHECK ADD CONSTRAINT [FK_TaskTypes_Projects] 
    FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO

-- SubmittalTypes -> Projects
ALTER TABLE [dbo].[SubmittalTypes] WITH CHECK ADD CONSTRAINT [FK_SubmittalTypes_Projects] 
    FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO

-- WBSItems -> ProductTypes
ALTER TABLE [dbo].[WBSItems] WITH CHECK ADD CONSTRAINT [FK_WBSItems_ProductType] 
    FOREIGN KEY([ProductTypeId]) REFERENCES [dbo].[ProductTypes] ([Id]);
GO

-- WBSItems -> WBSItems (self-referencing)
ALTER TABLE [dbo].[WBSItems] WITH CHECK ADD CONSTRAINT [FK_WBSItems_Parent] 
    FOREIGN KEY([ParentId]) REFERENCES [dbo].[WBSItems] ([WBSId]);
GO

-- WBSItems -> Projects
ALTER TABLE [dbo].[WBSItems] WITH CHECK ADD CONSTRAINT [FK_WBSItems_Projects] 
    FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO

-- ProjectTasks -> Projects
ALTER TABLE [dbo].[ProjectTasks] WITH CHECK ADD CONSTRAINT [FK_ProjectTasks_Projects] 
    FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO

-- ProjectTasks -> WBSItems
ALTER TABLE [dbo].[ProjectTasks] WITH CHECK ADD CONSTRAINT [FK_ProjectTasks_WBSItems] 
    FOREIGN KEY([WBSId]) REFERENCES [dbo].[WBSItems] ([WBSId]);
GO

-- ProjectTasks -> TaskTypes
ALTER TABLE [dbo].[ProjectTasks] WITH CHECK ADD CONSTRAINT [FK_ProjectTasks_TaskTypes] 
    FOREIGN KEY([TaskTypeId]) REFERENCES [dbo].[TaskTypes] ([Id]);
GO

-- ProjectTasks -> ProductTypes
ALTER TABLE [dbo].[ProjectTasks] WITH CHECK ADD CONSTRAINT [FK_ProjectTasks_ProductTypes] 
    FOREIGN KEY([ProductTypeId]) REFERENCES [dbo].[ProductTypes] ([Id]);
GO

-- SubmittalItems -> Projects
ALTER TABLE [dbo].[SubmittalItems] WITH CHECK ADD CONSTRAINT [FK_SubmittalItems_Projects] 
    FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO

-- SubmittalItems -> SubmittalStatus
ALTER TABLE [dbo].[SubmittalItems] WITH CHECK ADD CONSTRAINT [FK_SubmittalItems_SubmittalStatus] 
    FOREIGN KEY([SubmittalStatusId]) REFERENCES [dbo].[SubmittalStatus] ([Id]);
GO

-- SubmittalItems -> SubmittalReturnStatus
ALTER TABLE [dbo].[SubmittalItems] WITH CHECK ADD CONSTRAINT [FK_SubmittalItems_SubmittalReturnStatus] 
    FOREIGN KEY([ReturnStatusId]) REFERENCES [dbo].[SubmittalReturnStatus] ([Id]);
GO

-- SubmittalItems -> SubmittalItems (self-referencing)
ALTER TABLE [dbo].[SubmittalItems] WITH CHECK ADD CONSTRAINT [FK_SubmittalItems_OriginalSubmittalItem] 
    FOREIGN KEY([OriginalSubmittalItemId]) REFERENCES [dbo].[SubmittalItems] ([Id]);
GO

-- Documents -> Projects
ALTER TABLE [dbo].[Documents] WITH CHECK ADD CONSTRAINT [FK_Documents_Projects] 
    FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO

-- Documents -> DocumentStatus
ALTER TABLE [dbo].[Documents] WITH CHECK ADD CONSTRAINT [FK_Documents_DocumentStatus] 
    FOREIGN KEY([DocumentStatusId]) REFERENCES [dbo].[DocumentStatus] ([Id]);
GO

-- Documents -> Documents (self-referencing)
ALTER TABLE [dbo].[Documents] WITH CHECK ADD CONSTRAINT [FK_Documents_OriginalDocument] 
    FOREIGN KEY([OriginalDocumentId]) REFERENCES [dbo].[Documents] ([Id]);
GO

-- Documents -> ProjectTasks
ALTER TABLE [dbo].[Documents] WITH CHECK ADD CONSTRAINT [FK_Documents_ProjectTasks] 
    FOREIGN KEY([TaskId]) REFERENCES [dbo].[ProjectTasks] ([Id]);
GO

-- Documents -> Groups
ALTER TABLE [dbo].[Documents] WITH CHECK ADD CONSTRAINT [FK_Documents_Groups] 
    FOREIGN KEY([GroupId]) REFERENCES [dbo].[Groups] ([Id]);
GO

-- RFIs -> Projects
ALTER TABLE [dbo].[RFIs] WITH CHECK ADD CONSTRAINT [FK_RFIs_Projects] 
    FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO

-- RFIs -> ContractSections
ALTER TABLE [dbo].[RFIs] WITH CHECK ADD CONSTRAINT [FK_RFIs_ContractSections] 
    FOREIGN KEY([ContractSectionId]) REFERENCES [dbo].[ContractSections] ([Id]);
GO

-- SubmittalDocuments -> SubmittalItems
ALTER TABLE [dbo].[SubmittalDocuments] WITH CHECK ADD CONSTRAINT [FK_SubmittalDocuments_SubmittalItems] 
    FOREIGN KEY([SubmittalItemId]) REFERENCES [dbo].[SubmittalItems] ([Id]);
GO

-- SubmittalDocuments -> Documents
ALTER TABLE [dbo].[SubmittalDocuments] WITH CHECK ADD CONSTRAINT [FK_SubmittalDocuments_Documents] 
    FOREIGN KEY([DocumentId]) REFERENCES [dbo].[Documents] ([Id]);
GO

-- SubmittalDocuments -> Documents (replaced)
ALTER TABLE [dbo].[SubmittalDocuments] WITH CHECK ADD CONSTRAINT [FK_SubmittalDocuments_ReplacedDocument] 
    FOREIGN KEY([ReplacedDocumentId]) REFERENCES [dbo].[Documents] ([Id]);
GO

-- SubmittalAttachments -> SubmittalItems
ALTER TABLE [dbo].[SubmittalAttachments] WITH CHECK ADD CONSTRAINT [FK__Submittal__Submi__65370702] 
    FOREIGN KEY([SubmittalItemId]) REFERENCES [dbo].[SubmittalItems] ([Id]);
GO

-- RFIAttachments -> RFIs (CASCADE DELETE)
ALTER TABLE [dbo].[RFIAttachments] WITH CHECK ADD CONSTRAINT [FK_RFIAttachments_RFIs] 
    FOREIGN KEY([RFIId]) REFERENCES [dbo].[RFIs] ([Id]) ON DELETE CASCADE;
GO

-- RFICoReviewers -> RFIs (CASCADE DELETE)
ALTER TABLE [dbo].[RFICoReviewers] WITH CHECK ADD CONSTRAINT [FK__RFICoRevi__RFIId__0B91BA14] 
    FOREIGN KEY([RFIId]) REFERENCES [dbo].[RFIs] ([Id]) ON DELETE CASCADE;
GO

-- RFIReferences -> RFIs (CASCADE DELETE)
ALTER TABLE [dbo].[RFIReferences] WITH CHECK ADD CONSTRAINT [FK__RFIRefere__RFIId__0E6E26BF] 
    FOREIGN KEY([RFIId]) REFERENCES [dbo].[RFIs] ([Id]) ON DELETE CASCADE;
GO

PRINT '  36 foreign key constraints added.';
GO

-- =====================================================
-- PHASE 5: CREATE INDEXES
-- =====================================================

PRINT '';
PRINT 'PHASE 5: Creating indexes...';

-- Unique indexes
CREATE UNIQUE NONCLUSTERED INDEX [IX_Companies_CompanyName] ON [dbo].[Companies] ([CompanyName] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ__Document__05E7698A8A025048] ON [dbo].[DocumentStatus] ([StatusName] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ_DocumentTypes_Type] ON [dbo].[DocumentTypes] ([Type] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ_ProductTypes_Code] ON [dbo].[ProductTypes] ([ProductTypeCode] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ_ProductTypes_Name] ON [dbo].[ProductTypes] ([Name] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ__ProjectT__737584F6BC94F790] ON [dbo].[ProjectTypes] ([Name] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ__Statuses__737584F6E64D3E53] ON [dbo].[Statuses] ([Name] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [IX_Users_Username] ON [dbo].[Users] ([Username] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ_Projects_ProjectNumber] ON [dbo].[Projects] ([ProjectNumber] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ_Groups_ProjectId_GroupNumber] ON [dbo].[Groups] ([ProjectId] ASC, [GroupNumber] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ_RFIStatuses_StatusName_ProjectId] ON [dbo].[RFIStatuses] ([StatusName] ASC, [ProjectId] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ_RFIStatuses_Color_ProjectId] ON [dbo].[RFIStatuses] ([Color] ASC, [ProjectId] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ_TaskTypes_ProjectId_Name] ON [dbo].[TaskTypes] ([ProjectId] ASC, [Name] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [IX_UserProjects_UserProject] ON [dbo].[UserProjects] ([UserId] ASC, [ProjectId] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UX_ContractSections_Project_Section_Paragraph] ON [dbo].[ContractSections] ([ProjectId] ASC, [SectionName] ASC, [ParagraphName] ASC) WHERE ([ParagraphName] IS NOT NULL);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ_Outages_ProjectId_OutageNumber] ON [dbo].[Outages] ([ProjectId] ASC, [OutageNumber] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ_WBSItems_ProjectId_WBSNumber] ON [dbo].[WBSItems] ([ProjectId] ASC, [WBSNumber] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ_SubmittalReturnStatus_StatusName_ProjectId] ON [dbo].[SubmittalReturnStatus] ([StatusName] ASC, [ProjectId] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ_Documents_ProjectGroupDocTypeRev] ON [dbo].[Documents] ([ProjectId] ASC, [GroupId] ASC, [DocNumber] ASC, [DocTypeId] ASC, [RevInternal] ASC);
GO
CREATE UNIQUE NONCLUSTERED INDEX [UQ_RFIs_RFINumber_ProjectId] ON [dbo].[RFIs] ([RFINumber] ASC, [ProjectId] ASC);
GO

-- Non-unique indexes (performance)
CREATE NONCLUSTERED INDEX [IX_Projects_CompanyId] ON [dbo].[Projects] ([CompanyId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_Groups_ProjectId] ON [dbo].[Groups] ([ProjectId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_RFIStatuses_ProjectId] ON [dbo].[RFIStatuses] ([ProjectId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_TaskTypes_ProjectId] ON [dbo].[TaskTypes] ([ProjectId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_SubmittalTypes_ProjectId] ON [dbo].[SubmittalTypes] ([ProjectId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_WBSItems_ProjectId] ON [dbo].[WBSItems] ([ProjectId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_ProjectTasks_ProjectId] ON [dbo].[ProjectTasks] ([ProjectId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_ProjectTasks_WBSId] ON [dbo].[ProjectTasks] ([WBSId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_ProjectTasks_TaskTypeId] ON [dbo].[ProjectTasks] ([TaskTypeId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_ProjectTasks_ProductTypeId] ON [dbo].[ProjectTasks] ([ProductTypeId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_SubmittalItems_ProjectId] ON [dbo].[SubmittalItems] ([ProjectId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_SubmittalItems_SubmittalStatusId] ON [dbo].[SubmittalItems] ([SubmittalStatusId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_SubmittalItems_ReturnStatusId] ON [dbo].[SubmittalItems] ([ReturnStatusId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_Documents_ProjectId] ON [dbo].[Documents] ([ProjectId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_Documents_DocumentStatusId] ON [dbo].[Documents] ([DocumentStatusId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_Documents_TaskId] ON [dbo].[Documents] ([TaskId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_Documents_GroupId] ON [dbo].[Documents] ([GroupId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_RFIs_ProjectId] ON [dbo].[RFIs] ([ProjectId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_RFIs_Status] ON [dbo].[RFIs] ([Status] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_RFIs_ContractSectionId] ON [dbo].[RFIs] ([ContractSectionId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_SubmittalDocuments_SubmittalItemId] ON [dbo].[SubmittalDocuments] ([SubmittalItemId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_SubmittalDocuments_DocumentId] ON [dbo].[SubmittalDocuments] ([DocumentId] ASC);
GO
CREATE NONCLUSTERED INDEX [IX_Users_CompanyId] ON [dbo].[Users] ([CompanyId] ASC);
GO

PRINT '  43 indexes created (20 unique + 23 non-unique).';
GO

-- =====================================================
-- RESTORE COMPLETE
-- =====================================================

PRINT '';
PRINT '=====================================================';
PRINT 'RESTORE COMPLETE';
PRINT '=====================================================';
PRINT '  27 tables created';
PRINT '  36 foreign key constraints added';
PRINT '  43 indexes created';
PRINT '';
PRINT 'Database schema has been restored to a clean state.';
PRINT 'To restore data, use one of these methods:';
PRINT '  1. node server/restore-db.js database/backups/<backup-file>.json --force';
PRINT '  2. node server/restore-from-db.js';
PRINT '=====================================================';
GO
