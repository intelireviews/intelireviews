/**
 * Unified Member Management API.
 * Replaces both Users and GuestUsers routes with a single member model.
 */
const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
let graph;
try { graph = require('../graph'); } catch (_) { graph = null; }

const REDIRECT_URL = process.env.MSAL_REDIRECT_URI || 'https://inteliplanning.azurewebsites.net';

async function tableExists(pool, tableName) {
  const r = await pool.request().query(`SELECT OBJECT_ID('dbo.${tableName}', 'U') AS tid`);
  return r.recordset[0].tid != null;
}

async function isAccountAdmin(req) {
  if (!req.user) return false;

  const emailOrUsername = req.user.email || req.user.username || '';

  // Check APP_ADMIN_EMAIL env var
  const adminEmails = (process.env.APP_ADMIN_EMAIL || '')
    .split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (adminEmails.length && emailOrUsername && adminEmails.includes(emailOrUsername.toLowerCase())) {
    return true;
  }

  const pool = await getPool();
  if (!(await tableExists(pool, 'Members'))) return false;

  // Check by Azure AD OID
  if (req.user.oid) {
    const r = await pool.request()
      .input('oid', sql.NVarChar(100), req.user.oid)
      .query("SELECT 1 FROM dbo.Members WHERE AzureAdOid = @oid AND AccountRole = 'account_admin'");
    if (r.recordset.length > 0) return true;
    if (await tableExists(pool, 'AppAdmin')) {
      const admin = await pool.request()
        .input('oid', sql.NVarChar(100), req.user.oid)
        .query('SELECT 1 FROM dbo.AppAdmin WHERE AzureAdOid = @oid');
      if (admin.recordset.length > 0) return true;
    }
  }

  // Fallback: check by email (covers dev mode and expired-token fallback)
  if (emailOrUsername) {
    const r = await pool.request()
      .input('email', sql.NVarChar(200), emailOrUsername)
      .query("SELECT 1 FROM dbo.Members WHERE Email = @email AND AccountRole = 'account_admin'");
    if (r.recordset.length > 0) return true;
  }

  return false;
}

/** True if user can manage project membership (add/remove people to/from projects). */
async function isProjectAdminOrAccountAdmin(req) {
  if (await isAccountAdmin(req)) return true;
  if (!req.user) return false;
  const pool = await getPool();
  if (!(await tableExists(pool, 'Members'))) return false;
  const emailOrUsername = req.user.email || req.user.username || '';
  if (req.user.oid) {
    const r = await pool.request()
      .input('oid', sql.NVarChar(100), req.user.oid)
      .query("SELECT 1 FROM dbo.Members WHERE AzureAdOid = @oid AND AccountRole = 'project_admin'");
    if (r.recordset.length > 0) return true;
  }
  if (emailOrUsername) {
    const r = await pool.request()
      .input('email', sql.NVarChar(200), emailOrUsername)
      .query("SELECT 1 FROM dbo.Members WHERE Email = @email AND AccountRole = 'project_admin'");
    if (r.recordset.length > 0) return true;
  }
  return false;
}

async function getCurrentMember(req) {
  if (!req.user) return null;
  const pool = await getPool();
  if (!(await tableExists(pool, 'Members'))) return null;

  if (req.user.oid) {
    const r = await pool.request()
      .input('oid', sql.NVarChar(100), req.user.oid)
      .query('SELECT * FROM dbo.Members WHERE AzureAdOid = @oid');
    if (r.recordset.length > 0) return r.recordset[0];
  }

  const emailOrUsername = req.user.email || req.user.username || '';
  if (emailOrUsername) {
    const r = await pool.request()
      .input('email', sql.NVarChar(200), emailOrUsername)
      .query('SELECT * FROM dbo.Members WHERE Email = @email');
    if (r.recordset.length > 0) return r.recordset[0];
  }

  return null;
}

