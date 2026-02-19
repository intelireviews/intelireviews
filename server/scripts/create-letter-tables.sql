-- Letter Management Tables Migration Script
-- Creates: LetterStatuses, Letters, LetterApprovers, LetterAttachments, LetterComments, UserSignatures

-- 1. LetterStatuses
IF OBJECT_ID('dbo.LetterStatuses', 'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[LetterStatuses] (
    [Id] INT NOT NULL IDENTITY(1,1) PRIMARY KEY,
    [StatusName] NVARCHAR(100) NOT NULL,
    [Color] NVARCHAR(20) NULL,
    [Icon] NVARCHAR(50) NULL,
    [SortOrder] INT NOT NULL DEFAULT 0,
    [IsActive] BIT NOT NULL DEFAULT 1,
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE())
  );
  PRINT 'Created table dbo.LetterStatuses';
END;

-- Seed LetterStatuses
IF NOT EXISTS (SELECT 1 FROM dbo.LetterStatuses WHERE StatusName = 'Draft')
BEGIN
  INSERT INTO dbo.LetterStatuses (StatusName, Color, Icon, SortOrder, CreatedBy, ModifiedBy)
  VALUES
    ('Draft',              '#9E9E9E', 'clock',   1, 'system', 'system'),
    ('In Review',          '#2196F3', 'warning', 2, 'system', 'system'),
    ('Changes Requested',  '#FF9800', 'warning', 3, 'system', 'system'),
    ('Pending Approval',   '#FF9800', 'clock',   4, 'system', 'system'),
    ('Approved',           '#4CAF50', 'check',   5, 'system', 'system'),
    ('Rejected',           '#F44336', 'error',   6, 'system', 'system'),
    ('Sent',               '#4CAF50', 'check',   7, 'system', 'system'),
    ('Received',           '#2196F3', 'check',   8, 'system', 'system');
  PRINT 'Seeded LetterStatuses';
END;

-- 2. Letters
IF OBJECT_ID('dbo.Letters', 'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[Letters] (
    [Id] INT NOT NULL IDENTITY(1,1) PRIMARY KEY,
    [ProjectId] INT NOT NULL,
    [LetterNumber] NVARCHAR(50) NOT NULL,
    [Subject] NVARCHAR(500) NULL,
    [ContentBlobUrl] NVARCHAR(500) NULL,
    [LetterType] NVARCHAR(20) NOT NULL DEFAULT 'Outgoing',
    [LetterStatusId] INT NULL,
    [RecipientName] NVARCHAR(200) NULL,
    [RecipientCompany] NVARCHAR(200) NULL,
    [RecipientEmail] NVARCHAR(200) NULL,
    [RecipientAddress] NVARCHAR(500) NULL,
    [SenderName] NVARCHAR(200) NULL,
    [SenderTitle] NVARCHAR(200) NULL,
    [LetterDate] DATE NULL,
    [DueDate] DATE NULL,
    [SentDate] DATETIME2(7) NULL,
    [ReceivedDate] DATETIME2(7) NULL,
    [Priority] NVARCHAR(20) NOT NULL DEFAULT 'Normal',
    [Reference] NVARCHAR(200) NULL,
    [SignedPdfUrl] NVARCHAR(500) NULL,
    [IsActive] BIT NOT NULL DEFAULT 1,
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
    CONSTRAINT [FK_Letters_Projects] FOREIGN KEY ([ProjectId]) REFERENCES [dbo].[Projects]([Id]),
    CONSTRAINT [FK_Letters_LetterStatuses] FOREIGN KEY ([LetterStatusId]) REFERENCES [dbo].[LetterStatuses]([Id])
  );

  CREATE NONCLUSTERED INDEX [IX_Letters_ProjectId] ON [dbo].[Letters] ([ProjectId]);
  CREATE NONCLUSTERED INDEX [IX_Letters_LetterStatusId] ON [dbo].[Letters] ([LetterStatusId]);
  CREATE NONCLUSTERED INDEX [IX_Letters_LetterType] ON [dbo].[Letters] ([LetterType]);
  PRINT 'Created table dbo.Letters';
