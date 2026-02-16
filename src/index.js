import './license';

import { createRoot } from 'react-dom/client';
import './index.css';
import './App.css';
import React from 'react';
import App from './App';
import { ensureMsalInitialized } from './utils/auth';

const root = createRoot(document.getElementById('sample'));

// MSAL v4 requires initialize() before any auth operations.
// Gate the entire React render so MsalProvider receives a ready instance.
ensureMsalInitialized().then(() => {
  root.render(<App />);
});