// GET /api/members/me
router.get('/me', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'Members'))) {
      return res.status(404).json({ error: 'Member schema not deployed yet' });
    }

    let member = await getCurrentMember(req);
    if (!member && req.user && req.user.oid) {
      member = await autoCreateMember(req);
    }
    if (!member) return res.status(404).json({ error: 'Member record not found' });
    if (member.Status === 'inactive') {
      return res.status(403).json({ error: 'Your account is inactive. Contact an administrator to be re-invited.' });
    }

    if (member.CompanyId && await tableExists(pool, 'Companies')) {
      const co = await pool.request()
        .input('cid', sql.Int, member.CompanyId)
        .query('SELECT CompanyName FROM dbo.Companies WHERE Id = @cid');
      if (co.recordset.length > 0) member.CompanyName = co.recordset[0].CompanyName;
    }

    let permissions = [];
    if ((await tableExists(pool, 'ProjectMembers')) && (await tableExists(pool, 'RoleTemplatePermissions'))) {
      const perms = await pool.request()
        .input('memberId', sql.Int, member.Id)
        .query(`
          SELECT pm.ProjectId, rtp.Module, rtp.AccessLevel
          FROM dbo.ProjectMembers pm
          JOIN dbo.RoleTemplatePermissions rtp ON pm.RoleTemplateId = rtp.RoleTemplateId
          WHERE pm.MemberId = @memberId
        `);
      permissions = perms.recordset;
    }

    res.json({ member, permissions });
  } catch (err) {
    console.error('GET /api/members/me error:', err);
    res.status(500).json({ error: err.message });
  }
});

let settingsTableEnsured = false;
async function ensureMemberSettingsTable() {
  if (settingsTableEnsured) return;
  const pool = await getPool();
  if (await tableExists(pool, 'MemberSettings')) {
    settingsTableEnsured = true;
    return;
  }
  await pool.request().query(`
    CREATE TABLE dbo.MemberSettings (
      Id                          INT IDENTITY(1,1) PRIMARY KEY,
      MemberId                    INT NOT NULL,
      EmailNotificationsEnabled   BIT NOT NULL DEFAULT 1,
      InAppNotificationsEnabled   BIT NOT NULL DEFAULT 1,
      Preferences                 NVARCHAR(MAX) NULL,
      ModifiedAt                  DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
      CONSTRAINT UQ_MemberSettings_MemberId UNIQUE (MemberId),
      CONSTRAINT FK_MemberSettings_Member FOREIGN KEY (MemberId) REFERENCES dbo.Members(Id)
    )
  `);
  await pool.request().query('CREATE INDEX IX_MemberSettings_MemberId ON dbo.MemberSettings(MemberId)');
  console.log('Created MemberSettings table');
  settingsTableEnsured = true;
}

// GET /api/members/me/photo
router.get('/me/photo', async (req, res) => {
  try {
    if (!req.user || !req.user.oid) return res.status(401).json({ error: 'Authentication required' });
    if (!graph || !graph.isGraphConfigured() || !graph.getUserPhoto) {
      return res.status(404).json({ error: 'Graph API not configured' });
    }
    const dataUri = await graph.getUserPhoto(req.user.oid);
    if (!dataUri) return res.status(404).json({ error: 'No photo available' });
    res.json({ photo: dataUri });
  } catch (err) {
    console.error('GET /api/members/me/photo error:', err);
    res.status(404).json({ error: 'Photo not available' });
  }
});

// GET /api/members/:id/photo - fetch Azure AD photo for a member by Member Id
router.get('/:id/photo', async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (!graph || !graph.isGraphConfigured() || !graph.getUserPhoto) {
      return res.status(404).json({ error: 'Graph API not configured', reason: 'graph_config' });
    }
    const memberId = parseInt(req.params.id, 10);
    if (!Number.isInteger(memberId) || memberId <= 0) {
      return res.status(400).json({ error: 'Invalid member ID' });
    }
    const pool = await getPool();
    const r = await pool.request()
      .input('memberId', sql.Int, memberId)
      .query('SELECT AzureAdOid FROM dbo.Members WHERE Id = @memberId');
    if (r.recordset.length === 0) return res.status(404).json({ error: 'Member not found', reason: 'member_not_found' });
    const oid = r.recordset[0].AzureAdOid;
    if (!oid || (typeof oid === 'string' && oid.startsWith('pending-'))) {
      return res.status(404).json({ error: 'No photo available', reason: 'member_no_oid' });
    }
    const dataUri = await graph.getUserPhoto(oid);
    if (!dataUri) {
      console.warn(`[members/:id/photo] Graph returned no photo for member ${memberId} (oid=${oid?.substring?.(0, 8)}...)`);
      return res.status(404).json({ error: 'No photo available', reason: 'graph_no_photo' });
    }
    res.json({ photo: dataUri });
  } catch (err) {
    console.error('GET /api/members/:id/photo error:', err.message);
    res.status(404).json({ error: 'Photo not available', reason: err.message });
  }
});

