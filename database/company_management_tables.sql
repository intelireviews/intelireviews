-- =====================================================
-- Company Management Tables
-- Run this script to create the required tables
-- =====================================================

-- Create Companies table
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[Companies]') AND type in (N'U'))
BEGIN
    CREATE TABLE [dbo].[Companies](
        [Id] [int] IDENTITY(1,1) NOT NULL,
        [CompanyName] [nvarchar](200) NOT NULL,
        [CompanyCode] [nvarchar](50) NULL,
        [Address] [nvarchar](500) NULL,
        [City] [nvarchar](100) NULL,
        [State] [nvarchar](50) NULL,
        [ZipCode] [nvarchar](20) NULL,
        [Country] [nvarchar](100) NULL,
        [Phone] [nvarchar](50) NULL,
        [Email] [nvarchar](200) NULL,
        [Website] [nvarchar](200) NULL,
        [IsActive] [bit] NOT NULL DEFAULT 1,
        [CreatedBy] [nvarchar](100) NULL,
        [ModifiedBy] [nvarchar](100) NULL,
        [CreatedDate] [datetime] NOT NULL DEFAULT GETDATE(),
        [ModifiedDate] [datetime] NOT NULL DEFAULT GETDATE(),
        CONSTRAINT [PK_Companies] PRIMARY KEY CLUSTERED ([Id] ASC)
    );
    
    CREATE UNIQUE NONCLUSTERED INDEX [IX_Companies_CompanyName] ON [dbo].[Companies] ([CompanyName]);
    CREATE UNIQUE NONCLUSTERED INDEX [IX_Companies_CompanyCode] ON [dbo].[Companies] ([CompanyCode]) WHERE [CompanyCode] IS NOT NULL;
    
    PRINT 'Companies table created successfully';
END
ELSE
BEGIN
    PRINT 'Companies table already exists';
END
GO

-- Create Users table
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[Users]') AND type in (N'U'))
BEGIN
    CREATE TABLE [dbo].[Users](
        [Id] [int] IDENTITY(1,1) NOT NULL,
        [Username] [nvarchar](100) NOT NULL,
        [Email] [nvarchar](200) NULL,
        [FirstName] [nvarchar](100) NULL,
        [LastName] [nvarchar](100) NULL,
        [CompanyId] [int] NULL,
        [IsActive] [bit] NOT NULL DEFAULT 1,
        [IsAdmin] [bit] NOT NULL DEFAULT 0,
        [CreatedBy] [nvarchar](100) NULL,
        [ModifiedBy] [nvarchar](100) NULL,
        [CreatedDate] [datetime] NOT NULL DEFAULT GETDATE(),
        [ModifiedDate] [datetime] NOT NULL DEFAULT GETDATE(),
        CONSTRAINT [PK_Users] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Users_Companies] FOREIGN KEY ([CompanyId]) REFERENCES [dbo].[Companies] ([Id])
    );
    
    CREATE UNIQUE NONCLUSTERED INDEX [IX_Users_Username] ON [dbo].[Users] ([Username]);
    CREATE UNIQUE NONCLUSTERED INDEX [IX_Users_Email] ON [dbo].[Users] ([Email]) WHERE [Email] IS NOT NULL;
    CREATE NONCLUSTERED INDEX [IX_Users_CompanyId] ON [dbo].[Users] ([CompanyId]);
    
    PRINT 'Users table created successfully';
END
ELSE
BEGIN
    PRINT 'Users table already exists';
END
GO

-- Create UserProjects table (for assigning specific projects to users)
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[UserProjects]') AND type in (N'U'))
BEGIN
    CREATE TABLE [dbo].[UserProjects](
        [Id] [int] IDENTITY(1,1) NOT NULL,
        [UserId] [int] NOT NULL,
        [ProjectId] [int] NOT NULL,
        [CreatedBy] [nvarchar](100) NULL,
        [CreatedDate] [datetime] NOT NULL DEFAULT GETDATE(),
        CONSTRAINT [PK_UserProjects] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_UserProjects_Users] FOREIGN KEY ([UserId]) REFERENCES [dbo].[Users] ([Id]),
        CONSTRAINT [FK_UserProjects_Projects] FOREIGN KEY ([ProjectId]) REFERENCES [dbo].[Projects] ([Id])
    );
    
    CREATE UNIQUE NONCLUSTERED INDEX [IX_UserProjects_UserProject] ON [dbo].[UserProjects] ([UserId], [ProjectId]);
    
    PRINT 'UserProjects table created successfully';
END
ELSE
BEGIN
    PRINT 'UserProjects table already exists';
END
GO

-- Add CompanyId column to Projects table if it doesn't exist
IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID(N'[dbo].[Projects]') AND name = 'CompanyId')
BEGIN
    ALTER TABLE [dbo].[Projects] ADD [CompanyId] [int] NULL;
    
    ALTER TABLE [dbo].[Projects] ADD CONSTRAINT [FK_Projects_Companies] 
        FOREIGN KEY ([CompanyId]) REFERENCES [dbo].[Companies] ([Id]);
    
    CREATE NONCLUSTERED INDEX [IX_Projects_CompanyId] ON [dbo].[Projects] ([CompanyId]);
    
    PRINT 'CompanyId column added to Projects table';
END
ELSE
BEGIN
    PRINT 'CompanyId column already exists in Projects table';
END
GO

-- Insert sample companies for testing
IF NOT EXISTS (SELECT * FROM [dbo].[Companies])
BEGIN
    INSERT INTO [dbo].[Companies] (CompanyName, CompanyCode, City, State, Country, IsActive, CreatedBy, ModifiedBy)
    VALUES 
        ('Acme Corporation', 'ACME', 'New York', 'NY', 'USA', 1, 'system', 'system'),
        ('TechStart Inc', 'TECH', 'San Francisco', 'CA', 'USA', 1, 'system', 'system'),
        ('Global Industries', 'GLOB', 'Chicago', 'IL', 'USA', 1, 'system', 'system');
    
    PRINT 'Sample companies inserted';
END
GO

PRINT 'Company Management tables setup complete';
