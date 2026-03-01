/**
 * Permission middleware.
 * Checks the current user's role-based access for a specific module at a given level.
 *
 * Usage: router.get('/api/documents', requirePermission('documents', 'view'), handler)
 *
 * Access hierarchy: none < view < create < edit < admin
 * Account admins bypass all checks.
 */
const { getPool, sql } = require('../db');

const LEVEL_HIERARCHY = { none: 0, view: 1, create: 2, edit: 3, admin: 4 };

function hasAccess(granted, required) {
  return (LEVEL_HIERARCHY[granted] || 0) >= (LEVEL_HIERARCHY[required] || 0);
}

function requirePermission(module, requiredLevel) {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      if (!req.user.oid) {
        if (process.env.NODE_ENV !== 'production') return next();
        return res.status(401).json({ error: 'Authentication required' });
      }

      const pool = await getPool();

      const membersExists = await pool.request().query(
        "SELECT OBJECT_ID('dbo.Members', 'U') AS tid"
      );
      const hasMembersTable = membersExists.recordset[0].tid != null;

      if (hasMembersTable) {
        const emailOrUsername = req.user.email || req.user.username || '';

        // Account admin bypasses all permission checks
        if (await isAccountAdminByOidOrEmail(pool, req.user.oid, emailOrUsername)) {
          return next();
        }

        // Users with accessible project IDs (from ProjectMembers / GuestProject)
        // can view the project list without further checks.
        if (module === 'projects' && requiredLevel === 'view' && req.accessibleProjectIds && req.accessibleProjectIds.length > 0) {
          const projectId = req.query.projectId || req.params.projectId || req.params.id || req.body?.projectId || req.query.ProjectId;
          if (!projectId) return next();
          if (req.accessibleProjectIds.includes(parseInt(projectId, 10))) return next();
        }

        // Resolve member ID for RBAC permission checks (by OID first, then email)
        const memberId = await resolveMemberId(pool, req.user.oid, emailOrUsername);

        if (memberId) {
          const projectId = req.query.projectId || req.params.projectId || req.body?.projectId || req.query.ProjectId;
          const pmExists = await pool.request().query("SELECT OBJECT_ID('dbo.ProjectMembers', 'U') AS tid");
          const rtpExists = await pool.request().query("SELECT OBJECT_ID('dbo.RoleTemplatePermissions', 'U') AS tid");

          if (pmExists.recordset[0].tid != null && rtpExists.recordset[0].tid != null) {
            if (!projectId) {
              const anyAccess = await pool.request()
                .input('memberId', sql.Int, memberId)
                .input('module', sql.NVarChar(50), module)
                .query(`
                  SELECT TOP 1 rtp.AccessLevel
                  FROM dbo.ProjectMembers pm
                  JOIN dbo.RoleTemplatePermissions rtp ON rtp.RoleTemplateId = pm.RoleTemplateId
                  WHERE pm.MemberId = @memberId AND rtp.Module = @module
                  ORDER BY
                    CASE rtp.AccessLevel
                      WHEN 'admin' THEN 4 WHEN 'edit' THEN 3
                      WHEN 'create' THEN 2 WHEN 'view' THEN 1 ELSE 0
                    END DESC
                `);
              if (anyAccess.recordset.length > 0 && hasAccess(anyAccess.recordset[0].AccessLevel, requiredLevel)) {
                return next();
              }
            } else {
              const access = await pool.request()
                .input('memberId', sql.Int, memberId)
                .input('projectId', sql.Int, parseInt(projectId, 10))
                .input('module', sql.NVarChar(50), module)
                .query(`
                  SELECT rtp.AccessLevel
                  FROM dbo.ProjectMembers pm
                  JOIN dbo.RoleTemplatePermissions rtp ON rtp.RoleTemplateId = pm.RoleTemplateId
                  WHERE pm.MemberId = @memberId AND pm.ProjectId = @projectId AND rtp.Module = @module
                `);
              if (access.recordset.length > 0 && hasAccess(access.recordset[0].AccessLevel, requiredLevel)) {
                return next();
              }
            }
          }
        }
      }

      if (!hasMembersTable) {
        return next();
      }

      return res.status(403).json({ error: `Insufficient permission: ${module} requires ${requiredLevel}` });
    } catch (err) {
      console.error('Permission check error:', err);
      return res.status(500).json({ error: 'Permission check failed' });
    }
  };
}

