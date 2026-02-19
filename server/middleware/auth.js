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
 * Middleware that validates Azure AD / Microsoft Entra ID tokens.
 * Extracts user info from the validated token and attaches it to req.user.
 * Falls back to x-username header in development when no token is provided.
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
        // In development, fall back to x-username so data still loads (e.g. wrong token audience)
        if (process.env.NODE_ENV !== 'production') {
          req.user = {
            username: req.headers['x-username'] || 'system',
            name: req.headers['x-username'] || 'system',
            email: '',
            oid: null,
            roles: [],
          };
          return next();
        }
        return res.status(401).json({ error: 'Invalid or expired token' });
      }
      req.user = {
        username: decoded.preferred_username || decoded.upn || decoded.email || 'unknown',
        name: decoded.name || '',
        email: decoded.preferred_username || decoded.email || '',
        oid: decoded.oid,
        roles: decoded.roles || [],
      };
      next();
    });
  } else if (process.env.NODE_ENV !== 'production') {
    // Development fallback: allow x-username header
    req.user = {
      username: req.headers['x-username'] || 'system',
      name: req.headers['x-username'] || 'system',
      email: '',
      oid: null,
      roles: [],
    };
    next();
  } else {
    return res.status(401).json({ error: 'Authentication required. Provide a Bearer token.' });
  }
}

module.exports = authMiddleware;
