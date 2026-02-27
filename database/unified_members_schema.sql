-- =====================================================
-- Unified Members Schema
-- Replaces: Users, GuestCompany, GuestProject, UserProjects, ProjectGroupAdmin
-- Adds: RoleTemplates, RoleTemplatePermissions, ProjectMembers,
--        MarketplaceEvents, SyncState
-- Enhances: Companies, CompanySubscription
-- =====================================================

-- 1. Enhance Companies table
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Companies') AND name = 'AzureTenantId')
BEGIN
    ALTER TABLE dbo.Companies ADD AzureTenantId NVARCHAR(100) NULL;
    PRINT 'Added AzureTenantId to Companies';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Companies') AND name = 'CompanyType')
BEGIN
    ALTER TABLE dbo.Companies ADD CompanyType NVARCHAR(50) NOT NULL DEFAULT 'partner';
    PRINT 'Added CompanyType to Companies';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Companies') AND name = 'Industry')
BEGIN
    ALTER TABLE dbo.Companies ADD Industry NVARCHAR(100) NULL;
    PRINT 'Added Industry to Companies';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Companies') AND name = 'MarketplaceOfferId')
BEGIN
    ALTER TABLE dbo.Companies ADD MarketplaceOfferId NVARCHAR(256) NULL;
    PRINT 'Added MarketplaceOfferId to Companies';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Companies') AND name = 'IX_Companies_TenantId')
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX IX_Companies_TenantId
        ON dbo.Companies(AzureTenantId) WHERE AzureTenantId IS NOT NULL;
    PRINT 'Created IX_Companies_TenantId index';
END
GO

-- 2. Members table
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'dbo.Members') AND type = 'U')
BEGIN
    CREATE TABLE dbo.Members (
        Id              INT IDENTITY(1,1) PRIMARY KEY,
        AzureAdOid      NVARCHAR(100) NOT NULL,
        Email           NVARCHAR(256) NOT NULL,
        DisplayName     NVARCHAR(256) NULL,
        FirstName       NVARCHAR(100) NULL,
        LastName        NVARCHAR(100) NULL,
        CompanyId       INT NULL,
        AccountRole     NVARCHAR(50) NOT NULL DEFAULT 'member',
        MemberType      NVARCHAR(20) NOT NULL DEFAULT 'internal',
        Status          NVARCHAR(20) NOT NULL DEFAULT 'active',
        InvitedBy       NVARCHAR(256) NULL,
        InvitedAt       DATETIME2 NULL,
        LastLoginAt     DATETIME2 NULL,
        CreatedAt       DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        ModifiedAt      DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT UQ_Members_AzureAdOid UNIQUE (AzureAdOid),
        CONSTRAINT FK_Members_Company FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id)
    );
    CREATE INDEX IX_Members_Email ON dbo.Members(Email);
    CREATE INDEX IX_Members_CompanyId ON dbo.Members(CompanyId);
    CREATE INDEX IX_Members_Status ON dbo.Members(Status);
    PRINT 'Created Members table';
END
GO

-- 3. RoleTemplates table
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'dbo.RoleTemplates') AND type = 'U')
BEGIN
    CREATE TABLE dbo.RoleTemplates (
        Id          INT IDENTITY(1,1) PRIMARY KEY,
        Name        NVARCHAR(100) NOT NULL,
        Description NVARCHAR(500) NULL,
        IsDefault   BIT NOT NULL DEFAULT 0,
        IsSystem    BIT NOT NULL DEFAULT 0,
        CompanyId   INT NULL,
        CreatedAt   DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_RoleTemplates_Company FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id)
    );
    PRINT 'Created RoleTemplates table';
END
GO

