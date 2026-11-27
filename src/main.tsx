import React from 'react';
import ReactDOM from 'react-dom/client';
import AuthGate from './AuthGate';
import { startAnalytics } from './analytics';
import './studio.css';
import './usability.css';
import './verified-catalog.css';
import './editorial.css';

startAnalytics();
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><AuthGate /></React.StrictMode>);
