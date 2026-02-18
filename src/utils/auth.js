import { loginRequest, apiTokenRequest } from '../authConfig';

// Shared MSAL instance -- set by index.js at startup
let msalInstance = null;

export function setMsalInstance(instance) {
  msalInstance = instance;
}

export function getMsalInstance() {
  return msalInstance;
}

/**
 * Get the current authenticated user's username.
 * Returns the preferred_username from the active MSAL account, or 'system' as fallback.
 */
export function getCurrentUser() {
  try {
    const instance = getMsalInstance();
    const accounts = instance.getAllAccounts();
    if (accounts.length > 0) {
      return accounts[0].username || accounts[0].name || 'system';
    }
  } catch (e) {
    // Fallback silently
  }
  return 'system';
}

/**
 * Acquire an access token silently for API calls.
 * Tries API-specific scopes first; falls back to login scopes if the app
 * registration does not expose a custom API.
 * Returns the token string, or null if not authenticated.
 */
export async function getAccessToken() {
  try {
    const instance = getMsalInstance();
    const accounts = instance.getAllAccounts();
    if (accounts.length === 0) return null;

    const account = accounts[0];

    // Prefer ID token first (always in cache after login, audience = client ID).
    // Then try API scope for a proper access token.
    try {
      const loginResponse = await instance.acquireTokenSilent({
        ...loginRequest,
        account,
      });
      if (loginResponse.idToken) return loginResponse.idToken;
    } catch {
      // idToken silent failed, try API scope
    }
    try {
      const response = await instance.acquireTokenSilent({
        ...apiTokenRequest,
        account,
      });
      return response.accessToken;
    } catch {
      return null;
    }
  } catch (e) {
    // Token acquisition failed silently
    return null;
  }
}

/**
 * Build authorization headers for API requests.
 * Includes the Bearer token if available, plus the username header as fallback.
 */
export async function getAuthHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  const token = await getAccessToken();
  const username = getCurrentUser();

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  headers['x-username'] = username;

  return headers;
}

/**
 * Build authorization headers for non-JSON requests (e.g. file uploads via FormData).
 * Does NOT set Content-Type so the browser can set it automatically with the boundary.
 */
export async function getAuthHeadersMultipart() {
  const headers = {};
  const token = await getAccessToken();
  const username = getCurrentUser();

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  headers['x-username'] = username;

  return headers;
}