// ---------------------------------------------------------------------------
// Helpers shared by requirePermission and requireCompanyAccess
// ---------------------------------------------------------------------------

/** Check if user is account admin by OID or email. */
async function isAccountAdminByOidOrEmail(pool, oid, email) {
  const adminParts = ["SELECT 1 FROM dbo.Members WHERE AzureAdOid = @oid AND AccountRole = 'account_admin'"];
  const appAdminExists = await pool.request().query("SELECT OBJECT_ID('dbo.AppAdmin', 'U') AS tid");
  if (appAdminExists.recordset[0].tid != null) {
    adminParts.push("SELECT 1 FROM dbo.AppAdmin WHERE AzureAdOid = @oid");
  }
  const adminCheck = await pool.request()
    .input('oid', sql.NVarChar(100), oid)
    .query(adminParts.join(' UNION ALL '));
  if (adminCheck.recordset.length > 0) return true;

  if (email) {
    const emailAdmin = await pool.request()
      .input('email', sql.NVarChar(200), email)
      .query("SELECT 1 FROM dbo.Members WHERE Email = @email AND AccountRole = 'account_admin'");
    if (emailAdmin.recordset.length > 0) return true;
  }
  return false;
}

/** Resolve the Members.Id for RBAC lookups (OID first, then email). */
async function resolveMemberId(pool, oid, email) {
  if (oid) {
    const r = await pool.request()
      .input('oid', sql.NVarChar(100), oid)
      .query('SELECT Id FROM dbo.Members WHERE AzureAdOid = @oid');
    if (r.recordset.length > 0) return r.recordset[0].Id;
  }
  if (email) {
    const r = await pool.request()
      .input('email', sql.NVarChar(200), email)
      .query('SELECT Id FROM dbo.Members WHERE Email = @email');
    if (r.recordset.length > 0) return r.recordset[0].Id;
  }
  return null;
}

/**
 * Populate req.accessibleProjectIds from GuestProject entries (by OID or email).
 * This covers the legacy guest-invite flow.
 */
async function addGuestProjectIds(pool, req, ids) {
  const guestProjExists = await pool.request().query("SELECT OBJECT_ID('dbo.GuestProject', 'U') AS tid");
  if (guestProjExists.recordset[0].tid == null) return;
  const emailOrUsername = req.user.email || req.user.username || '';
  if (req.user.oid) {
    const r = await pool.request().input('oid', sql.NVarChar(100), req.user.oid)
      .query('SELECT ProjectId FROM dbo.GuestProject WHERE AzureAdOid = @oid');
    for (const row of r.recordset) ids.add(row.ProjectId);
  }
  if (emailOrUsername) {
    const r = await pool.request().input('email', sql.NVarChar(256), emailOrUsername)
      .query('SELECT ProjectId FROM dbo.GuestProject WHERE LOWER(Email) = LOWER(@email)');
    for (const row of r.recordset) ids.add(row.ProjectId);
  }
}

/**
 * Populate req.accessibleProjectIds from ProjectMembers entries.
 * This covers users who have been added to a project team.
 */
async function addMemberProjectIds(pool, memberId, ids) {
  const pmExists = await pool.request().query("SELECT OBJECT_ID('dbo.ProjectMembers', 'U') AS tid");
  if (pmExists.recordset[0].tid == null) return;
  const r = await pool.request()
    .input('memberId', sql.Int, memberId)
    .query('SELECT DISTINCT ProjectId FROM dbo.ProjectMembers WHERE MemberId = @memberId');
  for (const row of r.recordset) ids.add(row.ProjectId);
}

