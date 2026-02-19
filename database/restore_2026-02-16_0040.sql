-- =====================================================
-- InteliPlanning Database FULL Restore (Schema + Data)
-- Generated: 2026-02-16 00:40
-- Target: InteliPlanning (Azure SQL / SQL Server)
-- =====================================================
--
-- This file contains the complete database schema AND all data.
-- Running this will DROP all tables and recreate them with data.
--
-- USAGE:
--   SSMS: Open and execute
--   sqlcmd: sqlcmd -S <server> -d InteliPlanning -U <user> -P <pass> -i <this-file>
--   Azure Data Studio: Open and run
--
-- WARNING: This script DROPS all existing tables and data!
-- =====================================================

SET NOCOUNT ON;
SET XACT_ABORT ON;

PRINT '=====================================================';
PRINT 'InteliPlanning Full Database Restore';
PRINT 'Generated: 2026-02-16 00:40';
PRINT 'Starting restore process...';
PRINT '=====================================================';
PRINT '';

-- =====================================================
-- PHASE 1: DROP ALL FOREIGN KEY CONSTRAINTS
-- =====================================================

PRINT 'PHASE 1: Dropping foreign key constraints...';

DECLARE @fksql NVARCHAR(MAX) = N'';
SELECT @fksql += N'ALTER TABLE ' + QUOTENAME(OBJECT_SCHEMA_NAME(parent_object_id))
    + '.' + QUOTENAME(OBJECT_NAME(parent_object_id))
    + ' DROP CONSTRAINT ' + QUOTENAME(name) + ';' + CHAR(13)
FROM sys.foreign_keys
WHERE OBJECT_SCHEMA_NAME(parent_object_id) = 'dbo';
IF LEN(@fksql) > 0 EXEC sp_executesql @fksql;
PRINT '  Foreign key constraints dropped.';
GO

-- =====================================================
-- PHASE 2: DROP ALL TABLES
-- =====================================================

PRINT '';
PRINT 'PHASE 2: Dropping existing tables...';

IF OBJECT_ID('dbo.RFIReferences', 'U') IS NOT NULL DROP TABLE dbo.[RFIReferences];
IF OBJECT_ID('dbo.RFICoReviewers', 'U') IS NOT NULL DROP TABLE dbo.[RFICoReviewers];
IF OBJECT_ID('dbo.RFIAttachments', 'U') IS NOT NULL DROP TABLE dbo.[RFIAttachments];
IF OBJECT_ID('dbo.SubmittalAttachments', 'U') IS NOT NULL DROP TABLE dbo.[SubmittalAttachments];
IF OBJECT_ID('dbo.SubmittalDocuments', 'U') IS NOT NULL DROP TABLE dbo.[SubmittalDocuments];
IF OBJECT_ID('dbo.RFIs', 'U') IS NOT NULL DROP TABLE dbo.[RFIs];
IF OBJECT_ID('dbo.Documents', 'U') IS NOT NULL DROP TABLE dbo.[Documents];
IF OBJECT_ID('dbo.SubmittalItems', 'U') IS NOT NULL DROP TABLE dbo.[SubmittalItems];
IF OBJECT_ID('dbo.ProjectTasks', 'U') IS NOT NULL DROP TABLE dbo.[ProjectTasks];
IF OBJECT_ID('dbo.WBSItems', 'U') IS NOT NULL DROP TABLE dbo.[WBSItems];
IF OBJECT_ID('dbo.SubmittalReturnStatus', 'U') IS NOT NULL DROP TABLE dbo.[SubmittalReturnStatus];
IF OBJECT_ID('dbo.Outages', 'U') IS NOT NULL DROP TABLE dbo.[Outages];
IF OBJECT_ID('dbo.ContractSections', 'U') IS NOT NULL DROP TABLE dbo.[ContractSections];
IF OBJECT_ID('dbo.UserProjects', 'U') IS NOT NULL DROP TABLE dbo.[UserProjects];
IF OBJECT_ID('dbo.SubmittalTypes', 'U') IS NOT NULL DROP TABLE dbo.[SubmittalTypes];
IF OBJECT_ID('dbo.TaskTypes', 'U') IS NOT NULL DROP TABLE dbo.[TaskTypes];
IF OBJECT_ID('dbo.RFIStatuses', 'U') IS NOT NULL DROP TABLE dbo.[RFIStatuses];
IF OBJECT_ID('dbo.Groups', 'U') IS NOT NULL DROP TABLE dbo.[Groups];
IF OBJECT_ID('dbo.Projects', 'U') IS NOT NULL DROP TABLE dbo.[Projects];
IF OBJECT_ID('dbo.Users', 'U') IS NOT NULL DROP TABLE dbo.[Users];
IF OBJECT_ID('dbo.SubmittalStatus', 'U') IS NOT NULL DROP TABLE dbo.[SubmittalStatus];
IF OBJECT_ID('dbo.Statuses', 'U') IS NOT NULL DROP TABLE dbo.[Statuses];
IF OBJECT_ID('dbo.ProjectTypes', 'U') IS NOT NULL DROP TABLE dbo.[ProjectTypes];
IF OBJECT_ID('dbo.ProductTypes', 'U') IS NOT NULL DROP TABLE dbo.[ProductTypes];
IF OBJECT_ID('dbo.DocumentTypes', 'U') IS NOT NULL DROP TABLE dbo.[DocumentTypes];
IF OBJECT_ID('dbo.DocumentStatus', 'U') IS NOT NULL DROP TABLE dbo.[DocumentStatus];
IF OBJECT_ID('dbo.Companies', 'U') IS NOT NULL DROP TABLE dbo.[Companies];
PRINT '  All tables dropped.';
GO

-- =====================================================
-- PHASE 3: CREATE TABLES
-- =====================================================

PRINT '';
PRINT 'PHASE 3: Creating tables...';

-- =====================================================
-- InteliPlanning Database Schema for Azure SQL
-- Generated from local RECALCATTI SQL Server
-- =====================================================

-- =====================================================
-- PHASE 1: Tables with NO foreign key dependencies
-- =====================================================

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
    [CreatedDate] DATETIME NOT NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NOT NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME2(7) NOT NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME2(7) NOT NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NULL DEFAULT(getdate()),
    CONSTRAINT [PK__ProductT__3214EC072AD61B25] PRIMARY KEY ([Id] ASC)
);
GO

CREATE TABLE [dbo].[ProjectTypes](
    [Id] INT NOT NULL IDENTITY(1,1),
    [Name] NVARCHAR(100) NOT NULL,
    [Status] NVARCHAR(50) NOT NULL DEFAULT('Active'),
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NULL DEFAULT(getdate()),
    [Color] NVARCHAR(20) NULL,
    [State] NVARCHAR(50) NOT NULL DEFAULT('Active'),
    CONSTRAINT [PK__Submitta__3214EC07F2AAA397] PRIMARY KEY ([Id] ASC)
);
GO

-- =====================================================
-- PHASE 2: Tables with FK to Phase 1 tables
-- =====================================================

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
    [CreatedDate] DATETIME NOT NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NOT NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NOT NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NOT NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME2(7) NOT NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME2(7) NOT NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NOT NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NOT NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NULL DEFAULT(getdate()),
    CONSTRAINT [PK__Submitta__3214EC0705EFF8DA] PRIMARY KEY ([Id] ASC)
);
GO

-- =====================================================
-- PHASE 3: Tables with FK to Phase 2 tables
-- =====================================================

