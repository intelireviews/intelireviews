const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

function getUsername(req) {
  return (req.user && req.user.username) || 'system';
}

async function ensureTable() {
  try {
    const pool = await getPool();
    const check = await pool.request().query("SELECT OBJECT_ID('dbo.Letters') AS tid");
    if (check.recordset[0].tid != null) return;

    console.log('[Letters] Creating tables...');

    await pool.request().query(`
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
        [SenderName] NVARCHAR(200) NULL,
        [SenderCompany] NVARCHAR(200) NULL,
        [LetterDate] DATE NULL,
        [DueDate] DATE NULL,
        [Priority] NVARCHAR(20) NOT NULL DEFAULT 'Normal',
        [IsActive] BIT NOT NULL DEFAULT 1,
        [CreatedBy] NVARCHAR(100) NULL,
        [ModifiedBy] NVARCHAR(100) NULL,
        [CreatedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
        [ModifiedDate] DATETIME2(7) NOT NULL DEFAULT(GETDATE()),
        CONSTRAINT [FK_Letters_Projects] FOREIGN KEY ([ProjectId]) REFERENCES [dbo].[Projects]([Id]),
        CONSTRAINT [FK_Letters_LetterStatuses] FOREIGN KEY ([LetterStatusId]) REFERENCES [dbo].[LetterStatuses]([Id]),
        CONSTRAINT [UQ_Letters_ProjectId_LetterNumber] UNIQUE ([ProjectId], [LetterNumber]),
        CONSTRAINT [CK_Letters_LetterType] CHECK ([LetterType] IN ('Outgoing','Incoming')),
        CONSTRAINT [CK_Letters_Priority] CHECK ([Priority] IN ('Low','Normal','High','Urgent'))
      )
    `);
    await pool.request().query(`
      CREATE NONCLUSTERED INDEX [IX_Letters_ProjectId] ON [dbo].[Letters] ([ProjectId]);
      CREATE NONCLUSTERED INDEX [IX_Letters_LetterStatusId] ON [dbo].[Letters] ([LetterStatusId]);
      CREATE NONCLUSTERED INDEX [IX_Letters_LetterType] ON [dbo].[Letters] ([LetterType]);
    `);

    if ((await pool.request().query("SELECT OBJECT_ID('dbo.LetterAttachments') AS tid")).recordset[0].tid == null) {
      await pool.request().query(`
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
      `);
    }

    console.log('[Letters] Tables created successfully');
  } catch (err) {
    console.error('[Letters] ensureTable error:', err.message);
  }
}
ensureTable();

(async () => {
  try {
    const pool = await getPool();
    const col = await pool.request().query("SELECT COL_LENGTH('dbo.Letters', 'LinkedLetterId') AS col");
    if (col.recordset[0].col == null) {
      await pool.request().query(
        "ALTER TABLE dbo.Letters ADD LinkedLetterId INT NULL CONSTRAINT FK_Letters_LinkedLetter REFERENCES dbo.Letters(Id)"
      );
      console.log('[Letters] Added LinkedLetterId column');
    }
  } catch (err) {
    console.error('[Letters] LinkedLetterId migration error:', err.message);
  }
})();

(async () => {
  try {
    const pool = await getPool();
    const col = await pool.request().query("SELECT COL_LENGTH('dbo.Letters', 'LinkedRfiId') AS col");
    if (col.recordset[0].col == null) {
      await pool.request().query(
        "ALTER TABLE dbo.Letters ADD LinkedRfiId INT NULL CONSTRAINT FK_Letters_LinkedRfi REFERENCES dbo.RFIs(Id)"
      );
      console.log('[Letters] Added LinkedRfiId column');
    }
  } catch (err) {
    console.error('[Letters] LinkedRfiId migration error:', err.message);
  }
})();