-- 4. RoleTemplatePermissions table
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'dbo.RoleTemplatePermissions') AND type = 'U')
BEGIN
    CREATE TABLE dbo.RoleTemplatePermissions (
        Id              INT IDENTITY(1,1) PRIMARY KEY,
        RoleTemplateId  INT NOT NULL,
        Module          NVARCHAR(50) NOT NULL,
        AccessLevel     NVARCHAR(20) NOT NULL DEFAULT 'none',
        CONSTRAINT FK_RoleTemplatePerms_Role FOREIGN KEY (RoleTemplateId) REFERENCES dbo.RoleTemplates(Id) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX IX_RoleTemplatePerm
        ON dbo.RoleTemplatePermissions(RoleTemplateId, Module);
    PRINT 'Created RoleTemplatePermissions table';
END
GO

-- 5. ProjectMembers table (replaces UserProjects + ProjectGroupAdmin)
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'dbo.ProjectMembers') AND type = 'U')
BEGIN
    CREATE TABLE dbo.ProjectMembers (
        Id              INT IDENTITY(1,1) PRIMARY KEY,
        ProjectId       INT NOT NULL,
        MemberId        INT NOT NULL,
        RoleTemplateId  INT NOT NULL,
        AddedBy         NVARCHAR(256) NULL,
        AddedAt         DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_ProjectMembers_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id),
        CONSTRAINT FK_ProjectMembers_Member FOREIGN KEY (MemberId) REFERENCES dbo.Members(Id),
        CONSTRAINT FK_ProjectMembers_Role FOREIGN KEY (RoleTemplateId) REFERENCES dbo.RoleTemplates(Id)
    );
    CREATE UNIQUE INDEX IX_ProjectMember ON dbo.ProjectMembers(ProjectId, MemberId);
    CREATE INDEX IX_ProjectMembers_MemberId ON dbo.ProjectMembers(MemberId);
    PRINT 'Created ProjectMembers table';
END
GO

-- 6. Enhance CompanySubscription (add marketplace columns)
IF EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'dbo.CompanySubscription') AND type = 'U')
BEGIN
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.CompanySubscription') AND name = 'AzureMarketplaceSubId')
    BEGIN
        ALTER TABLE dbo.CompanySubscription ADD AzureMarketplaceSubId NVARCHAR(256) NULL;
        PRINT 'Added AzureMarketplaceSubId to CompanySubscription';
    END

    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.CompanySubscription') AND name = 'AzureMarketplacePlanId')
    BEGIN
        ALTER TABLE dbo.CompanySubscription ADD AzureMarketplacePlanId NVARCHAR(100) NULL;
        PRINT 'Added AzureMarketplacePlanId to CompanySubscription';
    END

    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.CompanySubscription') AND name = 'PurchaserTenantId')
    BEGIN
        ALTER TABLE dbo.CompanySubscription ADD PurchaserTenantId NVARCHAR(100) NULL;
        PRINT 'Added PurchaserTenantId to CompanySubscription';
    END

    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.CompanySubscription') AND name = 'PurchaserOid')
    BEGIN
        ALTER TABLE dbo.CompanySubscription ADD PurchaserOid NVARCHAR(100) NULL;
        PRINT 'Added PurchaserOid to CompanySubscription';
    END

    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.CompanySubscription') AND name = 'BeneficiaryTenantId')
    BEGIN
        ALTER TABLE dbo.CompanySubscription ADD BeneficiaryTenantId NVARCHAR(100) NULL;
        PRINT 'Added BeneficiaryTenantId to CompanySubscription';
    END
END
GO

-- 7. MarketplaceEvents table
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'dbo.MarketplaceEvents') AND type = 'U')
BEGIN
    CREATE TABLE dbo.MarketplaceEvents (
        Id              INT IDENTITY(1,1) PRIMARY KEY,
        SubscriptionId  NVARCHAR(256) NOT NULL,
        EventType       NVARCHAR(100) NOT NULL,
        Payload         NVARCHAR(MAX) NULL,
        ProcessedAt     DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        Success         BIT NOT NULL DEFAULT 1,
        ErrorMessage    NVARCHAR(MAX) NULL
    );
    CREATE INDEX IX_MarketplaceEvents_SubId ON dbo.MarketplaceEvents(SubscriptionId);
    CREATE INDEX IX_MarketplaceEvents_Type ON dbo.MarketplaceEvents(EventType);
    PRINT 'Created MarketplaceEvents table';
END
GO

-- 8. SyncState table (for Graph delta query tracking)
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'dbo.SyncState') AND type = 'U')
BEGIN
    CREATE TABLE dbo.SyncState (
        EntityType  NVARCHAR(50) NOT NULL,
        EntityId    NVARCHAR(100) NOT NULL,
        DeltaLink   NVARCHAR(2000) NULL,
        LastSyncAt  DATETIME2 NULL,
        CONSTRAINT PK_SyncState PRIMARY KEY (EntityType, EntityId)
    );
    PRINT 'Created SyncState table';
END
GO

PRINT 'Unified members schema setup complete';
GO
