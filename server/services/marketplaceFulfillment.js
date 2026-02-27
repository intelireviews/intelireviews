/**
 * Azure Marketplace SaaS Fulfillment API v2 client.
 * Handles token acquisition, subscription resolve/activate, and operation management.
 *
 * Required env vars:
 *   AZURE_MARKETPLACE_TENANT_ID
 *   AZURE_MARKETPLACE_CLIENT_ID
 *   AZURE_MARKETPLACE_CLIENT_SECRET
 */

const MARKETPLACE_API_BASE = 'https://marketplaceapi.microsoft.com/api/saas/subscriptions';
const API_VERSION = '2018-08-31';
const MARKETPLACE_RESOURCE = '20e940b3-4c77-4b0b-9a53-9e16a1b010a7';

let cachedToken = null;
let tokenExpiry = 0;

function getConfig() {
  return {
    tenantId: process.env.AZURE_MARKETPLACE_TENANT_ID || process.env.AZURE_AD_TENANT_ID,
    clientId: process.env.AZURE_MARKETPLACE_CLIENT_ID || process.env.AZURE_AD_CLIENT_ID,
    clientSecret: process.env.AZURE_MARKETPLACE_CLIENT_SECRET || process.env.AZURE_AD_CLIENT_SECRET,
  };
}

function isConfigured() {
  const c = getConfig();
  return !!(c.tenantId && c.clientId && c.clientSecret);
}

async function getPublisherToken() {
  if (cachedToken && Date.now() < tokenExpiry - 60000) return cachedToken;

  const { tenantId, clientId, clientSecret } = getConfig();
  if (!tenantId || !clientId || !clientSecret) {
    throw new Error('Marketplace fulfillment not configured: missing AZURE_MARKETPLACE_TENANT_ID, CLIENT_ID, or CLIENT_SECRET');
  }

  const tokenUrl = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: `${MARKETPLACE_RESOURCE}/.default`,
    grant_type: 'client_credentials',
  });

  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Marketplace token failed: ${res.status} ${text}`);
  }

  const data = await res.json();
  cachedToken = data.access_token;
  tokenExpiry = Date.now() + (data.expires_in || 3600) * 1000;
  return cachedToken;
}

async function marketplaceRequest(method, path, body = null, extraHeaders = {}) {
  const token = await getPublisherToken();
  const separator = path.includes('?') ? '&' : '?';
  const url = `${MARKETPLACE_API_BASE}${path}${separator}api-version=${API_VERSION}`;

  const opts = {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'x-ms-requestid': crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      'x-ms-correlationid': crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      ...extraHeaders,
    },
  };
  if (body) opts.body = JSON.stringify(body);

  const res = await fetch(url, opts);
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { /* not JSON */ }

  if (!res.ok) {
    const msg = (data && data.message) || (data && data.error && data.error.message) || text || res.statusText;
    throw new Error(`Marketplace ${method} ${path}: ${res.status} ${msg}`);
  }
  return data;
}

async function resolveSubscription(marketplaceToken) {
  return marketplaceRequest('POST', '/resolve', null, {
    'x-ms-marketplace-token': marketplaceToken,
  });
}

async function activateSubscription(subscriptionId, planId, quantity) {
  const body = { planId };
  if (quantity != null) body.quantity = quantity;
  return marketplaceRequest('POST', `/${subscriptionId}/activate`, body);
}

async function getSubscription(subscriptionId) {
  return marketplaceRequest('GET', `/${subscriptionId}`);
}

async function listSubscriptions() {
  return marketplaceRequest('GET', '');
}

async function updateSubscription(subscriptionId, planId, quantity) {
  const body = {};
  if (planId != null) body.planId = planId;
  if (quantity != null) body.quantity = quantity;
  return marketplaceRequest('PATCH', `/${subscriptionId}`, body);
}

async function getOperation(subscriptionId, operationId) {
  return marketplaceRequest('GET', `/${subscriptionId}/operations/${operationId}`);
}

async function listOperations(subscriptionId) {
  return marketplaceRequest('GET', `/${subscriptionId}/operations`);
}

async function updateOperation(subscriptionId, operationId, status) {
  return marketplaceRequest('PATCH', `/${subscriptionId}/operations/${operationId}`, { status });
}

module.exports = {
  isConfigured,
  getPublisherToken,
  resolveSubscription,
  activateSubscription,
  getSubscription,
  listSubscriptions,
  updateSubscription,
  getOperation,
  listOperations,
  updateOperation,
};