END;

-- 3. LetterApprovers
IF OBJECT_ID('dbo.LetterApprovers', 'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[LetterApprovers] (
    [Id] INT NOT NULL IDENTITY(1,1) PRIMARY KEY,
    [LetterId] INT NOT NULL,
    [UserId] INT NOT NULL,
    [ApprovalStatus] NVARCHAR(20) NOT NULL DEFAULT 'Pending',
    [ApprovalDate] DATETIME2(7) NULL,
    [Comments] NVARCHAR(MAX) NULL,
    [SignatureUrl] NVARCHAR(500) NULL,
    [CreatedBy] NVARCHAR(100) NULL,
    [ModifiedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
    [ModifiedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
    CONSTRAINT [FK_LetterApprovers_Letters] FOREIGN KEY ([LetterId]) REFERENCES [dbo].[Letters]([Id]) ON DELETE CASCADE,
    CONSTRAINT [FK_LetterApprovers_Users] FOREIGN KEY ([UserId]) REFERENCES [dbo].[Users]([Id])
  );

  CREATE NONCLUSTERED INDEX [IX_LetterApprovers_LetterId] ON [dbo].[LetterApprovers] ([LetterId]);
  PRINT 'Created table dbo.LetterApprovers';
END;

-- 4. LetterAttachments
IF OBJECT_ID('dbo.LetterAttachments', 'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[LetterAttachments] (
    [Id] INT NOT NULL IDENTITY(1,1) PRIMARY KEY,
    [LetterId] INT NOT NULL,
    [FileName] NVARCHAR(500) NOT NULL,
    [FileSize] INT NULL,
    [ContentType] NVARCHAR(100) NULL,
    [BlobUrl] NVARCHAR(500) NOT NULL,
    [AttachmentType] NVARCHAR(50) NOT NULL DEFAULT 'Attachment',
    [CreatedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
    CONSTRAINT [FK_LetterAttachments_Letters] FOREIGN KEY ([LetterId]) REFERENCES [dbo].[Letters]([Id]) ON DELETE CASCADE
  );

  CREATE NONCLUSTERED INDEX [IX_LetterAttachments_LetterId] ON [dbo].[LetterAttachments] ([LetterId]);
  PRINT 'Created table dbo.LetterAttachments';
END;

-- 5. LetterComments
IF OBJECT_ID('dbo.LetterComments', 'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[LetterComments] (
    [Id] INT NOT NULL IDENTITY(1,1) PRIMARY KEY,
    [LetterId] INT NOT NULL,
    [UserId] INT NULL,
    [CommentText] NVARCHAR(MAX) NOT NULL,
    [CommentType] NVARCHAR(20) NOT NULL DEFAULT 'General',
    [CreatedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
    CONSTRAINT [FK_LetterComments_Letters] FOREIGN KEY ([LetterId]) REFERENCES [dbo].[Letters]([Id]) ON DELETE CASCADE,
    CONSTRAINT [FK_LetterComments_Users] FOREIGN KEY ([UserId]) REFERENCES [dbo].[Users]([Id])
  );

  CREATE NONCLUSTERED INDEX [IX_LetterComments_LetterId] ON [dbo].[LetterComments] ([LetterId]);
  PRINT 'Created table dbo.LetterComments';
END;

-- 6. UserSignatures
IF OBJECT_ID('dbo.UserSignatures', 'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[UserSignatures] (
    [Id] INT NOT NULL IDENTITY(1,1) PRIMARY KEY,
    [UserId] INT NOT NULL,
    [BlobUrl] NVARCHAR(500) NOT NULL,
    [IsActive] BIT NOT NULL DEFAULT 1,
    [CreatedBy] NVARCHAR(100) NULL,
    [CreatedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
    CONSTRAINT [FK_UserSignatures_Users] FOREIGN KEY ([UserId]) REFERENCES [dbo].[Users]([Id]),
    CONSTRAINT [UQ_UserSignatures_UserId] UNIQUE ([UserId])
  );
  PRINT 'Created table dbo.UserSignatures';
END;

PRINT 'Letter management tables migration complete.';