CREATE TABLE [dbo].[UserProjects](
    [Id] INT NOT NULL IDENTITY(1,1),
    [UserId] INT NOT NULL,
    [ProjectId] INT NOT NULL,
    [CreatedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME NOT NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NOT NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NOT NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NOT NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NOT NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NULL DEFAULT(getdate()),
    [ReleaseDocLink] NVARCHAR(500) NULL,
    [DocumentStatusId] INT NULL,
    [OriginalDocumentId] INT NULL,
    [TaskId] INT NULL,
    [HoursOverridden] BIT NOT NULL DEFAULT((0)),
    [GroupId] INT NULL,
    CONSTRAINT [PK__Document__3214EC07753A6813] PRIMARY KEY ([Id] ASC)
);
GO

-- =====================================================
-- PHASE 4: Tables with FK to Phase 3 tables
-- =====================================================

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
    [CreatedDate] DATETIME NULL DEFAULT(getdate()),
    [ModifiedDate] DATETIME NULL DEFAULT(getdate()),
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
    [AddedDate] DATETIME NULL DEFAULT(getdate()),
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
    [CreatedDate] DATETIME NULL DEFAULT(getdate()),
    CONSTRAINT [PK__Submitta__3214EC0773AD5D2F] PRIMARY KEY ([Id] ASC)
);
GO

-- =====================================================
-- PHASE 5: Tables with FK to Phase 4 tables
-- =====================================================

