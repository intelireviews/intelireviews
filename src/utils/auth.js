import { PublicClientApplication } from '@azure/msal-browser';
import { msalConfig, loginRequest } from '../authConfig';

// Shared MSAL instance (same one used by AuthProvider)
let msalInstance = null;

export function setMsalInstance(instance) {
  msalInstance = instance;
}

export function getMsalInstance() {
  if (!msalInstance) {
    msalInstance = new PublicClientApplication(msalConfig);
  }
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
 * Returns the token string, or null if not authenticated.
 */
export async function getAccessToken() {
  try {
    const instance = getMsalInstance();
    const accounts = instance.getAllAccounts();
    if (accounts.length === 0) return null;

    const response = await instance.acquireTokenSilent({
      ...loginRequest,
      account: accounts[0],
    });
    return response.accessToken || response.idToken;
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