(async () => {
  try {
    const pool = await getPool();
    const col = await pool.request().query("SELECT COL_LENGTH('dbo.Letters', 'SenderCompany') AS col");
    if (col.recordset[0].col == null) {
      await pool.request().query("ALTER TABLE dbo.Letters ADD SenderCompany NVARCHAR(200) NULL");
      await pool.request().query(
        "UPDATE dbo.Letters SET SenderCompany = RecipientCompany, RecipientCompany = NULL WHERE LetterType = 'Incoming'"
      );
      console.log('[Letters] Added SenderCompany column and migrated incoming data');
    }
  } catch (err) {
    console.error('[Letters] SenderCompany migration error:', err.message);
  }
})();

(async () => {
  try {
    const pool = await getPool();
    const dropCols = ['RecipientAddress', 'SenderTitle', 'Reference', 'SignedPdfUrl', 'SentDate', 'ReceivedDate'];
    for (const colName of dropCols) {
      const exists = await pool.request().query(`SELECT COL_LENGTH('dbo.Letters', '${colName}') AS col`);
      if (exists.recordset[0].col != null) {
        await pool.request().query(`ALTER TABLE dbo.Letters DROP COLUMN [${colName}]`);
        console.log(`[Letters] Dropped unused column: ${colName}`);
      }
    }
  } catch (err) {
    console.error('[Letters] Drop columns migration error:', err.message);
  }
})();

(async () => {
  try {
    const pool = await getPool();
    const uqCheck = await pool.request().query(
      "SELECT OBJECT_ID('UQ_Letters_ProjectId_LetterNumber') AS oid"
    );
    if (uqCheck.recordset[0].oid == null) {
      await pool.request().query(
        "ALTER TABLE dbo.Letters ADD CONSTRAINT UQ_Letters_ProjectId_LetterNumber UNIQUE (ProjectId, LetterNumber)"
      );
      console.log('[Letters] Added UNIQUE constraint on (ProjectId, LetterNumber)');
    }
  } catch (err) {
    console.error('[Letters] UNIQUE constraint migration error:', err.message);
  }
})();

(async () => {
  try {
    const pool = await getPool();
    const ckType = await pool.request().query(
      "SELECT OBJECT_ID('CK_Letters_LetterType') AS oid"
    );
    if (ckType.recordset[0].oid == null) {
      await pool.request().query(
        "ALTER TABLE dbo.Letters ADD CONSTRAINT CK_Letters_LetterType CHECK (LetterType IN ('Outgoing','Incoming'))"
      );
      console.log('[Letters] Added CHECK constraint on LetterType');
    }
  } catch (err) {
    console.error('[Letters] LetterType CHECK constraint migration error:', err.message);
  }
})();

(async () => {
  try {
    const pool = await getPool();
    const ckPri = await pool.request().query(
      "SELECT OBJECT_ID('CK_Letters_Priority') AS oid"
    );
    if (ckPri.recordset[0].oid == null) {
      await pool.request().query(
        "ALTER TABLE dbo.Letters ADD CONSTRAINT CK_Letters_Priority CHECK (Priority IN ('Low','Normal','High','Urgent'))"
      );
      console.log('[Letters] Added CHECK constraint on Priority');
    }
  } catch (err) {
    console.error('[Letters] Priority CHECK constraint migration error:', err.message);
  }
})();

async function generateLetterNumber(pool, projectId, letterType) {
  const prefix = letterType === 'Incoming' ? 'LTR-IN' : 'LTR-OUT';
  const result = await pool.request()
    .input('projectId', sql.Int, projectId)
    .input('prefix', sql.NVarChar(10), prefix + '-%')
    .query(`
      SELECT TOP 1 LetterNumber FROM dbo.Letters
      WHERE ProjectId = @projectId AND LetterNumber LIKE @prefix
      ORDER BY Id DESC
    `);
  let nextNum = 1;
  if (result.recordset.length > 0) {
    const last = result.recordset[0].LetterNumber;
    const parts = last.split('-');
    const num = parseInt(parts[parts.length - 1], 10);
    if (!isNaN(num)) nextNum = num + 1;
  }
  return `${prefix}-${String(nextNum).padStart(3, '0')}`;
}

