import './license';
import { createRoot } from 'react-dom/client';
import './index.css';
import './App.css';
import React from 'react';
import App from './App';
import { PublicClientApplication, EventType } from '@azure/msal-browser';
import { msalConfig } from './authConfig';
import { setMsalInstance } from './utils/auth';

const msalInstance = new PublicClientApplication(msalConfig);

msalInstance.initialize().then(() => {
  msalInstance.handleRedirectPromise().then((response) => {
    if (response) {
      msalInstance.setActiveAccount(response.account);
    } else {
      const accounts = msalInstance.getAllAccounts();
      if (accounts.length > 0) {
        msalInstance.setActiveAccount(accounts[0]);
      }
    }

    msalInstance.addEventCallback((event) => {
      if (event.eventType === EventType.LOGIN_SUCCESS && event.payload) {
        msalInstance.setActiveAccount(event.payload.account);
      }
    });

    setMsalInstance(msalInstance);

    const root = createRoot(document.getElementById('sample'));
    root.render(<App instance={msalInstance} />);
  }).catch(console.error);
});