/**
 * For a given member, build the full set of accessible project IDs
 * (union of GuestProject + ProjectMembers).
 */
async function resolveAccessibleProjectIds(pool, req, memberId) {
  const ids = new Set();
  await addGuestProjectIds(pool, req, ids);
  if (memberId) {
    await addMemberProjectIds(pool, memberId, ids);
  }
  if (ids.size > 0) {
    req.accessibleProjectIds = [...ids];
    req.guestProjectIds = req.accessibleProjectIds; // backward compat
  }
}

// ---------------------------------------------------------------------------
// requireCompanyAccess
// ---------------------------------------------------------------------------

/**
 * Middleware that resolves the user's CompanyId and validates project ownership.
 * Sets req.companyId, req.isAdmin, and req.accessibleProjectIds for downstream use.
 * Account admins / AppAdmins bypass company checks.
 *
 * For users in the Members table WITHOUT a CompanyId (e.g. external guests added
 * to a project team), access is granted based on their ProjectMembers / GuestProject
 * entries.
 */
function requireCompanyAccess() {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      // Dev mode without real token: resolve by email, best-effort
      if (!req.user.oid && process.env.NODE_ENV !== 'production') {
        const emailOrUsername = req.user.email || req.user.username || '';
        const adminEmails = (process.env.APP_ADMIN_EMAIL || '')
          .split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
        req.isAdmin = adminEmails.length > 0 && emailOrUsername
          && adminEmails.includes(emailOrUsername.toLowerCase());

        if (emailOrUsername) {
          try {
            const pool = await getPool();
            const membersExists = await pool.request().query(
              "SELECT OBJECT_ID('dbo.Members', 'U') AS tid"
            );
            if (membersExists.recordset[0].tid != null) {
              const member = await pool.request()
                .input('email', sql.NVarChar(200), emailOrUsername)
                .query('SELECT CompanyId FROM dbo.Members WHERE Email = @email');
              if (member.recordset.length > 0 && member.recordset[0].CompanyId) {
                req.companyId = member.recordset[0].CompanyId;
              }
            }
          } catch (_) { /* best-effort */ }
        }
        if (!req.companyId) req.companyId = null;
        return next();
      }

      if (!req.user.oid) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const pool = await getPool();

      const membersExists = await pool.request().query(
        "SELECT OBJECT_ID('dbo.Members', 'U') AS tid"
      );

      if (membersExists.recordset[0].tid != null) {
        const emailOrUsername = req.user.email || req.user.username || '';

        // Account admin / AppAdmin bypass (by OID then email)
        if (await isAccountAdminByOidOrEmail(pool, req.user.oid, emailOrUsername)) {
          req.isAdmin = true;
          // Resolve companyId for admin so routes can filter by company
          const adminMember = await pool.request()
            .input('oid', sql.NVarChar(100), req.user.oid)
            .query('SELECT CompanyId FROM dbo.Members WHERE AzureAdOid = @oid');
          if (adminMember.recordset.length > 0) {
            req.companyId = adminMember.recordset[0].CompanyId;
          }
          return next();
        }

        // Resolve member by OID
        let memberRow = null;
        const byOid = await pool.request()
          .input('oid', sql.NVarChar(100), req.user.oid)
          .query('SELECT Id, CompanyId FROM dbo.Members WHERE AzureAdOid = @oid');
        if (byOid.recordset.length > 0) {
          memberRow = byOid.recordset[0];
        }

        // Fallback: resolve by email (covers invited members with placeholder OIDs)
        if (!memberRow && emailOrUsername) {
          const byEmail = await pool.request()
            .input('email', sql.NVarChar(200), emailOrUsername)
            .query('SELECT Id, CompanyId, AzureAdOid FROM dbo.Members WHERE Email = @email');
          if (byEmail.recordset.length > 0) {
            memberRow = byEmail.recordset[0];
            // Patch placeholder OID so future lookups are faster
            const storedOid = memberRow.AzureAdOid || '';
            if (storedOid.startsWith('pending-') && req.user.oid) {
              pool.request()
                .input('oid', sql.NVarChar(100), req.user.oid)
                .input('id', sql.Int, memberRow.Id)
                .query('UPDATE dbo.Members SET AzureAdOid = @oid WHERE Id = @id')
                .catch(() => {});
            }
          }
        }

        if (memberRow) {
          req.companyId = memberRow.CompanyId || null;
          req.isAdmin = false;

          // Populate accessible project IDs from ProjectMembers + GuestProject
          await resolveAccessibleProjectIds(pool, req, memberRow.Id);

          // Validate project-level access if a projectId is in the request
          const projectId = req.query.projectId || req.query.ProjectId
            || req.params.projectId || req.body?.ProjectId || req.body?.projectId;

          if (projectId) {
            const pid = parseInt(projectId, 10);
            let allowed = false;

            if (req.companyId) {
              const project = await pool.request()
                .input('pid', sql.Int, pid)
                .input('cid', sql.Int, req.companyId)
                .query('SELECT 1 FROM dbo.Projects WHERE Id = @pid AND CompanyId = @cid');
              if (project.recordset.length > 0) allowed = true;
            }

            if (!allowed && req.accessibleProjectIds && req.accessibleProjectIds.includes(pid)) {
              allowed = true;
            }

            if (!allowed) {
              return res.status(403).json({ error: 'Access denied to this project' });
            }
          }

          return next();
        }

        // User not in Members at all -- check GuestProject as last resort
        const guestIds = new Set();
        await addGuestProjectIds(pool, req, guestIds);
        if (guestIds.size > 0) {
          req.accessibleProjectIds = [...guestIds];
          req.guestProjectIds = req.accessibleProjectIds;
          req.isGuestWithProjectAccess = true;
          req.companyId = null;
          return next();
        }
      }

      // If Members table doesn't exist, allow through (schema not deployed yet)
      if (membersExists.recordset[0].tid == null) {
        req.isAdmin = true;
        req.companyId = null;
        return next();
      }

      return res.status(403).json({ error: 'No company association found' });
    } catch (err) {
      console.error('Company access check error:', err);
      return res.status(500).json({ error: 'Company access check failed' });
    }
  };
}

