import { useSyncExternalStore } from 'react';
import { analyticsEnabled, analyticsOptedIn, browserPrivacySignal, setAnalyticsPreference, subscribeAnalyticsPreference } from './analytics';
import { vercelAnalyticsEnabled } from './VercelAnalytics';
import './analytics-preference.css';

export default function AnalyticsPreference() {
  const allowed = useSyncExternalStore(subscribeAnalyticsPreference, analyticsOptedIn);
  if (!analyticsEnabled && !vercelAnalyticsEnabled) return null;
  return <details className="analytics-preference">
    <summary>Analytics preferences</summary>
    {vercelAnalyticsEnabled && <p>Optional Vercel Analytics counts visitors and page views by section and shows approximate visitor locations.</p>}
    {analyticsEnabled && <p>Optional usage analytics measure visits and active time. Reports use pseudonymous identifiers.</p>}
    <label><input type="checkbox" checked={allowed} disabled={browserPrivacySignal()}
      onChange={event => setAnalyticsPreference(event.target.checked)} /> Share usage analytics</label>
    {browserPrivacySignal() && <p>Your browser privacy preference keeps analytics off.</p>}
  </details>;
}