CREATE TABLE [dbo].[RFIAttachments](
    [Id] INT NOT NULL IDENTITY(1,1),
    [RFIId] INT NOT NULL,
    [AttachmentType] NVARCHAR(50) NOT NULL,
    [FileName] NVARCHAR(500) NOT NULL,
    [FileUrl] NVARCHAR(1000) NOT NULL,
    [UploadedBy] NVARCHAR(100) NULL,
    [UploadedDate] DATETIME NULL DEFAULT(getdate()),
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

-- =====================================================
-- FOREIGN KEYS
-- =====================================================

ALTER TABLE [dbo].[Users] WITH CHECK ADD CONSTRAINT [FK_Users_Companies] FOREIGN KEY([CompanyId]) REFERENCES [dbo].[Companies] ([Id]);
GO
ALTER TABLE [dbo].[Projects] WITH CHECK ADD CONSTRAINT [FK_Projects_Companies] FOREIGN KEY([CompanyId]) REFERENCES [dbo].[Companies] ([Id]);
GO
ALTER TABLE [dbo].[UserProjects] WITH CHECK ADD CONSTRAINT [FK_UserProjects_Users] FOREIGN KEY([UserId]) REFERENCES [dbo].[Users] ([Id]);
GO
ALTER TABLE [dbo].[UserProjects] WITH CHECK ADD CONSTRAINT [FK_UserProjects_Projects] FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO
ALTER TABLE [dbo].[ContractSections] WITH CHECK ADD CONSTRAINT [FK__ContractS__Proje__14270015] FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO
ALTER TABLE [dbo].[Outages] WITH CHECK ADD CONSTRAINT [FK_Outages_Project] FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO
ALTER TABLE [dbo].[SubmittalReturnStatus] WITH CHECK ADD CONSTRAINT [FK_SubmittalReturnStatus_Projects] FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO
ALTER TABLE [dbo].[WBSItems] WITH CHECK ADD CONSTRAINT [FK_WBSItems_ProductType] FOREIGN KEY([ProductTypeId]) REFERENCES [dbo].[ProductTypes] ([Id]);
GO
ALTER TABLE [dbo].[WBSItems] WITH CHECK ADD CONSTRAINT [FK_WBSItems_Parent] FOREIGN KEY([ParentId]) REFERENCES [dbo].[WBSItems] ([WBSId]);
GO
ALTER TABLE [dbo].[RFIs] WITH CHECK ADD CONSTRAINT [FK_RFIs_ContractSections] FOREIGN KEY([ContractSectionId]) REFERENCES [dbo].[ContractSections] ([Id]);
GO
ALTER TABLE [dbo].[RFIAttachments] WITH CHECK ADD CONSTRAINT [FK_RFIAttachments_RFIs] FOREIGN KEY([RFIId]) REFERENCES [dbo].[RFIs] ([Id]) ON DELETE CASCADE;
GO
ALTER TABLE [dbo].[RFICoReviewers] WITH CHECK ADD CONSTRAINT [FK__RFICoRevi__RFIId__0B91BA14] FOREIGN KEY([RFIId]) REFERENCES [dbo].[RFIs] ([Id]) ON DELETE CASCADE;
GO
ALTER TABLE [dbo].[RFIReferences] WITH CHECK ADD CONSTRAINT [FK__RFIRefere__RFIId__0E6E26BF] FOREIGN KEY([RFIId]) REFERENCES [dbo].[RFIs] ([Id]) ON DELETE CASCADE;
GO
ALTER TABLE [dbo].[SubmittalAttachments] WITH CHECK ADD CONSTRAINT [FK__Submittal__Submi__65370702] FOREIGN KEY([SubmittalItemId]) REFERENCES [dbo].[SubmittalItems] ([Id]);
GO
ALTER TABLE [dbo].[Projects] WITH CHECK ADD CONSTRAINT [FK_Projects_ProjectTypes] FOREIGN KEY([ProjectTypeId]) REFERENCES [dbo].[ProjectTypes] ([Id]);
GO
ALTER TABLE [dbo].[Groups] WITH CHECK ADD CONSTRAINT [FK_Groups_Projects] FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO
ALTER TABLE [dbo].[RFIStatuses] WITH CHECK ADD CONSTRAINT [FK_RFIStatuses_Projects] FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO
ALTER TABLE [dbo].[TaskTypes] WITH CHECK ADD CONSTRAINT [FK_TaskTypes_Projects] FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO
ALTER TABLE [dbo].[SubmittalTypes] WITH CHECK ADD CONSTRAINT [FK_SubmittalTypes_Projects] FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO
ALTER TABLE [dbo].[WBSItems] WITH CHECK ADD CONSTRAINT [FK_WBSItems_Projects] FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO
ALTER TABLE [dbo].[ProjectTasks] WITH CHECK ADD CONSTRAINT [FK_ProjectTasks_Projects] FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO
ALTER TABLE [dbo].[ProjectTasks] WITH CHECK ADD CONSTRAINT [FK_ProjectTasks_WBSItems] FOREIGN KEY([WBSId]) REFERENCES [dbo].[WBSItems] ([WBSId]);
GO
ALTER TABLE [dbo].[ProjectTasks] WITH CHECK ADD CONSTRAINT [FK_ProjectTasks_TaskTypes] FOREIGN KEY([TaskTypeId]) REFERENCES [dbo].[TaskTypes] ([Id]);
GO
ALTER TABLE [dbo].[ProjectTasks] WITH CHECK ADD CONSTRAINT [FK_ProjectTasks_ProductTypes] FOREIGN KEY([ProductTypeId]) REFERENCES [dbo].[ProductTypes] ([Id]);
GO
ALTER TABLE [dbo].[SubmittalItems] WITH CHECK ADD CONSTRAINT [FK_SubmittalItems_Projects] FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO
ALTER TABLE [dbo].[SubmittalItems] WITH CHECK ADD CONSTRAINT [FK_SubmittalItems_SubmittalStatus] FOREIGN KEY([SubmittalStatusId]) REFERENCES [dbo].[SubmittalStatus] ([Id]);
GO
ALTER TABLE [dbo].[SubmittalItems] WITH CHECK ADD CONSTRAINT [FK_SubmittalItems_SubmittalReturnStatus] FOREIGN KEY([ReturnStatusId]) REFERENCES [dbo].[SubmittalReturnStatus] ([Id]);
GO
ALTER TABLE [dbo].[SubmittalItems] WITH CHECK ADD CONSTRAINT [FK_SubmittalItems_OriginalSubmittalItem] FOREIGN KEY([OriginalSubmittalItemId]) REFERENCES [dbo].[SubmittalItems] ([Id]);
GO
ALTER TABLE [dbo].[Documents] WITH CHECK ADD CONSTRAINT [FK_Documents_Projects] FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO
ALTER TABLE [dbo].[Documents] WITH CHECK ADD CONSTRAINT [FK_Documents_DocumentStatus] FOREIGN KEY([DocumentStatusId]) REFERENCES [dbo].[DocumentStatus] ([Id]);
GO
ALTER TABLE [dbo].[Documents] WITH CHECK ADD CONSTRAINT [FK_Documents_OriginalDocument] FOREIGN KEY([OriginalDocumentId]) REFERENCES [dbo].[Documents] ([Id]);
GO
ALTER TABLE [dbo].[Documents] WITH CHECK ADD CONSTRAINT [FK_Documents_ProjectTasks] FOREIGN KEY([TaskId]) REFERENCES [dbo].[ProjectTasks] ([Id]);
GO
ALTER TABLE [dbo].[Documents] WITH CHECK ADD CONSTRAINT [FK_Documents_Groups] FOREIGN KEY([GroupId]) REFERENCES [dbo].[Groups] ([Id]);
GO
ALTER TABLE [dbo].[RFIs] WITH CHECK ADD CONSTRAINT [FK_RFIs_Projects] FOREIGN KEY([ProjectId]) REFERENCES [dbo].[Projects] ([Id]);
GO
ALTER TABLE [dbo].[SubmittalDocuments] WITH CHECK ADD CONSTRAINT [FK_SubmittalDocuments_SubmittalItems] FOREIGN KEY([SubmittalItemId]) REFERENCES [dbo].[SubmittalItems] ([Id]);
GO
ALTER TABLE [dbo].[SubmittalDocuments] WITH CHECK ADD CONSTRAINT [FK_SubmittalDocuments_Documents] FOREIGN KEY([DocumentId]) REFERENCES [dbo].[Documents] ([Id]);
GO
ALTER TABLE [dbo].[SubmittalDocuments] WITH CHECK ADD CONSTRAINT [FK_SubmittalDocuments_ReplacedDocument] FOREIGN KEY([ReplacedDocumentId]) REFERENCES [dbo].[Documents] ([Id]);
GO

-- =====================================================
-- INDEXES
-- =====================================================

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
CREATE NONCLUSTERED INDEX [IX_Projects_CompanyId] ON [dbo].[Projects] ([CompanyId] ASC);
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

PRINT 'Schema deployment complete - 27 tables created successfully.';
GO


-- =====================================================
-- PHASE 4: INSERT DATA
-- =====================================================

PRINT '';
PRINT 'PHASE 4: Inserting data...';

-- -------------------------------------------------
-- Companies (3 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[Companies] ON;
GO
INSERT INTO dbo.[Companies] ([Id], [CompanyName], [CompanyCode], [Address], [City], [State], [ZipCode], [Country], [Phone], [Email], [Website], [IsActive], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (1, N'InteliPlanning Corp', N'INTL', N'123 Main St', N'Houston', N'TX', N'77001', N'USA', N'713-555-0100', N'info@inteliplanning.com', N'https://inteliplanning.com', 1, N'system', N'system', '2026-02-16 03:15:55.633', '2026-02-16 03:15:55.633');
INSERT INTO dbo.[Companies] ([Id], [CompanyName], [CompanyCode], [Address], [City], [State], [ZipCode], [Country], [Phone], [Email], [Website], [IsActive], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (2, N'Acme Engineering', N'ACME', N'456 Industrial Blvd', N'Dallas', N'TX', N'75201', N'USA', N'214-555-0200', N'info@acme-eng.com', NULL, 1, N'system', N'system', '2026-02-16 03:15:55.660', '2026-02-16 03:15:55.660');
INSERT INTO dbo.[Companies] ([Id], [CompanyName], [CompanyCode], [Address], [City], [State], [ZipCode], [Country], [Phone], [Email], [Website], [IsActive], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (3, N'Global Industries', N'GLOB', N'789 Commerce Dr', N'Chicago', N'IL', N'60601', N'USA', N'312-555-0300', N'contact@globalind.com', NULL, 1, N'system', N'system', '2026-02-16 03:15:55.663', '2026-02-16 03:15:55.663');
DECLARE @max_Companies INT;
SELECT @max_Companies = MAX([Id]) FROM dbo.[Companies];
IF @max_Companies IS NOT NULL
  DBCC CHECKIDENT('dbo.Companies', RESEED, @max_Companies);
SET IDENTITY_INSERT dbo.[Companies] OFF;
GO
PRINT '  Companies: 3 rows inserted';
GO

-- -------------------------------------------------
-- DocumentStatus (5 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[DocumentStatus] ON;
GO
INSERT INTO dbo.[DocumentStatus] ([Id], [StatusName], [Description], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [State], [Icon]) VALUES (1, N'In Progress', N'Superseded by a newer revision', N'#FF0000', N'system', N'admin@intelireviews.com', '2026-02-16 03:04:50.227', '2026-02-16 05:00:42.240', N'Active', N'draft');
INSERT INTO dbo.[DocumentStatus] ([Id], [StatusName], [Description], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [State], [Icon]) VALUES (2, N'Released', N'Document in work', N'#00FF00', N'admin@intelireviews.com', N'admin@intelireviews.com', '2026-02-16 04:29:19.563', '2026-02-16 04:39:56.300', N'Active', N'check');
INSERT INTO dbo.[DocumentStatus] ([Id], [StatusName], [Description], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [State], [Icon]) VALUES (3, N'in Revision', N'Document has been released', N'#FFFF00', N'admin@intelireviews.com', N'admin@intelireviews.com', '2026-02-16 04:35:01.457', '2026-02-16 04:40:40.030', N'Active', N'draft');
INSERT INTO dbo.[DocumentStatus] ([Id], [StatusName], [Description], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [State], [Icon]) VALUES (4, N'Cancelled', N'Document is in revision', N'#C0C0C0', N'admin@intelireviews.com', N'admin@intelireviews.com', '2026-02-16 04:36:15.217', '2026-02-16 04:40:16.853', N'Active', N'draft');
INSERT INTO dbo.[DocumentStatus] ([Id], [StatusName], [Description], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [State], [Icon]) VALUES (5, N'Obsolete', N'Document is obsolete', N'#808080', N'admin@intelireviews.com', N'admin@intelireviews.com', '2026-02-16 04:39:13.380', '2026-02-16 04:40:56.583', N'Active', N'draft');
DECLARE @max_DocumentStatus INT;
SELECT @max_DocumentStatus = MAX([Id]) FROM dbo.[DocumentStatus];
IF @max_DocumentStatus IS NOT NULL
  DBCC CHECKIDENT('dbo.DocumentStatus', RESEED, @max_DocumentStatus);
SET IDENTITY_INSERT dbo.[DocumentStatus] OFF;
GO
PRINT '  DocumentStatus: 5 rows inserted';
GO

-- -------------------------------------------------
-- DocumentTypes (10 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[DocumentTypes] ON;
GO
INSERT INTO dbo.[DocumentTypes] ([Id], [Type], [TypeDescription], [ADMSType], [ADMSTypeDescription], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (1, N'DRW', N'Drawing', N'DRW', N'Drawing', N'Active', N'system', N'system', '2026-02-16 03:15:56.436', '2026-02-16 03:15:56.436');
INSERT INTO dbo.[DocumentTypes] ([Id], [Type], [TypeDescription], [ADMSType], [ADMSTypeDescription], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (2, N'SPE', N'Specification', N'SPE', N'Specification', N'Active', N'system', N'system', '2026-02-16 03:15:56.440', '2026-02-16 03:15:56.440');
INSERT INTO dbo.[DocumentTypes] ([Id], [Type], [TypeDescription], [ADMSType], [ADMSTypeDescription], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (3, N'REP', N'Report', N'REP', N'Report', N'Active', N'system', N'system', '2026-02-16 03:15:56.440', '2026-02-16 03:15:56.440');
INSERT INTO dbo.[DocumentTypes] ([Id], [Type], [TypeDescription], [ADMSType], [ADMSTypeDescription], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (4, N'CAL', N'Calculation', N'CAL', N'Calculation', N'Active', N'system', N'system', '2026-02-16 03:15:56.446', '2026-02-16 03:15:56.446');
INSERT INTO dbo.[DocumentTypes] ([Id], [Type], [TypeDescription], [ADMSType], [ADMSTypeDescription], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (5, N'MAN', N'Manual', N'MAN', N'Manual', N'Active', N'system', N'system', '2026-02-16 03:15:56.450', '2026-02-16 03:15:56.450');
INSERT INTO dbo.[DocumentTypes] ([Id], [Type], [TypeDescription], [ADMSType], [ADMSTypeDescription], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (6, N'COR', N'Correspondence', N'COR', N'Correspondence', N'Active', N'system', N'system', '2026-02-16 03:15:56.450', '2026-02-16 03:15:56.450');
INSERT INTO dbo.[DocumentTypes] ([Id], [Type], [TypeDescription], [ADMSType], [ADMSTypeDescription], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (7, N'PLN', N'Plan', N'PLN', N'Plan', N'Active', N'system', N'system', '2026-02-16 03:15:56.456', '2026-02-16 03:15:56.456');
INSERT INTO dbo.[DocumentTypes] ([Id], [Type], [TypeDescription], [ADMSType], [ADMSTypeDescription], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (8, N'SCH', N'Schedule', N'SCH', N'Schedule', N'Active', N'system', N'system', '2026-02-16 03:15:56.460', '2026-02-16 03:15:56.460');
INSERT INTO dbo.[DocumentTypes] ([Id], [Type], [TypeDescription], [ADMSType], [ADMSTypeDescription], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (9, N'PRO', N'Procedure', N'PRO', N'Procedure', N'Active', N'system', N'system', '2026-02-16 03:15:56.463', '2026-02-16 03:15:56.463');
INSERT INTO dbo.[DocumentTypes] ([Id], [Type], [TypeDescription], [ADMSType], [ADMSTypeDescription], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (10, N'DAT', N'Data Sheet', N'DAT', N'Data Sheet', N'Active', N'system', N'system', '2026-02-16 03:15:56.466', '2026-02-16 03:15:56.466');
DECLARE @max_DocumentTypes INT;
SELECT @max_DocumentTypes = MAX([Id]) FROM dbo.[DocumentTypes];
IF @max_DocumentTypes IS NOT NULL
  DBCC CHECKIDENT('dbo.DocumentTypes', RESEED, @max_DocumentTypes);
SET IDENTITY_INSERT dbo.[DocumentTypes] OFF;
GO
PRINT '  DocumentTypes: 10 rows inserted';
GO

-- -------------------------------------------------
-- ProductTypes (1 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[ProductTypes] ON;
GO
INSERT INTO dbo.[ProductTypes] ([Id], [ProductTypeCode], [Name], [WBSNumber], [Status], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (1, N'GEN0', N'General', N'00-000', N'Active', N'system', N'system', '2026-02-16 03:04:50.097', '2026-02-16 03:04:50.097');
DECLARE @max_ProductTypes INT;
SELECT @max_ProductTypes = MAX([Id]) FROM dbo.[ProductTypes];
IF @max_ProductTypes IS NOT NULL
  DBCC CHECKIDENT('dbo.ProductTypes', RESEED, @max_ProductTypes);
SET IDENTITY_INSERT dbo.[ProductTypes] OFF;
GO
PRINT '  ProductTypes: 1 rows inserted';
GO

-- -------------------------------------------------
-- ProjectTypes (4 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[ProjectTypes] ON;
GO
INSERT INTO dbo.[ProjectTypes] ([Id], [Name], [Status], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (1, N'Construction', N'Active', N'system', N'system', '2026-02-16 03:15:55.900', '2026-02-16 03:15:55.900');
INSERT INTO dbo.[ProjectTypes] ([Id], [Name], [Status], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (2, N'Engineering', N'Active', N'system', N'system', '2026-02-16 03:15:55.903', '2026-02-16 03:15:55.903');
INSERT INTO dbo.[ProjectTypes] ([Id], [Name], [Status], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (3, N'Maintenance', N'Active', N'system', N'system', '2026-02-16 03:15:55.907', '2026-02-16 03:15:55.907');
INSERT INTO dbo.[ProjectTypes] ([Id], [Name], [Status], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (4, N'Renovation', N'Active', N'system', N'system', '2026-02-16 03:15:55.913', '2026-02-16 03:15:55.913');
DECLARE @max_ProjectTypes INT;
SELECT @max_ProjectTypes = MAX([Id]) FROM dbo.[ProjectTypes];
IF @max_ProjectTypes IS NOT NULL
  DBCC CHECKIDENT('dbo.ProjectTypes', RESEED, @max_ProjectTypes);
SET IDENTITY_INSERT dbo.[ProjectTypes] OFF;
GO
PRINT '  ProjectTypes: 4 rows inserted';
GO

-- -------------------------------------------------
-- Statuses (5 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[Statuses] ON;
GO
INSERT INTO dbo.[Statuses] ([Id], [Name]) VALUES (1, N'Active');
INSERT INTO dbo.[Statuses] ([Id], [Name]) VALUES (5, N'Cancelled');
INSERT INTO dbo.[Statuses] ([Id], [Name]) VALUES (3, N'Completed');
INSERT INTO dbo.[Statuses] ([Id], [Name]) VALUES (2, N'Inactive');
INSERT INTO dbo.[Statuses] ([Id], [Name]) VALUES (4, N'On Hold');
DECLARE @max_Statuses INT;
SELECT @max_Statuses = MAX([Id]) FROM dbo.[Statuses];
IF @max_Statuses IS NOT NULL
  DBCC CHECKIDENT('dbo.Statuses', RESEED, @max_Statuses);
SET IDENTITY_INSERT dbo.[Statuses] OFF;
GO
PRINT '  Statuses: 5 rows inserted';
GO

-- -------------------------------------------------
-- SubmittalStatus (4 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[SubmittalStatus] ON;
GO
INSERT INTO dbo.[SubmittalStatus] ([Id], [StatusName], [Description], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [Color], [State], [Icon]) VALUES (1, N'Pending', N'Submittal has been released', N'system', N'admin@intelireviews.com', '2026-02-16 03:04:50.310', '2026-02-16 04:57:49.947', N'#FF0000', N'Active', N'warning');
INSERT INTO dbo.[SubmittalStatus] ([Id], [StatusName], [Description], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [Color], [State], [Icon]) VALUES (3, N'Released', N'Submittal has been transmitted', N'system', N'admin@intelireviews.com', '2026-02-16 03:04:50.333', '2026-02-16 04:58:01.393', N'#00FFFF', N'Active', N'clock');
INSERT INTO dbo.[SubmittalStatus] ([Id], [StatusName], [Description], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [Color], [State], [Icon]) VALUES (4, N'Transmitted', N'Submittal is pending action', N'system', N'admin@intelireviews.com', '2026-02-16 03:04:50.343', '2026-02-16 04:58:24.950', N'#00FF00', N'Active', N'check');
INSERT INTO dbo.[SubmittalStatus] ([Id], [StatusName], [Description], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [Color], [State], [Icon]) VALUES (5, N'Obsolete', N'Submittal is no longer applicable', N'system', N'admin@intelireviews.com', '2026-02-16 03:04:50.350', '2026-02-16 04:58:07.090', N'#808080', N'Active', N'error');
DECLARE @max_SubmittalStatus INT;
SELECT @max_SubmittalStatus = MAX([Id]) FROM dbo.[SubmittalStatus];
IF @max_SubmittalStatus IS NOT NULL
  DBCC CHECKIDENT('dbo.SubmittalStatus', RESEED, @max_SubmittalStatus);
SET IDENTITY_INSERT dbo.[SubmittalStatus] OFF;
GO
PRINT '  SubmittalStatus: 4 rows inserted';
GO

-- -------------------------------------------------
-- Projects (2 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[Projects] ON;
GO
INSERT INTO dbo.[Projects] ([Id], [ProjectNumber], [Plant], [Engineer], [Customer], [State], [Manager], [ContractNumber], [ResubmittalTime], [ReviewTime], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectTypeId], [CompanyId], [DocumentNumberPrefix]) VALUES (1, N'PRJ-001', N'Sample Plant', N'John Engineer', N'Sample Customer', N'Active', N'Jane Manager', N'CTR-2025-001', 14, 21, N'system', N'system', '2026-02-16 03:15:57.173', '2026-02-16 03:15:57.173', 1, 1, N'SP');
INSERT INTO dbo.[Projects] ([Id], [ProjectNumber], [Plant], [Engineer], [Customer], [State], [Manager], [ContractNumber], [ResubmittalTime], [ReviewTime], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectTypeId], [CompanyId], [DocumentNumberPrefix]) VALUES (2, N'C-49-840029-001', N'Camino', N'Test', N'USACE', N'Active', N'Test', N'C-49', 14, 21, N'system', N'system', '2026-02-16 03:38:12.797', '2026-02-16 03:38:12.797', NULL, 1, N'CAM');
DECLARE @max_Projects INT;
SELECT @max_Projects = MAX([Id]) FROM dbo.[Projects];
IF @max_Projects IS NOT NULL
  DBCC CHECKIDENT('dbo.Projects', RESEED, @max_Projects);
SET IDENTITY_INSERT dbo.[Projects] OFF;
GO
PRINT '  Projects: 2 rows inserted';
GO

-- -------------------------------------------------
-- Groups (1 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[Groups] ON;
GO
INSERT INTO dbo.[Groups] ([Id], [GroupNumber], [Description], [Status], [CreatedDate], [ModifiedDate], [CreatedBy], [ModifiedBy], [ProjectId]) VALUES (1, N'15200', N'Runner', N'Active', '2026-02-16 03:32:27.986', '2026-02-16 03:32:27.986', N'system', N'system', 1);
DECLARE @max_Groups INT;
SELECT @max_Groups = MAX([Id]) FROM dbo.[Groups];
IF @max_Groups IS NOT NULL
  DBCC CHECKIDENT('dbo.Groups', RESEED, @max_Groups);
SET IDENTITY_INSERT dbo.[Groups] OFF;
GO
PRINT '  Groups: 1 rows inserted';
GO

-- -------------------------------------------------
-- RFIStatuses (8 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[RFIStatuses] ON;
GO
INSERT INTO dbo.[RFIStatuses] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Icon], [State]) VALUES (1, N'Draft', NULL, 1, N'#FFFF00', N'system', N'system', '2026-02-16 03:38:13.630', '2026-02-16 03:38:13.630', 1, N'draft', N'Active');
INSERT INTO dbo.[RFIStatuses] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Icon], [State]) VALUES (2, N'Waiting for Submission', NULL, 2, N'#00FFFF', N'system', N'system', '2026-02-16 03:38:13.713', '2026-02-16 03:38:13.713', 1, N'waiting', N'Active');
INSERT INTO dbo.[RFIStatuses] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Icon], [State]) VALUES (3, N'Under Review', NULL, 3, N'#FF0000', N'system', N'system', '2026-02-16 03:38:13.810', '2026-02-16 03:38:13.810', 1, N'review', N'Active');
INSERT INTO dbo.[RFIStatuses] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Icon], [State]) VALUES (4, N'Closed', NULL, 4, N'#80FF80', N'system', N'system', '2026-02-16 03:38:13.897', '2026-02-16 03:38:13.897', 1, N'check', N'Active');
INSERT INTO dbo.[RFIStatuses] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Icon], [State]) VALUES (5, N'Draft', NULL, 1, N'#FFFF00', N'system', N'system', '2026-02-16 03:38:13.980', '2026-02-16 03:38:13.980', 2, N'draft', N'Active');
INSERT INTO dbo.[RFIStatuses] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Icon], [State]) VALUES (6, N'Waiting for Submission', NULL, 2, N'#00FFFF', N'system', N'system', '2026-02-16 03:38:14.067', '2026-02-16 03:38:14.067', 2, N'waiting', N'Active');
INSERT INTO dbo.[RFIStatuses] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Icon], [State]) VALUES (7, N'Under Review', NULL, 3, N'#FF0000', N'system', N'system', '2026-02-16 03:38:14.153', '2026-02-16 03:38:14.153', 2, N'review', N'Active');
INSERT INTO dbo.[RFIStatuses] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Icon], [State]) VALUES (8, N'Closed', NULL, 4, N'#80FF80', N'system', N'system', '2026-02-16 03:38:14.237', '2026-02-16 03:38:14.237', 2, N'check', N'Active');
DECLARE @max_RFIStatuses INT;
SELECT @max_RFIStatuses = MAX([Id]) FROM dbo.[RFIStatuses];
IF @max_RFIStatuses IS NOT NULL
  DBCC CHECKIDENT('dbo.RFIStatuses', RESEED, @max_RFIStatuses);
SET IDENTITY_INSERT dbo.[RFIStatuses] OFF;
GO
PRINT '  RFIStatuses: 8 rows inserted';
GO

-- -------------------------------------------------
-- TaskTypes (20 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[TaskTypes] ON;
GO
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (1, N'Shop Support', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:26.117', '2026-02-16 03:32:26.117', N'No', 0, 1);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (2, N'Site Support', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:26.200', '2026-02-16 03:32:26.200', N'No', 0, 1);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (3, N'Site Visits', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:26.287', '2026-02-16 03:32:26.287', N'No', 0, 1);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (4, N'Shop Visits', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:26.370', '2026-02-16 03:32:26.370', N'No', 0, 1);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (5, N'NCRs', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:26.470', '2026-02-16 03:32:26.470', N'No', 0, 1);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (6, N'As-built', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:26.553', '2026-02-16 03:32:26.553', N'Yes', 0, 1);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (7, N'O&M Manuals', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:26.637', '2026-02-16 03:32:26.637', N'Yes', 1, 1);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (8, N'Calculation', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:26.720', '2026-02-16 03:32:26.720', N'Yes', 1, 1);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (9, N'Design', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:26.803', '2026-02-16 03:32:26.803', N'Yes', 1, 1);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (10, N'Disposition Reports', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:26.890', '2026-02-16 03:32:26.890', N'Yes', 1, 1);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (11, N'Shop Support', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:26.977', '2026-02-16 03:32:26.977', N'No', 0, 2);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (12, N'Site Support', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:27.060', '2026-02-16 03:32:27.060', N'No', 0, 2);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (13, N'Site Visits', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:27.147', '2026-02-16 03:32:27.147', N'No', 0, 2);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (14, N'Shop Visits', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:27.230', '2026-02-16 03:32:27.230', N'No', 0, 2);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (15, N'NCRs', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:27.313', '2026-02-16 03:32:27.313', N'No', 0, 2);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (16, N'As-built', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:27.400', '2026-02-16 03:32:27.400', N'Yes', 0, 2);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (17, N'O&M Manuals', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:27.483', '2026-02-16 03:32:27.483', N'Yes', 1, 2);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (18, N'Calculation', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:27.567', '2026-02-16 03:32:27.567', N'Yes', 1, 2);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (19, N'Design', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:27.650', '2026-02-16 03:32:27.650', N'Yes', 1, 2);
INSERT INTO dbo.[TaskTypes] ([Id], [Name], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [KPIRelevance], [DocumentLinkable], [ProjectId]) VALUES (20, N'Disposition Reports', NULL, N'Active', N'system', N'system', '2026-02-16 03:32:27.740', '2026-02-16 03:32:27.740', N'Yes', 1, 2);
DECLARE @max_TaskTypes INT;
SELECT @max_TaskTypes = MAX([Id]) FROM dbo.[TaskTypes];
IF @max_TaskTypes IS NOT NULL
  DBCC CHECKIDENT('dbo.TaskTypes', RESEED, @max_TaskTypes);
SET IDENTITY_INSERT dbo.[TaskTypes] OFF;
GO
PRINT '  TaskTypes: 20 rows inserted';
GO

-- -------------------------------------------------
-- SubmittalTypes (22 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[SubmittalTypes] ON;
GO
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (1, 1, N'SD-01 - Preconstruction', N'Preconstruction submittal documents', N'Active', N'system', N'system', '2026-02-16 03:32:28.320', '2026-02-16 03:32:28.320');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (2, 1, N'SD-02 - Shop Drawings', N'Shop drawings and fabrication details', N'Active', N'system', N'system', '2026-02-16 03:32:28.403', '2026-02-16 03:32:28.403');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (3, 1, N'SD-03 - Product Data', N'Product data sheets and specifications', N'Active', N'system', N'system', '2026-02-16 03:32:28.483', '2026-02-16 03:32:28.483');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (4, 1, N'SD-04 - Samples', N'Physical samples of materials', N'Active', N'system', N'system', '2026-02-16 03:32:28.567', '2026-02-16 03:32:28.567');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (5, 1, N'SD-05 - Design Data', N'Design calculations and data', N'Active', N'system', N'system', '2026-02-16 03:32:28.650', '2026-02-16 03:32:28.650');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (6, 1, N'SD-06 - Test Reports', N'Test reports and certifications', N'Active', N'system', N'system', '2026-02-16 03:32:28.737', '2026-02-16 03:32:28.737');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (7, 1, N'SD-07 - Certificates', N'Certificates of compliance', N'Active', N'system', N'system', '2026-02-16 03:32:28.820', '2026-02-16 03:32:28.820');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (8, 1, N'SD-08 - Manufacturer''s Instructions', N'Manufacturer installation and operation instructions', N'Active', N'system', N'system', '2026-02-16 03:32:28.903', '2026-02-16 03:32:28.903');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (9, 1, N'SD-09 - Manufacturer''s Field Reports', N'Manufacturer field service reports', N'Active', N'system', N'system', '2026-02-16 03:32:28.987', '2026-02-16 03:32:28.987');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (10, 1, N'SD-10 - O&M Data', N'Operations and Maintenance data', N'Active', N'system', N'system', '2026-02-16 03:32:29.070', '2026-02-16 03:32:29.070');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (11, 1, N'SD-11 - Closeout', N'Closeout documentation', N'Active', N'system', N'system', '2026-02-16 03:32:29.153', '2026-02-16 03:32:29.153');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (12, 2, N'SD-01 - Preconstruction', N'Preconstruction submittal documents', N'Active', N'system', N'system', '2026-02-16 03:32:29.240', '2026-02-16 03:32:29.240');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (13, 2, N'SD-02 - Shop Drawings', N'Shop drawings and fabrication details', N'Active', N'system', N'system', '2026-02-16 03:32:29.320', '2026-02-16 03:32:29.320');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (14, 2, N'SD-03 - Product Data', N'Product data sheets and specifications', N'Active', N'system', N'system', '2026-02-16 03:32:29.407', '2026-02-16 03:32:29.407');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (15, 2, N'SD-04 - Samples', N'Physical samples of materials', N'Active', N'system', N'system', '2026-02-16 03:32:29.487', '2026-02-16 03:32:29.487');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (16, 2, N'SD-05 - Design Data', N'Design calculations and data', N'Active', N'system', N'system', '2026-02-16 03:32:29.570', '2026-02-16 03:32:29.570');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (17, 2, N'SD-06 - Test Reports', N'Test reports and certifications', N'Active', N'system', N'system', '2026-02-16 03:32:29.653', '2026-02-16 03:32:29.653');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (18, 2, N'SD-07 - Certificates', N'Certificates of compliance', N'Active', N'system', N'system', '2026-02-16 03:32:29.740', '2026-02-16 03:32:29.740');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (19, 2, N'SD-08 - Manufacturer''s Instructions', N'Manufacturer installation and operation instructions', N'Active', N'system', N'system', '2026-02-16 03:32:29.823', '2026-02-16 03:32:29.823');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (20, 2, N'SD-09 - Manufacturer''s Field Reports', N'Manufacturer field service reports', N'Active', N'system', N'system', '2026-02-16 03:32:29.907', '2026-02-16 03:32:29.907');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (21, 2, N'SD-10 - O&M Data', N'Operations and Maintenance data', N'Active', N'system', N'system', '2026-02-16 03:32:29.990', '2026-02-16 03:32:29.990');
INSERT INTO dbo.[SubmittalTypes] ([Id], [ProjectId], [SubmittalType], [Description], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate]) VALUES (22, 2, N'SD-11 - Closeout', N'Closeout documentation', N'Active', N'system', N'system', '2026-02-16 03:32:30.073', '2026-02-16 03:32:30.073');
DECLARE @max_SubmittalTypes INT;
SELECT @max_SubmittalTypes = MAX([Id]) FROM dbo.[SubmittalTypes];
IF @max_SubmittalTypes IS NOT NULL
  DBCC CHECKIDENT('dbo.SubmittalTypes', RESEED, @max_SubmittalTypes);
SET IDENTITY_INSERT dbo.[SubmittalTypes] OFF;
GO
PRINT '  SubmittalTypes: 22 rows inserted';
GO

-- -------------------------------------------------
-- ContractSections (1 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[ContractSections] ON;
GO
INSERT INTO dbo.[ContractSections] ([Id], [SectionName], [SectionDescription], [ParagraphName], [ParagraphDescription], [ProjectId], [State], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [Division], [PdfUrl]) VALUES (1, N'22 00 00.12 26', N'DELIVERY OF TURBINE OIL', N'1.1', N'1.1 desc', 1, N'Active', N'admin@intelireviews.com', N'admin@intelireviews.com', '2026-02-16 04:27:20.943', '2026-02-16 04:27:20.943', N'DIVISION 22 - PLUMBING', N'https://inteliplanning.blob.core.windows.net/inteliplanning/companies/1/projects/1/contract-sections/1771216048607-Northwind_Report.pdf');
DECLARE @max_ContractSections INT;
SELECT @max_ContractSections = MAX([Id]) FROM dbo.[ContractSections];
IF @max_ContractSections IS NOT NULL
  DBCC CHECKIDENT('dbo.ContractSections', RESEED, @max_ContractSections);
SET IDENTITY_INSERT dbo.[ContractSections] OFF;
GO
PRINT '  ContractSections: 1 rows inserted';
GO

-- -------------------------------------------------
-- SubmittalReturnStatus (11 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[SubmittalReturnStatus] ON;
GO
INSERT INTO dbo.[SubmittalReturnStatus] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Remark], [ResubmittalRequired], [Icon], [State]) VALUES (1, N'A - Approved as submitted', N'Approved as submitted.', 0, N'#00FF00', N'system', N'system', '2026-02-16 03:32:30.327', '2026-02-16 03:32:30.327', 1, NULL, N'No', N'check', N'Active');
INSERT INTO dbo.[SubmittalReturnStatus] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Remark], [ResubmittalRequired], [Icon], [State]) VALUES (2, N'B - Approved except as noted', N'Approved, except as noted on drawings. Resubmission not required.', 0, N'#00FF00', N'system', N'system', '2026-02-16 03:32:30.410', '2026-02-16 03:32:30.410', 1, NULL, N'No', N'check', N'Active');
INSERT INTO dbo.[SubmittalReturnStatus] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Remark], [ResubmittalRequired], [Icon], [State]) VALUES (3, N'C - Approved - Resubmit', N'Approved, except as noted on drawings. Refer to attached comments. Resubmission required.', 0, N'#FF0000', N'system', N'system', '2026-02-16 03:32:30.500', '2026-02-16 03:32:30.500', 1, NULL, N'Yes', N'error', N'Active');
INSERT INTO dbo.[SubmittalReturnStatus] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Remark], [ResubmittalRequired], [Icon], [State]) VALUES (4, N'D - Returned separately', N'Will be returned by separate correspondence.', 0, N'#00FF00', N'system', N'system', '2026-02-16 03:32:30.587', '2026-02-16 03:32:30.587', 1, NULL, N'No', N'check', N'Active');
INSERT INTO dbo.[SubmittalReturnStatus] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Remark], [ResubmittalRequired], [Icon], [State]) VALUES (5, N'E - Disapproved', N'Disapproved. Refer to attached comments.', 0, N'#F44336', N'system', N'system', '2026-02-16 03:32:30.670', '2026-02-16 03:32:30.670', 1, NULL, N'Yes', N'error', N'Active');
INSERT INTO dbo.[SubmittalReturnStatus] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Remark], [ResubmittalRequired], [Icon], [State]) VALUES (6, N'F - Receipt acknowledged', N'Receipt acknowledged.', 0, N'#00FF00', N'system', N'system', '2026-02-16 03:32:30.757', '2026-02-16 03:32:30.757', 1, NULL, N'No', N'check', N'Active');
INSERT INTO dbo.[SubmittalReturnStatus] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Remark], [ResubmittalRequired], [Icon], [State]) VALUES (7, N'G - Other action required', N'Other action required (Specify).', 0, N'#FFFF00', N'system', N'system', '2026-02-16 03:32:30.840', '2026-02-16 03:32:30.840', 1, NULL, N'Yes', N'warning', N'Active');
INSERT INTO dbo.[SubmittalReturnStatus] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Remark], [ResubmittalRequired], [Icon], [State]) VALUES (8, N'K - Government concurs', N'Government concurs with intermediate design. (For D-B contracts)', 0, N'#00FF00', N'system', N'system', '2026-02-16 03:32:30.923', '2026-02-16 03:32:30.923', 1, NULL, N'No', N'check', N'Active');
INSERT INTO dbo.[SubmittalReturnStatus] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Remark], [ResubmittalRequired], [Icon], [State]) VALUES (9, N'Pending', N'Return Status Pending', 0, N'#FF0000', N'system', N'admin@intelireviews.com', '2026-02-16 03:32:31.007', '2026-02-16 04:44:14.713', 1, NULL, N'Yes', N'warning', N'Active');
INSERT INTO dbo.[SubmittalReturnStatus] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Remark], [ResubmittalRequired], [Icon], [State]) VALUES (10, N'R - Release for construction', N'Design submittal is acceptable for release for construction. (For D-B contracts)', 0, N'#00FF00', N'system', N'system', '2026-02-16 03:32:31.090', '2026-02-16 03:32:31.090', 1, NULL, N'No', N'check', N'Active');
INSERT INTO dbo.[SubmittalReturnStatus] ([Id], [StatusName], [StatusDescription], [DisplayOrder], [Color], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ProjectId], [Remark], [ResubmittalRequired], [Icon], [State]) VALUES (11, N'X - Non-compliant', N'Receipt acknowledged, does not comply with contract requirements, as noted.', 0, N'#FF0000', N'system', N'system', '2026-02-16 03:32:31.177', '2026-02-16 03:32:31.177', 1, NULL, N'Yes', N'error', N'Active');
DECLARE @max_SubmittalReturnStatus INT;
SELECT @max_SubmittalReturnStatus = MAX([Id]) FROM dbo.[SubmittalReturnStatus];
IF @max_SubmittalReturnStatus IS NOT NULL
  DBCC CHECKIDENT('dbo.SubmittalReturnStatus', RESEED, @max_SubmittalReturnStatus);
