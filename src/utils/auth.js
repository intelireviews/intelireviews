import { loginRequest, apiTokenRequest } from '../authConfig';

// Shared MSAL instance -- set by index.js at startup
let msalInstance = null;

// Guard against concurrent redirect calls
let redirectInProgress = false;

const TOKEN_EXPIRY_BUFFER_MS = 5 * 60 * 1000; // 5 minutes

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

function isTokenExpiredOrExpiring(claims) {
  if (!claims?.exp) return true;
  return claims.exp * 1000 - Date.now() < TOKEN_EXPIRY_BUFFER_MS;
}

/**
 * Acquire an access token silently for API calls.
 * Tries the ID token first (audience = client ID), then an API-scoped access token.
 * Validates expiry before returning and forces a refresh when the token is near expiry.
 * Falls back to an interactive redirect when silent acquisition fails entirely.
 * Returns the token string, or null if not authenticated.
 */
export async function getAccessToken() {
  try {
    const instance = getMsalInstance();
    const accounts = instance.getAllAccounts();
    if (accounts.length === 0) return null;

    const account = accounts[0];

    // Try ID token (login scopes). Force a refresh when close to expiry.
    try {
      const loginResponse = await instance.acquireTokenSilent({
        ...loginRequest,
        account,
        forceRefresh: isTokenExpiredOrExpiring(account.idTokenClaims),
      });
      if (loginResponse.idToken && !isTokenExpiredOrExpiring(loginResponse.idTokenClaims)) {
        return loginResponse.idToken;
      }
    } catch {
      // idToken silent failed, try API scope
    }

    // Try API-scoped access token
    try {
      const response = await instance.acquireTokenSilent({
        ...apiTokenRequest,
        account,
        forceRefresh: isTokenExpiredOrExpiring(account.idTokenClaims),
      });
      return response.accessToken;
    } catch {
      // API scope silent also failed
    }

    // Both silent attempts failed -- fall back to interactive redirect
    if (!redirectInProgress) {
      redirectInProgress = true;
      try {
        await instance.acquireTokenRedirect({ ...loginRequest, account });
      } catch {
        // Redirect itself may throw if already in progress
      } finally {
        redirectInProgress = false;
      }
    }
    return null;
  } catch (e) {
    return null;
  }
}

/**
 * Wrapper around fetch that retries once on 401 by refreshing the token.
 * All API calls should use this instead of raw fetch to handle expired tokens.
 */
export async function authenticatedFetch(url, options = {}) {
  const response = await fetch(url, options);

  if (response.status === 401) {
    // Token was rejected -- force a fresh token and retry once
    try {
      const instance = getMsalInstance();
      const accounts = instance.getAllAccounts();
      if (accounts.length > 0) {
        const account = accounts[0];
        let newToken = null;

        try {
          const refreshed = await instance.acquireTokenSilent({
            ...loginRequest,
            account,
            forceRefresh: true,
          });
          if (refreshed.idToken && !isTokenExpiredOrExpiring(refreshed.idTokenClaims)) {
            newToken = refreshed.idToken;
          }
        } catch {
          // silent refresh failed
        }

        if (!newToken) {
          try {
            const refreshed = await instance.acquireTokenSilent({
              ...apiTokenRequest,
              account,
              forceRefresh: true,
            });
            newToken = refreshed.accessToken;
          } catch {
            // API scope refresh also failed
          }
        }

        if (newToken) {
          const retryHeaders = { ...options.headers, Authorization: `Bearer ${newToken}` };
          return fetch(url, { ...options, headers: retryHeaders });
        }

        // Could not refresh silently -- redirect to login
        if (!redirectInProgress) {
          redirectInProgress = true;
          try {
            await instance.acquireTokenRedirect({ ...loginRequest, account });
          } catch {
            // redirect may throw
          } finally {
            redirectInProgress = false;
          }
        }
      }
    } catch {
      // best effort
    }
  }

  return response;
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