// GET /api/members/me/settings
router.get('/me/settings', async (req, res) => {
  try {
    const member = await getCurrentMember(req);
    if (!member) return res.status(404).json({ error: 'Member not found' });

    await ensureMemberSettingsTable();
    const pool = await getPool();

    const r = await pool.request()
      .input('memberId', sql.Int, member.Id)
      .query('SELECT * FROM dbo.MemberSettings WHERE MemberId = @memberId');

    if (r.recordset.length === 0) {
      return res.json({
        emailNotificationsEnabled: true,
        inAppNotificationsEnabled: true,
        preferences: {},
      });
    }

    const row = r.recordset[0];
    let prefs = {};
    try { prefs = row.Preferences ? JSON.parse(row.Preferences) : {}; } catch (_) {}
    res.json({
      emailNotificationsEnabled: row.EmailNotificationsEnabled,
      inAppNotificationsEnabled: row.InAppNotificationsEnabled,
      preferences: prefs,
    });
  } catch (err) {
    console.error('GET /api/members/me/settings error:', err);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/members/me/settings
router.put('/me/settings', async (req, res) => {
  try {
    const member = await getCurrentMember(req);
    if (!member) return res.status(404).json({ error: 'Member not found' });

    await ensureMemberSettingsTable();
    const pool = await getPool();

    const { emailNotificationsEnabled, inAppNotificationsEnabled, preferences } = req.body;
    const prefsJson = preferences != null ? JSON.stringify(preferences) : null;

    await pool.request()
      .input('memberId', sql.Int, member.Id)
      .input('emailNotif', sql.Bit, emailNotificationsEnabled != null ? emailNotificationsEnabled : true)
      .input('inAppNotif', sql.Bit, inAppNotificationsEnabled != null ? inAppNotificationsEnabled : true)
      .input('prefs', sql.NVarChar(sql.MAX), prefsJson)
      .query(`
        MERGE dbo.MemberSettings AS t
        USING (SELECT @memberId AS MemberId) AS s ON t.MemberId = s.MemberId
        WHEN NOT MATCHED THEN
          INSERT (MemberId, EmailNotificationsEnabled, InAppNotificationsEnabled, Preferences, ModifiedAt)
          VALUES (@memberId, @emailNotif, @inAppNotif, @prefs, GETUTCDATE())
        WHEN MATCHED THEN
          UPDATE SET EmailNotificationsEnabled = @emailNotif,
                     InAppNotificationsEnabled = @inAppNotif,
                     Preferences = COALESCE(@prefs, t.Preferences),
                     ModifiedAt = GETUTCDATE();
      `);

    res.json({
      emailNotificationsEnabled: emailNotificationsEnabled != null ? emailNotificationsEnabled : true,
      inAppNotificationsEnabled: inAppNotificationsEnabled != null ? inAppNotificationsEnabled : true,
      preferences: preferences || {},
    });
  } catch (err) {
    console.error('PUT /api/members/me/settings error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/members/by-project/:projectId -- efficient fetch of members assigned to a project
router.get('/by-project/:projectId', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'ProjectMembers')) || !(await tableExists(pool, 'Members'))) {
      return res.json([]);
    }
    const hasRoleTemplates = await tableExists(pool, 'RoleTemplates');
    const r = await pool.request()
      .input('projectId', sql.Int, req.params.projectId)
      .query(`
        SELECT pm.Id, pm.MemberId, pm.RoleTemplateId, pm.AddedBy, pm.AddedAt,
               m.Email AS MemberEmail, m.DisplayName AS MemberName, m.CompanyId,
               m.AzureAdOid AS MemberAzureAdOid
               ${hasRoleTemplates ? ", rt.Name AS RoleName" : ", NULL AS RoleName"}
        FROM dbo.ProjectMembers pm
        JOIN dbo.Members m ON pm.MemberId = m.Id
        ${hasRoleTemplates ? "JOIN dbo.RoleTemplates rt ON pm.RoleTemplateId = rt.Id" : ""}
        WHERE pm.ProjectId = @projectId
        ORDER BY m.DisplayName
      `);
    res.json(r.recordset);
  } catch (err) {
    console.error('GET /api/members/by-project/:projectId error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/members/for-project/:projectId -- members eligible to be added (same company as project)
router.get('/for-project/:projectId', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'Members'))) return res.json([]);

    const proj = await pool.request()
      .input('projectId', sql.Int, req.params.projectId)
      .query('SELECT CompanyId FROM dbo.Projects WHERE Id = @projectId');
    if (proj.recordset.length === 0) return res.status(404).json({ error: 'Project not found' });
    const projectCompanyId = proj.recordset[0].CompanyId;

    let query = `
      SELECT m.Id, m.Email, m.DisplayName, m.CompanyId, c.CompanyName
      FROM dbo.Members m
      LEFT JOIN dbo.Companies c ON m.CompanyId = c.Id
      WHERE m.Status = 'active'
    `;
    if (projectCompanyId) {
      query += ' AND m.CompanyId = @companyId';
    }
    query += ' ORDER BY m.DisplayName';

    const req2 = pool.request();
    if (projectCompanyId) req2.input('companyId', sql.Int, projectCompanyId);
    const r = await req2.query(query);
    res.json(r.recordset);
  } catch (err) {
    console.error('GET /api/members/for-project/:projectId error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/members
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'Members'))) return res.json([]);

    const admin = await isAccountAdmin(req);
    let query = `
      SELECT m.*, c.CompanyName
      FROM dbo.Members m
      LEFT JOIN dbo.Companies c ON m.CompanyId = c.Id
    `;
    if (!admin) {
      const me = await getCurrentMember(req);
      if (me && me.CompanyId) {
        query += ' WHERE m.CompanyId = @companyId';
        const r = await pool.request()
          .input('companyId', sql.Int, me.CompanyId)
          .query(query + ' ORDER BY m.DisplayName');
        return res.json(r.recordset);
      }
    }
    const r = await pool.request().query(query + ' ORDER BY m.DisplayName');
    res.json(r.recordset);
  } catch (err) {
    console.error('GET /api/members error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/members/:id
router.get('/:id', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'Members'))) return res.status(404).json({ error: 'Member schema not deployed yet' });

    const r = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`
        SELECT m.*, c.CompanyName
        FROM dbo.Members m LEFT JOIN dbo.Companies c ON m.CompanyId = c.Id
        WHERE m.Id = @id
      `);
    if (r.recordset.length === 0) return res.status(404).json({ error: 'Member not found' });
    const member = r.recordset[0];

    // Restrict access: account admin, same company, or self only
    if (await isAccountAdmin(req)) {
      return res.json(member);
    }
    const me = await getCurrentMember(req);
    if (me && me.Id === parseInt(req.params.id, 10)) {
      return res.json(member);
    }
    if (req.companyId != null && member.CompanyId != null && member.CompanyId === req.companyId) {
      return res.json(member);
    }
    return res.status(403).json({ error: 'Access denied to this member' });
  } catch (err) {
    console.error('GET /api/members/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

async function autoCreateMember(req) {
  if (!req.user || !req.user.oid) return null;
  const pool = await getPool();
  if (!(await tableExists(pool, 'Members'))) return null;
  const email = req.user.email || req.user.username || '';
  const tid = req.user.tid || null;

  let companyId = null;
  if (tid) {
    const co = await pool.request()
      .input('tid', sql.NVarChar(100), tid)
      .query('SELECT Id FROM dbo.Companies WHERE AzureTenantId = @tid');
    if (co.recordset.length > 0) companyId = co.recordset[0].Id;
  }

  const result = await pool.request()
    .input('oid', sql.NVarChar(100), req.user.oid)
    .input('email', sql.NVarChar(256), email)
    .input('displayName', sql.NVarChar(256), req.user.name || email)
    .input('companyId', sql.Int, companyId)
    .query(`
      INSERT INTO dbo.Members (AzureAdOid, Email, DisplayName, CompanyId, AccountRole, MemberType, Status, LastLoginAt)
      OUTPUT INSERTED.*
      VALUES (@oid, @email, @displayName, @companyId, 'member', 'internal', 'active', GETUTCDATE())
    `);
  return result.recordset[0] || null;
}

// POST /api/members (create/invite)
// Only completes if the invitation email is successfully sent (or user already exists in Azure AD).
router.post('/', async (req, res) => {
  try {
    const pool0 = await getPool();
    if (!(await tableExists(pool0, 'Members'))) return res.status(503).json({ error: 'Member schema not deployed yet' });

    const admin = await isAccountAdmin(req);
    if (!admin) return res.status(403).json({ error: 'Account admin required' });

    const { email, displayName, firstName, lastName, companyId, accountRole, memberType } = req.body;
    if (!email) return res.status(400).json({ error: 'Email is required' });

    if (!graph || !graph.isGraphConfigured()) {
      return res.status(503).json({ error: 'Azure AD / Graph API is not configured. Cannot send invitations.' });
    }

    const pool = await getPool();

    // Auto-detect member type
    const tenantDomains = (process.env.TENANT_DOMAINS || 'intelireviews.com,intelisolutionsllc.onmicrosoft.com')
      .split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
    const emailDomain = (email.split('@')[1] || '').toLowerCase();
    const autoType = tenantDomains.includes(emailDomain) ? 'internal' : 'guest';
    const type = memberType || autoType;

    let oid = null;
    let inviteSent = false;
    let inviteRedeemUrl = null;

    // Step A: Create B2B invitation (sendInvitationMessage=false, we send our own email)
    try {
      const invitation = await graph.inviteGuest(email, REDIRECT_URL);
      oid = invitation.invitedUser?.id || null;
      inviteRedeemUrl = invitation.inviteRedeemUrl || null;
      console.log(`B2B invitation created for ${email}, OID: ${oid}, status: ${invitation.status}`);
    } catch (e) {
      console.warn(`B2B invite failed for ${email}: ${e.message}`);
      if (e.message && e.message.includes('already exists')) {
        try {
          const existing = await graph.getUserByEmailOrUpn(email);
          if (existing) oid = existing.id;
        } catch (_) {}
        if (oid) {
          // Try resetRedemption to get a fresh redeemUrl
          try {
            const invitation = await graph.inviteGuest(email, REDIRECT_URL, null, { resetRedemption: true });
            inviteRedeemUrl = invitation.inviteRedeemUrl || null;
          } catch (e2) {
            console.warn(`resetRedemption failed for ${email}: ${e2.message}`);
            // User exists, can log in -- we'll still send an email with the app URL
            inviteRedeemUrl = REDIRECT_URL;
          }
        }
      }
      if (!oid) {
        return res.status(502).json({ error: `Failed to send invitation to ${email}. ${e.message}` });
      }
    }

    // Step B: Send our own invitation email via Graph sendMail
    const senderUpn = process.env.INVITE_SENDER_EMAIL || 'admin@intelireviews.com';
    const acceptUrl = inviteRedeemUrl || REDIRECT_URL;
    try {
      await graph.sendMail(senderUpn, email, 'You have been invited to InteliPlanning', `
        <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;">
          <h2 style="color:#1a73e8;margin-bottom:16px;">You're invited to InteliPlanning</h2>
          <p>Hi,</p>
          <p>You have been invited to join <strong>InteliPlanning</strong> by <strong>${req.user.name || req.user.username || 'an administrator'}</strong>.</p>
          <p>Click the button below to accept the invitation and get started:</p>
          <p style="text-align:center;margin:32px 0;">
            <a href="${acceptUrl}" style="background-color:#1a73e8;color:#fff;padding:12px 32px;text-decoration:none;border-radius:6px;font-size:16px;display:inline-block;">
              Accept Invitation
            </a>
          </p>
          <p style="color:#666;font-size:13px;">If the button doesn't work, copy and paste this link into your browser:<br>
            <a href="${acceptUrl}" style="color:#1a73e8;word-break:break-all;">${acceptUrl}</a>
          </p>
          <hr style="border:none;border-top:1px solid #eee;margin:24px 0;">
          <p style="color:#999;font-size:12px;">This invitation was sent from InteliPlanning. If you didn't expect this, you can ignore this email.</p>
        </div>
      `);
      inviteSent = true;
      console.log(`Invitation email sent to ${email} from ${senderUpn}`);
    } catch (e) {
      console.error(`Failed to send invitation email to ${email}: ${e.message}`);
      inviteSent = false;
    }

    // Step 4: Save to database (only reached if we have a valid OID)
    const initialStatus = 'invited';

    const result = await pool.request()
      .input('oid', sql.NVarChar(100), oid)
      .input('email', sql.NVarChar(256), email.trim())
      .input('displayName', sql.NVarChar(256), displayName || email)
      .input('firstName', sql.NVarChar(100), firstName || null)
      .input('lastName', sql.NVarChar(100), lastName || null)
      .input('companyId', sql.Int, companyId || null)
      .input('accountRole', sql.NVarChar(50), accountRole || 'member')
      .input('memberType', sql.NVarChar(20), type)
      .input('status', sql.NVarChar(20), initialStatus)
      .input('invitedBy', sql.NVarChar(256), req.user.username || req.user.email || '')
      .query(`
        MERGE dbo.Members AS t
        USING (SELECT @email AS Email) AS s ON LOWER(t.Email) = LOWER(s.Email)
        WHEN NOT MATCHED THEN
          INSERT (AzureAdOid, Email, DisplayName, FirstName, LastName, CompanyId, AccountRole, MemberType, Status, InvitedBy, InvitedAt)
          VALUES (@oid, @email, @displayName, @firstName, @lastName, @companyId, @accountRole, @memberType, @status, @invitedBy, GETUTCDATE())
        WHEN MATCHED THEN
          UPDATE SET AzureAdOid = CASE WHEN @oid NOT LIKE 'pending-%' THEN @oid ELSE t.AzureAdOid END,
                     DisplayName = COALESCE(@displayName, t.DisplayName),
                     CompanyId = COALESCE(@companyId, t.CompanyId),
                     AccountRole = COALESCE(@accountRole, t.AccountRole),
                     MemberType = COALESCE(@memberType, t.MemberType),
                     Status = CASE WHEN t.Status = 'inactive' THEN 'invited' ELSE t.Status END,
                     InvitedBy = @invitedBy,
                     InvitedAt = GETUTCDATE(),
                     ModifiedAt = GETUTCDATE()
        OUTPUT INSERTED.*;
      `);

    const member = result.recordset[0];
    const message = inviteSent
      ? `Invitation email sent to ${email} (check spam/junk if not received)`
      : `${email} added — invitation email may not have been delivered, share the accept link manually if needed`;

    res.status(201).json({ ...member, _inviteStatus: { inviteSent, inviteRedeemUrl, message } });
  } catch (err) {
    console.error('POST /api/members error:', err);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/members/:id
router.put('/:id', async (req, res) => {
  try {
    const pool0 = await getPool();
    if (!(await tableExists(pool0, 'Members'))) return res.status(503).json({ error: 'Member schema not deployed yet' });

    const admin = await isAccountAdmin(req);
    if (!admin) return res.status(403).json({ error: 'Account admin required' });

    const { displayName, firstName, lastName, companyId, accountRole, memberType, status } = req.body;
    const pool = await getPool();

    const r = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('displayName', sql.NVarChar(256), displayName || null)
      .input('firstName', sql.NVarChar(100), firstName || null)
      .input('lastName', sql.NVarChar(100), lastName || null)
      .input('companyId', sql.Int, companyId != null ? companyId : null)
      .input('accountRole', sql.NVarChar(50), accountRole || null)
      .input('memberType', sql.NVarChar(20), memberType || null)
      .input('status', sql.NVarChar(20), status || null)
      .query(`
        UPDATE dbo.Members SET
          DisplayName = COALESCE(@displayName, DisplayName),
          FirstName = COALESCE(@firstName, FirstName),
          LastName = COALESCE(@lastName, LastName),
          CompanyId = COALESCE(@companyId, CompanyId),
          AccountRole = COALESCE(@accountRole, AccountRole),
          MemberType = COALESCE(@memberType, MemberType),
          Status = COALESCE(@status, Status),
          ModifiedAt = GETUTCDATE()
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);

    if (r.recordset.length === 0) return res.status(404).json({ error: 'Member not found' });
    res.json(r.recordset[0]);
  } catch (err) {
    console.error('PUT /api/members/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/members/:id -- soft delete (set inactive) + remove from Azure AD groups
router.delete('/:id', async (req, res) => {
  try {
    const pool0 = await getPool();
    if (!(await tableExists(pool0, 'Members'))) return res.status(503).json({ error: 'Member schema not deployed yet' });

    const admin = await isAccountAdmin(req);
    if (!admin) return res.status(403).json({ error: 'Account admin required' });

    const pool = await getPool();
    const r = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query("UPDATE dbo.Members SET Status = 'inactive', ModifiedAt = GETUTCDATE() OUTPUT INSERTED.* WHERE Id = @id");
    if (r.recordset.length === 0) return res.status(404).json({ error: 'Member not found' });

    const member = r.recordset[0];
    let groupsRemoved = [];

    // Remove from all Azure AD groups so the user can no longer access resources
    if (member.AzureAdOid && !member.AzureAdOid.startsWith('pending-') && graph && graph.isGraphConfigured() && graph.removeUserFromAllGroups) {
      try {
        groupsRemoved = await graph.removeUserFromAllGroups(member.AzureAdOid);
        console.log(`Deactivated ${member.Email}: removed from ${groupsRemoved.filter(g => g.removed).length} Azure AD groups`);
      } catch (e) {
        console.warn(`Could not remove ${member.Email} from Azure AD groups: ${e.message}`);
      }
    }

    res.json({ message: 'Member deactivated', member, groupsRemoved });
  } catch (err) {
    console.error('DELETE /api/members/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/members/:id/projects
router.get('/:id/projects', async (req, res) => {
  try {
    const pool = await getPool();
    if (!(await tableExists(pool, 'ProjectMembers'))) return res.json([]);

    const hasRoleTemplates = await tableExists(pool, 'RoleTemplates');
    const r = await pool.request()
      .input('memberId', sql.Int, req.params.id)
      .query(`
        SELECT pm.*, p.Plant AS ProjectName, p.ProjectNumber
               ${hasRoleTemplates ? ", rt.Name AS RoleName" : ", NULL AS RoleName"}
        FROM dbo.ProjectMembers pm
        JOIN dbo.Projects p ON pm.ProjectId = p.Id
        ${hasRoleTemplates ? "JOIN dbo.RoleTemplates rt ON pm.RoleTemplateId = rt.Id" : ""}
        WHERE pm.MemberId = @memberId
        ORDER BY p.Plant
      `);
    res.json(r.recordset);
  } catch (err) {
    console.error('GET /api/members/:id/projects error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/members/:id/projects
router.post('/:id/projects', async (req, res) => {
  try {
    if (!(await isProjectAdminOrAccountAdmin(req))) {
      return res.status(403).json({ error: 'Only project admins or account admins can add members to projects' });
    }
    const { projectId, roleTemplateId } = req.body;
    if (!projectId || !roleTemplateId) {
      return res.status(400).json({ error: 'projectId and roleTemplateId are required' });
    }
    const pool = await getPool();
    if (!(await tableExists(pool, 'ProjectMembers')) || !(await tableExists(pool, 'Members'))) {
      return res.status(503).json({ error: 'Member schema not deployed yet' });
    }

    // Enforce company isolation: member's company must match project's company
    const check = await pool.request()
      .input('memberId', sql.Int, req.params.id)
      .input('projectId', sql.Int, projectId)
      .query(`
        SELECT m.CompanyId AS MemberCompany, p.CompanyId AS ProjectCompany
        FROM dbo.Members m, dbo.Projects p
        WHERE m.Id = @memberId AND p.Id = @projectId
      `);
    if (check.recordset.length === 0) {
      return res.status(404).json({ error: 'Member or project not found' });
    }
    const { MemberCompany, ProjectCompany } = check.recordset[0];
    if (ProjectCompany && MemberCompany && MemberCompany !== ProjectCompany) {
      return res.status(403).json({ error: 'Member must belong to the same company as the project' });
    }

    const r = await pool.request()
      .input('projectId', sql.Int, projectId)
      .input('memberId', sql.Int, req.params.id)
      .input('roleId', sql.Int, roleTemplateId)
      .input('addedBy', sql.NVarChar(256), req.user.username || req.user.email || '')
      .query(`
        MERGE dbo.ProjectMembers AS t
        USING (SELECT @projectId AS ProjectId, @memberId AS MemberId) AS s
          ON t.ProjectId = s.ProjectId AND t.MemberId = s.MemberId
        WHEN NOT MATCHED THEN
          INSERT (ProjectId, MemberId, RoleTemplateId, AddedBy) VALUES (@projectId, @memberId, @roleId, @addedBy)
        WHEN MATCHED THEN
          UPDATE SET RoleTemplateId = @roleId
        OUTPUT INSERTED.*;
      `);
    res.status(201).json(r.recordset[0]);
  } catch (err) {
    console.error('POST /api/members/:id/projects error:', err);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/members/:id/projects/:pid
router.put('/:id/projects/:pid', async (req, res) => {
  try {
    if (!(await isProjectAdminOrAccountAdmin(req))) {
      return res.status(403).json({ error: 'Only project admins or account admins can update project membership' });
    }
    const { roleTemplateId } = req.body;
    if (!roleTemplateId) return res.status(400).json({ error: 'roleTemplateId is required' });
    const pool = await getPool();
    if (!(await tableExists(pool, 'ProjectMembers'))) return res.status(503).json({ error: 'Member schema not deployed yet' });
    const r = await pool.request()
      .input('projectId', sql.Int, req.params.pid)
      .input('memberId', sql.Int, req.params.id)
      .input('roleId', sql.Int, roleTemplateId)
      .query(`
        UPDATE dbo.ProjectMembers SET RoleTemplateId = @roleId
        OUTPUT INSERTED.*
        WHERE ProjectId = @projectId AND MemberId = @memberId
      `);
    if (r.recordset.length === 0) return res.status(404).json({ error: 'Assignment not found' });
    res.json(r.recordset[0]);
  } catch (err) {
    console.error('PUT /api/members/:id/projects/:pid error:', err);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/members/:id/projects/:pid
router.delete('/:id/projects/:pid', async (req, res) => {
  try {
    if (!(await isProjectAdminOrAccountAdmin(req))) {
      return res.status(403).json({ error: 'Only project admins or account admins can remove members from projects' });
    }
    const pool = await getPool();
    if (!(await tableExists(pool, 'ProjectMembers'))) return res.status(503).json({ error: 'Member schema not deployed yet' });
    await pool.request()
      .input('projectId', sql.Int, req.params.pid)
      .input('memberId', sql.Int, req.params.id)
      .query('DELETE FROM dbo.ProjectMembers WHERE ProjectId = @projectId AND MemberId = @memberId');
    res.json({ message: 'Removed from project' });
  } catch (err) {
    console.error('DELETE /api/members/:id/projects/:pid error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/members/bulk-invite
router.post('/bulk-invite', async (req, res) => {
  try {
    const pool0 = await getPool();
    if (!(await tableExists(pool0, 'Members'))) return res.status(503).json({ error: 'Member schema not deployed yet' });

    const admin = await isAccountAdmin(req);
    if (!admin) return res.status(403).json({ error: 'Account admin required' });

    const { emails, companyId, projectId, roleTemplateId } = req.body;
    if (!Array.isArray(emails) || emails.length === 0) {
      return res.status(400).json({ error: 'emails array is required' });
    }

    const results = [];
    for (const email of emails) {
      try {
        const fakeReq = { user: req.user, body: { email, companyId, memberType: 'guest' } };
        const pool = await getPool();
        let oid = `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`;

        if (graph && graph.isGraphConfigured()) {
          try {
            const invitation = await graph.inviteGuest(email, REDIRECT_URL);
            oid = invitation.invitedUser?.id || oid;
          } catch (_) {}
        }

        const r = await pool.request()
          .input('oid', sql.NVarChar(100), oid)
          .input('email', sql.NVarChar(256), email.trim())
          .input('companyId', sql.Int, companyId || null)
          .input('invitedBy', sql.NVarChar(256), req.user.username || req.user.email || '')
          .query(`
            MERGE dbo.Members AS t
            USING (SELECT @email AS Email) AS s ON LOWER(t.Email) = LOWER(s.Email)
            WHEN NOT MATCHED THEN
              INSERT (AzureAdOid, Email, DisplayName, CompanyId, MemberType, Status, InvitedBy, InvitedAt)
              VALUES (@oid, @email, @email, @companyId, 'guest', 'pending_invitation', @invitedBy, GETUTCDATE())
            OUTPUT INSERTED.Id;
          `);

        const memberId = r.recordset[0]?.Id;
        if (memberId && projectId && roleTemplateId) {
          await pool.request()
            .input('projectId', sql.Int, projectId)
            .input('memberId', sql.Int, memberId)
            .input('roleId', sql.Int, roleTemplateId)
            .input('addedBy', sql.NVarChar(256), req.user.username || '')
            .query(`
              MERGE dbo.ProjectMembers AS t
              USING (SELECT @projectId AS ProjectId, @memberId AS MemberId) AS s
                ON t.ProjectId = s.ProjectId AND t.MemberId = s.MemberId
              WHEN NOT MATCHED THEN
                INSERT (ProjectId, MemberId, RoleTemplateId, AddedBy) VALUES (@projectId, @memberId, @roleId, @addedBy);
            `);
        }

        results.push({ email, success: true, memberId });
      } catch (e) {
        results.push({ email, success: false, error: e.message });
      }
    }

    res.status(201).json({ results });
  } catch (err) {
    console.error('POST /api/members/bulk-invite error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
module.exports.isAccountAdmin = isAccountAdmin;
module.exports.getCurrentMember = getCurrentMember;
