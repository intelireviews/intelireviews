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
      // Dev fallback: no oid means no real auth -- allow all
      if (!req.user.oid && process.env.NODE_ENV !== 'production') {
        return next();
      }
      if (!req.user.oid) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const pool = await getPool();

      // Check if the Members table exists (RBAC schema may not be deployed yet)
      const membersExists = await pool.request().query(
        "SELECT OBJECT_ID('dbo.Members', 'U') AS tid"
      );
      const hasMembersTable = membersExists.recordset[0].tid != null;

      if (hasMembersTable) {
        const emailOrUsername = req.user.email || req.user.username || '';

        // Account admin bypasses all permission checks (by OID)
        const adminParts = ["SELECT 1 FROM dbo.Members WHERE AzureAdOid = @oid AND AccountRole = 'account_admin'"];
        const appAdminExists = await pool.request().query("SELECT OBJECT_ID('dbo.AppAdmin', 'U') AS tid");
        if (appAdminExists.recordset[0].tid != null) {
          adminParts.push("SELECT 1 FROM dbo.AppAdmin WHERE AzureAdOid = @oid");
        }
        const adminCheck = await pool.request()
          .input('oid', sql.NVarChar(100), req.user.oid)
          .query(adminParts.join(' UNION ALL '));
        if (adminCheck.recordset.length > 0) return next();

        // Account admin bypass by email (covers placeholder OIDs)
        if (emailOrUsername) {
          const emailAdmin = await pool.request()
            .input('email', sql.NVarChar(200), emailOrUsername)
            .query("SELECT 1 FROM dbo.Members WHERE Email = @email AND AccountRole = 'account_admin'");
          if (emailAdmin.recordset.length > 0) return next();
        }

        // Resolve member ID for permission checks (by OID first, then email)
        let memberId = null;
        const memberByOid = await pool.request()
          .input('oid', sql.NVarChar(100), req.user.oid)
          .query('SELECT Id FROM dbo.Members WHERE AzureAdOid = @oid');
        if (memberByOid.recordset.length > 0) {
          memberId = memberByOid.recordset[0].Id;
        } else if (emailOrUsername) {
          const memberByEmail = await pool.request()
            .input('email', sql.NVarChar(200), emailOrUsername)
            .query('SELECT Id FROM dbo.Members WHERE Email = @email');
          if (memberByEmail.recordset.length > 0) memberId = memberByEmail.recordset[0].Id;
        }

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

      // If Members table doesn't exist yet, allow authenticated users through (schema not deployed)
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

/**
 * Middleware that resolves the user's CompanyId and validates project ownership.
 * Sets req.companyId and req.isAdmin for downstream use.
 * Account admins / AppAdmins bypass company checks.
 */
function requireCompanyAccess() {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      // In development without a real token, resolve by email and check admin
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

      // Check if the Members table exists (RBAC schema may not be deployed yet)
      const membersExists = await pool.request().query(
        "SELECT OBJECT_ID('dbo.Members', 'U') AS tid"
      );

      if (membersExists.recordset[0].tid != null) {
        const emailOrUsername = req.user.email || req.user.username || '';

        // Account admin / AppAdmin bypass (by OID)
        const adminParts = ["SELECT 1 FROM dbo.Members WHERE AzureAdOid = @oid AND AccountRole = 'account_admin'"];
        const appAdminExists = await pool.request().query("SELECT OBJECT_ID('dbo.AppAdmin', 'U') AS tid");
        if (appAdminExists.recordset[0].tid != null) {
          adminParts.push("SELECT 1 FROM dbo.AppAdmin WHERE AzureAdOid = @oid");
        }
        const adminCheck = await pool.request()
          .input('oid', sql.NVarChar(100), req.user.oid)
          .query(adminParts.join(' UNION ALL '));
        if (adminCheck.recordset.length > 0) {
          req.isAdmin = true;
          const adminMember = await pool.request()
            .input('oid', sql.NVarChar(100), req.user.oid)
            .query('SELECT CompanyId FROM dbo.Members WHERE AzureAdOid = @oid');
          if (adminMember.recordset.length > 0) {
            req.companyId = adminMember.recordset[0].CompanyId;
          }
          return next();
        }

        // Account admin bypass by email (covers placeholder OIDs)
        if (emailOrUsername) {
          const emailAdmin = await pool.request()
            .input('email', sql.NVarChar(200), emailOrUsername)
            .query("SELECT Id, CompanyId, AzureAdOid FROM dbo.Members WHERE Email = @email AND AccountRole = 'account_admin'");
          if (emailAdmin.recordset.length > 0) {
            req.isAdmin = true;
            req.companyId = emailAdmin.recordset[0].CompanyId;
            // Patch placeholder OID so future lookups use the real one
            const storedOid = emailAdmin.recordset[0].AzureAdOid || '';
            if (storedOid.startsWith('pending-') && req.user.oid) {
              pool.request()
                .input('oid', sql.NVarChar(100), req.user.oid)
                .input('id', sql.Int, emailAdmin.recordset[0].Id)
                .query('UPDATE dbo.Members SET AzureAdOid = @oid WHERE Id = @id')
                .catch(() => {});
            }
            return next();
          }
        }

        // Resolve user's company by OID
        const member = await pool.request()
          .input('oid', sql.NVarChar(100), req.user.oid)
          .query('SELECT CompanyId FROM dbo.Members WHERE AzureAdOid = @oid');
        if (member.recordset.length > 0 && member.recordset[0].CompanyId) {
          req.companyId = member.recordset[0].CompanyId;
          req.isAdmin = false;

          const projectId = req.query.projectId || req.query.ProjectId
            || req.params.projectId || req.body?.ProjectId || req.body?.projectId;
          if (projectId) {
            const project = await pool.request()
              .input('pid', sql.Int, parseInt(projectId, 10))
              .input('cid', sql.Int, req.companyId)
              .query('SELECT 1 FROM dbo.Projects WHERE Id = @pid AND CompanyId = @cid');
            if (project.recordset.length === 0) {
              return res.status(403).json({ error: 'Access denied to this project' });
            }
          }
          return next();
        }

        // Fallback: resolve by email
        if (emailOrUsername) {
          const emailMember = await pool.request()
            .input('email', sql.NVarChar(200), emailOrUsername)
            .query('SELECT Id, CompanyId, AzureAdOid FROM dbo.Members WHERE Email = @email');
          if (emailMember.recordset.length > 0 && emailMember.recordset[0].CompanyId) {
            req.companyId = emailMember.recordset[0].CompanyId;
            req.isAdmin = false;
            // Patch placeholder OID
            const storedOid = emailMember.recordset[0].AzureAdOid || '';
            if (storedOid.startsWith('pending-') && req.user.oid) {
              pool.request()
                .input('oid', sql.NVarChar(100), req.user.oid)
                .input('id', sql.Int, emailMember.recordset[0].Id)
                .query('UPDATE dbo.Members SET AzureAdOid = @oid WHERE Id = @id')
                .catch(() => {});
            }

            const projectId = req.query.projectId || req.query.ProjectId
              || req.params.projectId || req.body?.ProjectId || req.body?.projectId;
            if (projectId) {
              const project = await pool.request()
                .input('pid', sql.Int, parseInt(projectId, 10))
                .input('cid', sql.Int, req.companyId)
                .query('SELECT 1 FROM dbo.Projects WHERE Id = @pid AND CompanyId = @cid');
              if (project.recordset.length === 0) {
                return res.status(403).json({ error: 'Access denied to this project' });
              }
            }
            return next();
          }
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

module.exports = { requirePermission, requireCompanyAccess, hasAccess, LEVEL_HIERARCHY };