SET IDENTITY_INSERT dbo.[SubmittalReturnStatus] OFF;
GO
PRINT '  SubmittalReturnStatus: 11 rows inserted';
GO

-- -------------------------------------------------
-- SubmittalItems (2 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[SubmittalItems] ON;
GO
INSERT INTO dbo.[SubmittalItems] ([Id], [ProjectId], [SubmittalNumber], [SubmittalType], [ItemNumber], [SubmittalRevision], [Description], [ContractSection], [ParagraphName], [ParagraphDescription], [Priority], [BaselineRequiredDate], [ActualRequiredDate], [SubmittedDate], [ReviewDueDate], [Predecessor], [Lag], [Remarks], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [DateReleased], [ReleasedBy], [DateRevised], [RevisedBy], [DateTransmitted], [TransmittedBy], [ReturnStatusDate], [ReturnStatusComments], [ReturnStatusDocLink], [ReturnStatusBy], [OriginalSubmittalItemId], [IsActive], [SubmittalStatusId], [HasVariance], [VarianceRemarks], [ReviewIntent], [PdfUrl], [TransmittalNumber], [ReturnStatusId]) VALUES (1, 1, N'SUB-001', N'SD-01 - Preconstruction', N'', 1, N'sdfsdf', N'22 00 00.12 26', N'1.1', N'', N'Low', NULL, NULL, NULL, '2026-03-09 00:00:00.000', N'', N'', N'', N'admin@intelireviews.com', N'admin@intelireviews.com', '2026-02-16 04:41:39.820', '2026-02-16 05:17:24.417', '2026-02-16 05:12:45.213', N'admin@intelireviews.com', '2026-02-16 05:12:41.820', N'admin@intelireviews.com', '2026-02-16 05:12:49.597', N'admin@intelireviews.com', '2026-02-12 00:00:00.000', N'', NULL, N'fsdf', NULL, 1, 5, 0, N'', N'For Information', NULL, N'22 00 00.12 26--R1', 1);
INSERT INTO dbo.[SubmittalItems] ([Id], [ProjectId], [SubmittalNumber], [SubmittalType], [ItemNumber], [SubmittalRevision], [Description], [ContractSection], [ParagraphName], [ParagraphDescription], [Priority], [BaselineRequiredDate], [ActualRequiredDate], [SubmittedDate], [ReviewDueDate], [Predecessor], [Lag], [Remarks], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [DateReleased], [ReleasedBy], [DateRevised], [RevisedBy], [DateTransmitted], [TransmittedBy], [ReturnStatusDate], [ReturnStatusComments], [ReturnStatusDocLink], [ReturnStatusBy], [OriginalSubmittalItemId], [IsActive], [SubmittalStatusId], [HasVariance], [VarianceRemarks], [ReviewIntent], [PdfUrl], [TransmittalNumber], [ReturnStatusId]) VALUES (3, 1, N'SUB-001', N'SD-01 - Preconstruction', N'', 2, N'sdfsdf', N'22 00 00.12 26', N'1.1', N'', N'Low', NULL, NULL, NULL, NULL, N'', N'', N'', N'admin@intelireviews.com', N'admin@intelireviews.com', '2026-02-16 05:17:24.540', '2026-02-16 05:17:47.677', NULL, NULL, '2026-02-16 05:17:24.540', N'admin@intelireviews.com', NULL, NULL, NULL, N'', NULL, N'', 1, 1, 1, 0, N'', N'For Information', NULL, N'', 9);
DECLARE @max_SubmittalItems INT;
SELECT @max_SubmittalItems = MAX([Id]) FROM dbo.[SubmittalItems];
IF @max_SubmittalItems IS NOT NULL
  DBCC CHECKIDENT('dbo.SubmittalItems', RESEED, @max_SubmittalItems);
SET IDENTITY_INSERT dbo.[SubmittalItems] OFF;
GO
PRINT '  SubmittalItems: 2 rows inserted';
GO

-- -------------------------------------------------
-- Documents (2 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[Documents] ON;
GO
INSERT INTO dbo.[Documents] ([Id], [ProjectId], [DocNumber], [DocTitle], [RevInternal], [DocTypeId], [Group], [DateReleased], [DateRevised], [ReleasedBy], [RevisedBy], [PlannedHours], [BaselineStartDate], [BaselineFinishDate], [ActualStartDate], [ActualFinishDate], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ReleaseDocLink], [DocumentStatusId], [OriginalDocumentId], [TaskId], [HoursOverridden], [GroupId]) VALUES (2, 1, N'001', N'Test 001', N'A', N'DRW', NULL, '2026-02-16 04:42:06.053', '2026-02-16 05:17:35.513', N'admin@intelireviews.com', N'admin@intelireviews.com', 1, NULL, NULL, NULL, NULL, N'admin@intelireviews.com', N'admin@intelireviews.com', '2026-02-16 04:41:16.393', '2026-02-16 05:17:35.513', N'https://inteliplanning.blob.core.windows.net/inteliplanning/companies/1/projects/1/documents/SP--001-DRW-A-Test001.pdf', 5, NULL, NULL, 0, 1);
INSERT INTO dbo.[Documents] ([Id], [ProjectId], [DocNumber], [DocTitle], [RevInternal], [DocTypeId], [Group], [DateReleased], [DateRevised], [ReleasedBy], [RevisedBy], [PlannedHours], [BaselineStartDate], [BaselineFinishDate], [ActualStartDate], [ActualFinishDate], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [ReleaseDocLink], [DocumentStatusId], [OriginalDocumentId], [TaskId], [HoursOverridden], [GroupId]) VALUES (4, 1, N'001', N'Test 001', N'B', N'DRW', NULL, '2026-02-16 05:18:09.563', '2026-02-16 05:17:35.593', N'admin@intelireviews.com', N'admin@intelireviews.com', 1, NULL, NULL, NULL, NULL, N'admin@intelireviews.com', N'admin@intelireviews.com', '2026-02-16 05:17:35.593', '2026-02-16 05:18:09.563', N'https://inteliplanning.blob.core.windows.net/inteliplanning/companies/1/projects/1/documents/SP--001-DRW-B-Test001.pdf', 2, 2, NULL, 0, 1);
DECLARE @max_Documents INT;
SELECT @max_Documents = MAX([Id]) FROM dbo.[Documents];
IF @max_Documents IS NOT NULL
  DBCC CHECKIDENT('dbo.Documents', RESEED, @max_Documents);
SET IDENTITY_INSERT dbo.[Documents] OFF;
GO
PRINT '  Documents: 2 rows inserted';
GO

-- -------------------------------------------------
-- RFIs (1 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[RFIs] ON;
GO
INSERT INTO dbo.[RFIs] ([Id], [RFINumber], [Title], [Status], [BallInCourt], [DueDate], [CostImpact], [ScheduleImpact], [Priority], [Discipline], [Location], [Question], [SuggestedAnswer], [OfficialResponse], [ProjectId], [CreatedBy], [ModifiedBy], [CreatedDate], [ModifiedDate], [RequestedDate], [ContractSectionId], [AnsweredBy], [DateAnswered], [PdfUrl], [PreviousRFIReference]) VALUES (1, 1, N'sdfsdf', N'Closed', N'zxdc', '2026-02-19 00:00:00.000', N'Yes', N'Yes', N'High', NULL, NULL, NULL, NULL, NULL, 1, N'admin@intelireviews.com', N'admin@intelireviews.com', '2026-02-16 05:18:47.147', '2026-02-16 05:25:02.900', '2026-02-10 00:00:00.000', 1, NULL, NULL, N'https://inteliplanning.blob.core.windows.net/inteliplanning/companies/1/projects/1/rfis/1771219502744-RFI-001.pdf', NULL);
DECLARE @max_RFIs INT;
SELECT @max_RFIs = MAX([Id]) FROM dbo.[RFIs];
IF @max_RFIs IS NOT NULL
  DBCC CHECKIDENT('dbo.RFIs', RESEED, @max_RFIs);
SET IDENTITY_INSERT dbo.[RFIs] OFF;
GO
PRINT '  RFIs: 1 rows inserted';
GO

-- -------------------------------------------------
-- SubmittalDocuments (2 rows)
-- -------------------------------------------------
SET IDENTITY_INSERT dbo.[SubmittalDocuments] ON;
GO
INSERT INTO dbo.[SubmittalDocuments] ([Id], [SubmittalItemId], [DocumentId], [IsRevised], [CarriedForward], [ReplacedDocumentId], [PreviousSubmittalStatus], [AddedDate], [AddedBy], [IsRemoved]) VALUES (1, 1, 2, 0, 0, NULL, NULL, '2026-02-16 04:41:55.877', N'admin@intelireviews.com', 0);
INSERT INTO dbo.[SubmittalDocuments] ([Id], [SubmittalItemId], [DocumentId], [IsRevised], [CarriedForward], [ReplacedDocumentId], [PreviousSubmittalStatus], [AddedDate], [AddedBy], [IsRemoved]) VALUES (3, 3, 4, 1, 1, 2, N'Pending', '2026-02-16 05:17:24.873', N'admin@intelireviews.com', 0);
DECLARE @max_SubmittalDocuments INT;
SELECT @max_SubmittalDocuments = MAX([Id]) FROM dbo.[SubmittalDocuments];
IF @max_SubmittalDocuments IS NOT NULL
  DBCC CHECKIDENT('dbo.SubmittalDocuments', RESEED, @max_SubmittalDocuments);
SET IDENTITY_INSERT dbo.[SubmittalDocuments] OFF;
GO
PRINT '  SubmittalDocuments: 2 rows inserted';
GO

-- =====================================================
-- RESTORE COMPLETE
-- =====================================================

PRINT '';
PRINT '=====================================================';
PRINT 'FULL RESTORE COMPLETE';
PRINT '  104 total rows inserted across 27 tables';
PRINT '=====================================================';
GO