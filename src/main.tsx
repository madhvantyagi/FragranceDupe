import React from 'react';
import ReactDOM from 'react-dom/client';
import AuthGate from './AuthGate';
import PageErrorBoundary from './PageErrorBoundary';
import VercelAnalytics, { vercelAnalyticsEnabled } from './VercelAnalytics';
import { startAnalytics } from './analytics';
import './studio.css';
import './usability.css';
import './verified-catalog.css';
import './editorial.css';

startAnalytics();
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode>
  {vercelAnalyticsEnabled && <VercelAnalytics />}
  <PageErrorBoundary><AuthGate /></PageErrorBoundary>
</React.StrictMode>);
