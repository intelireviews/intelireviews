const jwt = require('jsonwebtoken');
const jwksClient = require('jwks-rsa');

const tenantId = process.env.AZURE_AD_TENANT_ID;
const clientId = process.env.AZURE_AD_CLIENT_ID;

// Accept both GUID and api://GUID so one env value works for ID tokens and API access tokens
const acceptedAudiences = clientId
  ? [clientId, clientId.startsWith('api://') ? clientId.replace(/^api:\/\//, '') : `api://${clientId}`]
  : [];

const client = jwksClient({
  jwksUri: `https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`,
  cache: true,
  cacheMaxEntries: 5,
  cacheMaxAge: 600000, // 10 minutes
});

function getSigningKey(header, callback) {
  client.getSigningKey(header.kid, (err, key) => {
    if (err) return callback(err);
    callback(null, key.getPublicKey());
  });
}

/**
 * Resolve the real email for Member lookups.
 * For guests, preferred_username is the UPN (e.g. user_domain.com#EXT#@tenant).
 * We need the actual email (user@domain.com) to match dbo.Members.Email.
 */
function resolveEmailForLookup(decoded) {
  if (decoded.email || decoded.mail) return decoded.email || decoded.mail;
  const upn = decoded.preferred_username || decoded.upn || '';
  if (upn.includes('#EXT#')) {
    const local = upn.split('#')[0];
    const lastUnderscore = local.lastIndexOf('_');
    if (lastUnderscore > 0) {
      return local.slice(0, lastUnderscore) + '@' + local.slice(lastUnderscore + 1).replace(/_/g, '.');
    }
  }
  return upn || '';
}

/**
 * Middleware that validates Azure AD / Microsoft Entra ID tokens.
 * Extracts user info from the validated token and attaches it to req.user.
 * Falls back to x-username header in development when no token is provided.
 *
 * Security: Production must run with NODE_ENV=production so that invalid/missing
 * tokens are rejected. The x-username header is for display and dev fallback only;
 * authorization decisions must use the validated token (oid/email), never x-username.
 */
function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7);

    const verifyOptions = {
      audience: acceptedAudiences.length ? acceptedAudiences : clientId,
      issuer: [
        `https://login.microsoftonline.com/${tenantId}/v2.0`,
        `https://sts.windows.net/${tenantId}/`,
      ],
      algorithms: ['RS256'],
    };

    jwt.verify(token, getSigningKey, verifyOptions, (err, decoded) => {
      if (err) {
        let decodedPayload = null;
        try {
          decodedPayload = jwt.decode(token);
        } catch (_) {}
        const aud = decodedPayload?.aud ?? '(none)';
        const iss = decodedPayload?.iss ?? '(none)';
        console.error(`Token validation failed on ${req.method} ${req.path}:`, err.message, '| token aud:', aud, '| token iss:', iss, '| expected audience:', clientId);
        // In development only: fall back to x-username so data still loads (e.g. wrong token audience).
        // Do not use x-username for authorization; production must use NODE_ENV=production.
        if (process.env.NODE_ENV !== 'production') {
          const devUser = req.headers['x-username'] || 'system';
          req.user = {
            username: devUser,
            name: devUser,
            email: devUser,
            oid: null,
            roles: [],
          };
          return next();
        }
        return res.status(401).json({ error: 'Invalid or expired token' });
      }
      const emailForLookup = resolveEmailForLookup(decoded);
      req.user = {
        username: decoded.preferred_username || decoded.upn || decoded.email || 'unknown',
        name: decoded.name || '',
        email: emailForLookup || decoded.preferred_username || decoded.email || '',
        oid: decoded.oid,
        tid: decoded.tid || null,
        roles: decoded.roles || [],
      };

      (async () => {
        try {
          const { getPool: gp, sql: s } = require('../db');
          const p = await gp();
          let member = null;
          const byOid = await p.request()
            .input('oid', s.NVarChar(100), decoded.oid)
            .query('SELECT Id, Status FROM dbo.Members WHERE AzureAdOid = @oid');
          if (byOid.recordset.length > 0) member = byOid.recordset[0];
          if (!member && emailForLookup) {
            const byEmail = await p.request()
              .input('email', s.NVarChar(256), emailForLookup)
              .query('SELECT Id, Status FROM dbo.Members WHERE Email = @email');
            if (byEmail.recordset.length > 0) member = byEmail.recordset[0];
          }
          if (member && member.Status === 'inactive') {
            return res.status(403).json({ error: 'Your account is inactive. Contact an administrator to be re-invited.' });
          }

          // Auto-associate member and update LastLoginAt / activate when invited (fire-and-forget)
          if (decoded.oid) {
            setImmediate(async () => {
              try {
                const email = emailForLookup || decoded.preferred_username || decoded.email || '';

                // Try by OID first
                const existing = await p.request()
                  .input('oid', s.NVarChar(100), decoded.oid)
                  .query('SELECT Id, Status FROM dbo.Members WHERE AzureAdOid = @oid');
                if (existing.recordset.length > 0) {
                  await p.request()
                    .input('oid', s.NVarChar(100), decoded.oid)
                    .query("UPDATE dbo.Members SET LastLoginAt = GETUTCDATE(), Status = CASE WHEN Status IN ('invited','pending_invitation') THEN 'active' ELSE Status END WHERE AzureAdOid = @oid");
                  return;
                }

                // Try by email (covers invited members with placeholder OIDs)
                if (email) {
                  const byEmail = await p.request()
                    .input('email', s.NVarChar(256), email)
                    .query('SELECT Id, AzureAdOid, Status FROM dbo.Members WHERE Email = @email');
                  if (byEmail.recordset.length > 0) {
                    await p.request()
                      .input('oid', s.NVarChar(100), decoded.oid)
                      .input('id', s.Int, byEmail.recordset[0].Id)
                      .query("UPDATE dbo.Members SET AzureAdOid = @oid, LastLoginAt = GETUTCDATE(), Status = CASE WHEN Status IN ('invited','pending_invitation') THEN 'active' ELSE Status END WHERE Id = @id");
                    return;
                  }
                }

                // No existing record -- auto-create
                let companyId = null;
                if (decoded.tid) {
                  const co = await p.request()
                    .input('tid', s.NVarChar(100), decoded.tid)
                    .query('SELECT Id FROM dbo.Companies WHERE AzureTenantId = @tid');
                  if (co.recordset.length > 0) companyId = co.recordset[0].Id;
                }
                await p.request()
                  .input('oid', s.NVarChar(100), decoded.oid)
                  .input('email', s.NVarChar(256), email)
                  .input('name', s.NVarChar(256), decoded.name || email)
                  .input('companyId', s.Int, companyId)
                  .query(`
                    INSERT INTO dbo.Members (AzureAdOid, Email, DisplayName, CompanyId, AccountRole, MemberType, Status, LastLoginAt)
                    SELECT @oid, @email, @name, @companyId, 'member', 'internal', 'active', GETUTCDATE()
                    WHERE NOT EXISTS (SELECT 1 FROM dbo.Members WHERE AzureAdOid = @oid)
                  `);
              } catch (_) { /* best effort */ }
            });
          }

          next();
        } catch (_) {
          next();
        }
      })();
    });
  } else if (process.env.NODE_ENV !== 'production') {
    // Dev only: no Bearer token; use x-username for req.user (not used for authorization).
    const devUser = req.headers['x-username'] || 'system';
    req.user = {
      username: devUser,
      name: devUser,
      email: devUser,
      oid: null,
      roles: [],
    };
    next();
  } else {
    return res.status(401).json({ error: 'Authentication required. Provide a Bearer token.' });
  }
}

module.exports = authMiddleware;