/**
 * Utility for route handlers: when no explicit projectId is in the request,
 * add a SQL condition that restricts rows to projects the user can access.
 *
 * @param {object} req      Express request (must have gone through requireCompanyAccess)
 * @param {object} dbReq    mssql request object (for adding inputs)
 * @param {string[]} conds  Array of SQL conditions to push into
 * @param {string} col      The table-qualified ProjectId column, e.g. 'd.ProjectId'
 */
function addProjectScope(req, dbReq, conds, col) {
  if (req.isAdmin) return;
  const accessIds = req.accessibleProjectIds || req.guestProjectIds;
  if (req.companyId) {
    conds.push(`${col} IN (SELECT Id FROM dbo.Projects WHERE CompanyId = @_scopeCompanyId)`);
    dbReq.input('_scopeCompanyId', sql.Int, req.companyId);
  } else if (accessIds && accessIds.length > 0) {
    const ph = accessIds.map((_, i) => `@_scopePid${i}`).join(',');
    accessIds.forEach((id, i) => { dbReq.input(`_scopePid${i}`, sql.Int, id); });
    conds.push(`${col} IN (${ph})`);
  } else {
    conds.push('1 = 0');
  }
}

module.exports = { requirePermission, requireCompanyAccess, hasAccess, LEVEL_HIERARCHY, addProjectScope };
