import './license';
import { createRoot } from 'react-dom/client';
import './index.css';
import './App.css';
import React from 'react';
import App from './App';
import MarketplaceLanding from './components/MarketplaceLanding';
import { PublicClientApplication, EventType } from '@azure/msal-browser';
import { msalConfig, loginRequest, apiTokenRequest } from './authConfig';
import { setMsalInstance } from './utils/auth';

const msalInstance = new PublicClientApplication(msalConfig);

msalInstance.initialize().then(() => {
  msalInstance.handleRedirectPromise()
    .then((response) => {
      if (response) {
        msalInstance.setActiveAccount(response.account);
      }
    })
    .catch((error) => {
      console.error('MSAL redirect error:', error);
      // Clear any stale interaction state so the next login attempt starts fresh
      const keys = Object.keys(localStorage);
      keys.forEach((key) => {
        if (key.startsWith('msal.interaction')) {
          localStorage.removeItem(key);
        }
      });
    })
    .finally(() => {
      const accounts = msalInstance.getAllAccounts();
      if (accounts.length > 0 && !msalInstance.getActiveAccount()) {
        msalInstance.setActiveAccount(accounts[0]);
      }

      msalInstance.addEventCallback((event) => {
        if (event.eventType === EventType.LOGIN_SUCCESS && event.payload) {
          msalInstance.setActiveAccount(event.payload.account);
        }
      });

      setMsalInstance(msalInstance);

      // Global fetch interceptor: retry once on 401 with a fresh token,
      // then redirect to login if the refresh also fails.
      const originalFetch = window.fetch.bind(window);
      let redirecting = false;
      window.fetch = async function patchedFetch(input, init) {
        const response = await originalFetch(input, init);
        if (response.status !== 401) return response;

        const authHeader = (init && init.headers && (init.headers.Authorization || init.headers.authorization)) || '';
        if (!authHeader) return response; // not an authenticated request

        const accounts = msalInstance.getAllAccounts();
        if (accounts.length === 0) return response;
        const account = accounts[0];

        let newToken = null;
        try {
          const r = await msalInstance.acquireTokenSilent({ ...loginRequest, account, forceRefresh: true });
          if (r.idToken) newToken = r.idToken;
        } catch { /* silent failed */ }
        if (!newToken) {
          try {
            const r = await msalInstance.acquireTokenSilent({ ...apiTokenRequest, account, forceRefresh: true });
            if (r.accessToken) newToken = r.accessToken;
          } catch { /* silent failed */ }
        }

        if (newToken) {
          const retryHeaders = Object.assign({}, init && init.headers, { Authorization: `Bearer ${newToken}` });
          return originalFetch(input, { ...init, headers: retryHeaders });
        }

        // Could not refresh -- redirect to login (once)
        if (!redirecting) {
          redirecting = true;
          msalInstance.acquireTokenRedirect({ ...loginRequest, account }).catch(() => {}).finally(() => { redirecting = false; });
        }
        return response;
      };

      const root = createRoot(document.getElementById('sample'));

      // Marketplace landing page is standalone (no auth required)
      const isMarketplaceLanding = window.location.pathname === '/marketplace/signup'
        || (window.location.search && window.location.search.includes('token=') && window.location.pathname.includes('marketplace'));

      if (isMarketplaceLanding) {
        root.render(<MarketplaceLanding />);
      } else {
        root.render(<App instance={msalInstance} />);
      }
    });
});
