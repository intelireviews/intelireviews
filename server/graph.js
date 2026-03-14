/**
 * Microsoft Graph API client (server-side only).
 * Uses client credential flow. Requires AZURE_AD_TENANT_ID, AZURE_AD_CLIENT_ID, AZURE_AD_CLIENT_SECRET.
 */
const tenantId = process.env.AZURE_AD_TENANT_ID;
const clientId = process.env.AZURE_AD_CLIENT_ID;
const clientSecret = process.env.AZURE_AD_CLIENT_SECRET;
const groupOwnerOid = process.env.AZURE_AD_GROUP_OWNER_OID;

const TOKEN_URL = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;
const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

let cachedToken = null;
let tokenExpiry = 0;

async function getAccessToken() {
  if (cachedToken && Date.now() < tokenExpiry - 60000) return cachedToken;
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials',
  });
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Graph token failed: ${res.status} ${err}`);
  }
  const data = await res.json();
  cachedToken = data.access_token;
  tokenExpiry = Date.now() + (data.expires_in || 3600) * 1000;
  return cachedToken;
}

async function graphRequest(method, path, body = null) {
  const token = await getAccessToken();
  const url = path.startsWith('http') ? path : `${GRAPH_BASE}${path}`;
  const opts = {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(url, opts);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {}
  if (!res.ok) {
    const err = data?.error?.message || text || res.statusText;
    throw new Error(`Graph ${method} ${path}: ${res.status} ${err}`);
  }
  return data;
}

async function inviteGuest(email, redirectUrl, customMessage = null, { resetRedemption = false } = {}) {
  const body = {
    invitedUserEmailAddress: email,
    inviteRedirectUrl: redirectUrl,
    sendInvitationMessage: false,
  };
  if (resetRedemption) {
    body.resetRedemption = true;
  }
  return graphRequest('POST', '/invitations', body);
}

/**
 * Send an email via Graph API using a tenant mailbox.
 * Requires Mail.Send application permission with admin consent.
 */
async function sendMail(fromUserOidOrUpn, toEmail, subject, htmlBody) {
  const body = {
    message: {
      subject,
      body: { contentType: 'HTML', content: htmlBody },
      toRecipients: [{ emailAddress: { address: toEmail } }],
    },
    saveToSentItems: false,
  };
  return graphRequest('POST', `/users/${fromUserOidOrUpn}/sendMail`, body);
}

async function listGuests() {
  const data = await graphRequest('GET', '/users?$filter=userType eq \'Guest\'&$select=id,displayName,mail,userPrincipalName,externalUserState,externalUserStateChangeDateTime');
  return data.value || [];
}

async function listGroups(filterPrefix = null) {
  let path = '/groups?$select=id,displayName,description';
  if (filterPrefix) {
    path += `&$filter=startswith(displayName,'${encodeURIComponent(filterPrefix)}')`;
  }
  const data = await graphRequest('GET', path);
  return data.value || [];
}

async function createGroup(displayName, description, ownerOid) {
  const body = {
    displayName,
    description: description || '',
    mailEnabled: false,
    mailNickname: displayName.replace(/\s+/g, '').replace(/[^a-zA-Z0-9]/g, '') || 'g',
    securityEnabled: true,
  };
  const group = await graphRequest('POST', '/groups', body);
  if (ownerOid) {
    try {
      await graphRequest('POST', `/groups/${group.id}/owners/$ref`, {
        '@odata.id': `${GRAPH_BASE}/users/${ownerOid}`,
      });
    } catch (e) {
      console.warn('Could not set group owner:', e.message);
    }
  }
  return group;
}

async function addMemberToGroup(groupId, userOid) {
  await graphRequest('POST', `/groups/${groupId}/members/$ref`, {
    '@odata.id': `${GRAPH_BASE}/directoryObjects/${userOid}`,
  });
}

async function removeMemberFromGroup(groupId, userOid) {
  await graphRequest('DELETE', `/groups/${groupId}/members/${userOid}/$ref`);
}

async function getUserByOid(oid) {
  return graphRequest('GET', `/users/${oid}?$select=id,displayName,mail,userPrincipalName,externalUserState`);
}

/**
 * Get Azure AD profile photo for any user by OID. Requires User.Read.All application permission with admin consent.
 * Used by /api/members/me/photo (current user) and /api/members/:id/photo (Resource column in Documents grid).
 */
async function getUserPhoto(oid) {
  const token = await getAccessToken();
  const url = `${GRAPH_BASE}/users/${oid}/photo/$value`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const buffer = await res.arrayBuffer();
  const contentType = res.headers.get('content-type') || 'image/jpeg';
  const base64 = Buffer.from(buffer).toString('base64');
  return `data:${contentType};base64,${base64}`;
}

/** Resolve email or UPN to user (id). Searches mail, UPN, otherMails, and guest #EXT# UPN. */
async function getUserByEmailOrUpn(emailOrUpn) {
  if (!emailOrUpn || !emailOrUpn.trim()) return null;
  const raw = emailOrUpn.trim();
  const v = raw.replace(/'/g, "''");

  const selectFields = 'id,displayName,mail,userPrincipalName,userType,externalUserState';

  // Try mail or UPN first (works for internal users)
  try {
    const path = `/users?$filter=mail eq '${v}' or userPrincipalName eq '${v}'&$select=${selectFields}`;
    const data = await graphRequest('GET', path);
    if (data.value && data.value.length > 0) return data.value[0];
  } catch (_) {}

  // Try guest UPN pattern: user_domain.com#EXT#@tenant.onmicrosoft.com
  try {
    const extUpn = raw.replace('@', '_') + '#EXT#@';
    const path = `/users?$filter=startswith(userPrincipalName,'${extUpn.replace(/'/g, "''")}')&$select=${selectFields}`;
    const data = await graphRequest('GET', path);
    if (data.value && data.value.length > 0) return data.value[0];
  } catch (_) {}

  // Try otherMails contains
  try {
    const path = `/users?$filter=otherMails/any(m:m eq '${v}')&$select=${selectFields}`;
    const data = await graphRequest('GET', path);
    if (data.value && data.value.length > 0) return data.value[0];
  } catch (_) {}

  return null;
}