async function setLetterStatus(pool, letterId, statusName, username) {
  const statusResult = await pool.request()
    .input('name', sql.NVarChar(100), statusName)
    .query("SELECT TOP 1 Id FROM dbo.LetterStatuses WHERE StatusName = @name");
  if (statusResult.recordset.length === 0) return;
  const statusId = statusResult.recordset[0].Id;
  await pool.request()
    .input('id', sql.Int, letterId)
    .input('statusId', sql.Int, statusId)
    .input('ModifiedBy', sql.NVarChar(100), username)
    .query('UPDATE dbo.Letters SET LetterStatusId = @statusId, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE() WHERE Id = @id');
}

// GET all letters for a project
router.get('/', requirePermission('letters', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const { projectId, type, showInactive } = req.query;

    let query = `
      SELECT l.Id, l.ProjectId, l.LetterNumber, l.Subject, l.LetterType,
             l.LetterStatusId, ls.StatusName AS LetterStatusName, ls.Color AS StatusColor, ls.Icon AS StatusIcon,
             l.RecipientName, l.RecipientCompany, l.RecipientEmail,
             l.SenderName, l.SenderCompany,
             l.LetterDate, l.DueDate,
             l.Priority, l.ContentBlobUrl, l.LinkedLetterId,
             (SELECT LetterNumber FROM dbo.Letters WHERE Id = l.LinkedLetterId) AS LinkedLetterNumber,
             l.LinkedRfiId, r.RFINumber AS LinkedRfiNumber,
             l.IsActive, l.CreatedBy, l.ModifiedBy, l.CreatedDate, l.ModifiedDate,
             (SELECT COUNT(*) FROM dbo.LetterAttachments WHERE LetterId = l.Id) AS AttachmentCount
      FROM dbo.Letters l
      LEFT JOIN dbo.LetterStatuses ls ON l.LetterStatusId = ls.Id
      LEFT JOIN dbo.RFIs r ON l.LinkedRfiId = r.Id
      WHERE 1=1
    `;
    const request = pool.request();

    if (projectId) {
      query += ' AND l.ProjectId = @projectId';
      request.input('projectId', sql.Int, projectId);
    }
    if (type) {
      query += ' AND l.LetterType = @type';
      request.input('type', sql.NVarChar(20), type);
    }
    if (showInactive !== 'true') {
      query += ' AND l.IsActive = 1';
    }
    query += ' ORDER BY l.Id DESC';

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/letters error:', err);
    res.status(500).json({ error: 'Failed to fetch letters' });
  }
});

// GET communication chain for a letter
router.get('/chain/:id', requirePermission('letters', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const letter = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT ProjectId FROM dbo.Letters WHERE Id = @id');
    if (letter.recordset.length === 0) return res.status(404).json({ error: 'Letter not found' });

    const all = await pool.request()
      .input('pid', sql.Int, letter.recordset[0].ProjectId)
      .query(`
        SELECT l.Id, l.LetterNumber, l.Subject, l.LetterType, l.LetterDate,
               l.DueDate,
               l.LinkedLetterId, ls.StatusName AS LetterStatusName, ls.Color AS StatusColor,
               l.CreatedDate, l.SenderName, l.SenderCompany, l.RecipientName, l.RecipientCompany, l.ContentBlobUrl,
               l.LinkedRfiId, r.RFINumber AS LinkedRfiNumber,
               c.CompanyName AS ProjectCompanyName
        FROM dbo.Letters l
        LEFT JOIN dbo.LetterStatuses ls ON l.LetterStatusId = ls.Id
        LEFT JOIN dbo.RFIs r ON l.LinkedRfiId = r.Id
        LEFT JOIN dbo.Projects p ON l.ProjectId = p.Id
        LEFT JOIN dbo.Companies c ON p.CompanyId = c.Id
        WHERE l.ProjectId = @pid AND l.IsActive = 1
      `);

    const map = {};
    all.recordset.forEach(l => { map[l.Id] = l; });

    const connected = new Set();
    const chain = [];
    function collect(id) {
      if (!id || connected.has(id) || !map[id]) return;
      connected.add(id);
      chain.push(map[id]);
      if (map[id].LinkedLetterId) collect(map[id].LinkedLetterId);
      all.recordset.filter(l => l.LinkedLetterId === id).forEach(l => collect(l.Id));
    }
    collect(parseInt(req.params.id));
    chain.sort((a, b) => new Date(a.CreatedDate) - new Date(b.CreatedDate));

    res.json(chain);
  } catch (err) {
    console.error('GET /api/letters/:id/chain error:', err);
    res.status(500).json({ error: 'Failed to fetch chain' });
  }
});

