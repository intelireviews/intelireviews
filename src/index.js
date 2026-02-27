import './license';
import { createRoot } from 'react-dom/client';
import './index.css';
import './App.css';
import React from 'react';
import App from './App';
import MarketplaceLanding from './components/MarketplaceLanding';
import { PublicClientApplication, EventType } from '@azure/msal-browser';
import { msalConfig } from './authConfig';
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
