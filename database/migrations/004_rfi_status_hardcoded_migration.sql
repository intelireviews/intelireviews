-- Migration 004: Migrate RFI Status values to hardcoded statuses
-- RFI statuses are now hardcoded (Draft, Under Review, Closed). Map legacy values.

-- Migrate existing RFIs to new status values
UPDATE dbo.RFIs SET Status = 'Draft' WHERE Status IN ('Waiting for Submission', 'Rejected');
UPDATE dbo.RFIs SET Status = 'Under Review' WHERE Status = 'Pending Response';
UPDATE dbo.RFIs SET Status = 'Closed' WHERE Status = 'Approved';

-- Catch-all: any other invalid/legacy status (e.g. orange fallback) -> Draft
UPDATE dbo.RFIs SET Status = 'Draft' WHERE Status NOT IN ('Draft', 'Under Review', 'Closed');