// GET single letter with attachments
router.get('/:id', requirePermission('letters', 'view'), async (req, res) => {
  try {
    const pool = await getPool();
    const letterResult = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT l.*, ls.StatusName AS LetterStatusName, ls.Color AS StatusColor, ls.Icon AS StatusIcon,
               (SELECT LetterNumber FROM dbo.Letters WHERE Id = l.LinkedLetterId) AS LinkedLetterNumber,
               r.RFINumber AS LinkedRfiNumber
        FROM dbo.Letters l
        LEFT JOIN dbo.LetterStatuses ls ON l.LetterStatusId = ls.Id
        LEFT JOIN dbo.RFIs r ON l.LinkedRfiId = r.Id
        WHERE l.Id = @id
      `);
    if (letterResult.recordset.length === 0) {
      return res.status(404).json({ error: 'Letter not found' });
    }
    const letter = letterResult.recordset[0];

    const attachments = await pool.request()
      .input('letterId', sql.Int, letter.Id)
      .query('SELECT * FROM dbo.LetterAttachments WHERE LetterId = @letterId ORDER BY Id');

    res.json({ ...letter, attachments: attachments.recordset });
  } catch (err) {
    console.error('GET /api/letters/:id error:', err);
    res.status(500).json({ error: 'Failed to fetch letter' });
  }
});

// POST create letter
router.post('/', requirePermission('letters', 'create'), async (req, res) => {
  try {
    const {
      ProjectId, Subject, LetterType, RecipientName, RecipientCompany,
      RecipientEmail, SenderName, SenderCompany,
      LetterDate, DueDate, Priority
    } = req.body;
    const username = getUsername(req);

    if (!ProjectId) return res.status(400).json({ error: 'ProjectId is required' });

    const pool = await getPool();
    const type = LetterType || 'Outgoing';
    const letterNumber = await generateLetterNumber(pool, ProjectId, type);

    const defaultStatus = type === 'Incoming' ? 'Received' : 'Draft';
    const statusRow = await pool.request()
      .input('name', sql.NVarChar(100), defaultStatus)
      .query("SELECT TOP 1 Id FROM dbo.LetterStatuses WHERE StatusName = @name");
    const statusId = statusRow.recordset.length > 0 ? statusRow.recordset[0].Id : null;

    const result = await pool.request()
      .input('ProjectId', sql.Int, ProjectId)
      .input('LetterNumber', sql.NVarChar(50), letterNumber)
      .input('Subject', sql.NVarChar(500), Subject || '')
      .input('LetterType', sql.NVarChar(20), type)
      .input('LetterStatusId', sql.Int, statusId)
      .input('RecipientName', sql.NVarChar(200), RecipientName || null)
      .input('RecipientCompany', sql.NVarChar(200), RecipientCompany || null)
      .input('RecipientEmail', sql.NVarChar(200), RecipientEmail || null)
      .input('SenderName', sql.NVarChar(200), SenderName || null)
      .input('SenderCompany', sql.NVarChar(200), SenderCompany || null)
      .input('LetterDate', sql.Date, LetterDate || null)
      .input('DueDate', sql.Date, DueDate || null)
      .input('Priority', sql.NVarChar(20), Priority || 'Normal')
      .input('CreatedBy', sql.NVarChar(100), username)
      .query(`
        INSERT INTO dbo.Letters (ProjectId, LetterNumber, Subject, LetterType, LetterStatusId,
          RecipientName, RecipientCompany, RecipientEmail,
          SenderName, SenderCompany, LetterDate, DueDate, Priority, CreatedBy, ModifiedBy)
        OUTPUT INSERTED.*
        VALUES (@ProjectId, @LetterNumber, @Subject, @LetterType, @LetterStatusId,
          @RecipientName, @RecipientCompany, @RecipientEmail,
          @SenderName, @SenderCompany, @LetterDate, @DueDate, @Priority, @CreatedBy, @CreatedBy)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error('POST /api/letters error:', err);
    res.status(500).json({ error: 'Failed to create letter' });
  }
});

