import './license';

import { createRoot } from 'react-dom/client';
import './index.css';
import './App.css';
import React from 'react';
import App from './App';

const root = createRoot(document.getElementById('sample'));
root.render(<App />);