async function deleteUser(userOid) {
  await graphRequest('DELETE', `/users/${userOid}`);
}

async function getUserGroupMemberships(userOid) {
  const data = await graphRequest('GET', `/users/${userOid}/memberOf?$select=id,displayName,groupTypes`);
  return (data.value || []).filter(o => o['@odata.type'] === '#microsoft.graph.group');
}

async function removeUserFromAllGroups(userOid) {
  const groups = await getUserGroupMemberships(userOid);
  const results = [];
  for (const g of groups) {
    try {
      await removeMemberFromGroup(g.id, userOid);
      results.push({ groupId: g.id, name: g.displayName, removed: true });
    } catch (e) {
      results.push({ groupId: g.id, name: g.displayName, removed: false, error: e.message });
    }
  }
  return results;
}

function isGraphConfigured() {
  return !!(tenantId && clientId && clientSecret);
}

/**
 * Returns the object IDs of users who are owners of the app registration (by appId / client ID).
 * Requires Application.Read.All (or Directory.Read.All). Used to restrict bootstrap-admin to app owners only.
 */
async function getApplicationOwnerOids(appId) {
  if (!appId) return [];
  const path = `/applications(appId='${encodeURIComponent(appId)}')/owners?$select=id`;
  const data = await graphRequest('GET', path);
  const list = data.value || [];
  return list.map((o) => o.id).filter(Boolean);
}

module.exports = {
  inviteGuest,
  listGuests,
  listGroups,
  createGroup,
  addMemberToGroup,
  removeMemberFromGroup,
  getUserByOid,
  getUserByEmailOrUpn,
  getUserPhoto,
  deleteUser,
  getUserGroupMemberships,
  removeUserFromAllGroups,
  sendMail,
  isGraphConfigured,
  getGroupOwnerOid: () => groupOwnerOid,
  getApplicationOwnerOids,
};