// PUT update letter metadata
router.put('/:id', requirePermission('letters', 'edit'), async (req, res) => {
  try {
    const {
      Subject, RecipientName, RecipientCompany, RecipientEmail,
      SenderName, SenderCompany, LetterDate, DueDate, Priority, LinkedLetterId, LinkedRfiId
    } = req.body;
    const username = getUsername(req);
    const pool = await getPool();

    if (LetterDate && DueDate && DueDate.substring(0, 10) < LetterDate.substring(0, 10)) {
      return res.status(400).json({ error: 'Response Due Date cannot be before the Transmittal Date' });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('Subject', sql.NVarChar(500), Subject || '')
      .input('RecipientName', sql.NVarChar(200), RecipientName || null)
      .input('RecipientCompany', sql.NVarChar(200), RecipientCompany || null)
      .input('RecipientEmail', sql.NVarChar(200), RecipientEmail || null)
      .input('SenderName', sql.NVarChar(200), SenderName || null)
      .input('SenderCompany', sql.NVarChar(200), SenderCompany || null)
      .input('LetterDate', sql.Date, LetterDate || null)
      .input('DueDate', sql.Date, DueDate || null)
      .input('Priority', sql.NVarChar(20), Priority || 'Normal')
      .input('LinkedLetterId', sql.Int, LinkedLetterId || null)
      .input('LinkedRfiId', sql.Int, LinkedRfiId || null)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.Letters
        SET Subject = @Subject, RecipientName = @RecipientName, RecipientCompany = @RecipientCompany,
            RecipientEmail = @RecipientEmail,
            SenderName = @SenderName, SenderCompany = @SenderCompany,
            LetterDate = @LetterDate, DueDate = @DueDate, Priority = @Priority,
            LinkedLetterId = @LinkedLetterId, LinkedRfiId = @LinkedRfiId,
            ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);
    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'Letter not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('PUT /api/letters/:id error:', err);
    res.status(500).json({ error: 'Failed to update letter' });
  }
});

// PUT update letter status
router.put('/:id/status', requirePermission('letters', 'edit'), async (req, res) => {
  try {
    const { status } = req.body;
    const username = getUsername(req);
    if (!status) return res.status(400).json({ error: 'status is required' });

    const allowed = ['Draft', 'Submitted', 'Received'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Allowed: ${allowed.join(', ')}` });
    }

    const pool = await getPool();
    await setLetterStatus(pool, req.params.id, status, username);
    res.json({ success: true });
  } catch (err) {
    console.error('PUT /api/letters/:id/status error:', err);
    res.status(500).json({ error: 'Failed to update status' });
  }
});

// DELETE (soft delete)
router.delete('/:id', requirePermission('letters', 'admin'), async (req, res) => {
  try {
    const username = getUsername(req);
    const pool = await getPool();

    const letterCheck = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT l.LetterType, ls.StatusName AS LetterStatusName
        FROM dbo.Letters l
        LEFT JOIN dbo.LetterStatuses ls ON l.LetterStatusId = ls.Id
        WHERE l.Id = @id
      `);
    if (letterCheck.recordset.length === 0) {
      return res.status(404).json({ error: 'Letter not found' });
    }
    const { LetterType, LetterStatusName } = letterCheck.recordset[0];
    if (LetterType === 'Outgoing' && LetterStatusName && LetterStatusName !== 'Draft') {
      return res.status(403).json({
        error: `Cannot delete outgoing letter — only letters with "Draft" status can be deleted. Current status: "${LetterStatusName}"`
      });
    }

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('ModifiedBy', sql.NVarChar(100), username)
      .query(`
        UPDATE dbo.Letters SET IsActive = 0, ModifiedBy = @ModifiedBy, ModifiedDate = GETDATE()
        WHERE Id = @id
      `);
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Letter not found' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/letters/:id error:', err);
    res.status(500).json({ error: 'Failed to delete letter' });
  }
});

module.exports = router;
