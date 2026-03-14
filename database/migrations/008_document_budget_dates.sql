-- Engineering Budget Refactor: Add document-level budget and schedule columns
-- CurrentStartDate, CurrentFinishDate = current/replanned planned dates
-- BaselinePlannedHours = baseline planned hours per document

-- Add CurrentStartDate if missing
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'CurrentStartDate')
BEGIN
    ALTER TABLE dbo.Documents ADD CurrentStartDate DATE NULL;
    PRINT 'Added CurrentStartDate to Documents';
END
GO

-- Add CurrentFinishDate if missing
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'CurrentFinishDate')
BEGIN
    ALTER TABLE dbo.Documents ADD CurrentFinishDate DATE NULL;
    PRINT 'Added CurrentFinishDate to Documents';
END
GO

-- Add BaselinePlannedHours if missing
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'BaselinePlannedHours')
BEGIN
    ALTER TABLE dbo.Documents ADD BaselinePlannedHours FLOAT NULL DEFAULT 0;
    PRINT 'Added BaselinePlannedHours to Documents';
END
GO

-- Data migration: copy task dates to linked documents (run before dropping date columns from ProjectTasks)
-- Copy BaselineStartDate, BaselineFinishDate, CurrentStartDate, CurrentFinishDate from ProjectTasks to Documents
UPDATE d
SET
    d.BaselineStartDate = CASE WHEN d.BaselineStartDate IS NULL THEN t.BaselineStartDate ELSE d.BaselineStartDate END,
    d.BaselineFinishDate = CASE WHEN d.BaselineFinishDate IS NULL THEN t.BaselineFinishDate ELSE d.BaselineFinishDate END,
    d.CurrentStartDate = t.CurrentStartDate,
    d.CurrentFinishDate = t.CurrentFinishDate
FROM dbo.Documents d
INNER JOIN dbo.ProjectTasks t ON d.TaskId = t.Id
WHERE t.BaselineStartDate IS NOT NULL OR t.BaselineFinishDate IS NOT NULL OR t.CurrentStartDate IS NOT NULL OR t.CurrentFinishDate IS NOT NULL;
PRINT 'Migrated task dates to linked documents';
GO

-- Data migration: set BaselinePlannedHours from proportional share of task BaselineHours per linked document
-- For each task, spread BaselineHours evenly across its linked documents (non-overridden get share, overridden get their current PlannedHours as fallback for baseline)
;WITH TaskDocCount AS (
    SELECT TaskId, COUNT(*) AS DocCount
    FROM dbo.Documents
    WHERE TaskId IS NOT NULL
    GROUP BY TaskId
),
BaselinePerDoc AS (
    SELECT d.Id AS DocumentId, d.TaskId,
           CASE WHEN d.HoursOverridden = 1 THEN d.PlannedHours ELSE (t.BaselineHours * 1.0 / NULLIF(tdc.DocCount, 0)) END AS BaselineHrs
    FROM dbo.Documents d
    INNER JOIN dbo.ProjectTasks t ON d.TaskId = t.Id
    INNER JOIN TaskDocCount tdc ON t.Id = tdc.TaskId
    WHERE t.BaselineHours IS NOT NULL AND t.BaselineHours > 0
)
UPDATE d
SET d.BaselinePlannedHours = bpd.BaselineHrs
FROM dbo.Documents d
INNER JOIN BaselinePerDoc bpd ON d.Id = bpd.DocumentId;
PRINT 'Set BaselinePlannedHours from task BaselineHours';
GO

-- Drop date columns from ProjectTasks (Engineering Budget is hours-only; dates live on Documents)
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ProjectTasks') AND name = 'BaselineStartDate')
BEGIN
    ALTER TABLE dbo.ProjectTasks DROP COLUMN BaselineStartDate;
    PRINT 'Dropped BaselineStartDate from ProjectTasks';
END
GO
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ProjectTasks') AND name = 'BaselineFinishDate')
BEGIN
    ALTER TABLE dbo.ProjectTasks DROP COLUMN BaselineFinishDate;
    PRINT 'Dropped BaselineFinishDate from ProjectTasks';
END
GO
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ProjectTasks') AND name = 'CurrentStartDate')
BEGIN
    ALTER TABLE dbo.ProjectTasks DROP COLUMN CurrentStartDate;
    PRINT 'Dropped CurrentStartDate from ProjectTasks';
END
GO
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ProjectTasks') AND name = 'CurrentFinishDate')
BEGIN
    ALTER TABLE dbo.ProjectTasks DROP COLUMN CurrentFinishDate;
    PRINT 'Dropped CurrentFinishDate from ProjectTasks';
END
GO
