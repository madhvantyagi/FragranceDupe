import { useSyncExternalStore } from 'react';
import {
  analyticsEnabled, analyticsOptedIn, browserPrivacySignal, setAnalyticsPreference,
  setWebAnalyticsPreference, subscribeAnalyticsPreference, webAnalyticsAllowed,
} from './analytics';
import { vercelAnalyticsEnabled } from './VercelAnalytics';
import './analytics-preference.css';

export default function AnalyticsPreference() {
  const usageAllowed = useSyncExternalStore(subscribeAnalyticsPreference, analyticsOptedIn);
  const webAllowed = useSyncExternalStore(subscribeAnalyticsPreference, webAnalyticsAllowed);
  const privacySignal = browserPrivacySignal();
  if (!analyticsEnabled && !vercelAnalyticsEnabled) return null;
  return <details className="analytics-preference">
    <summary>Analytics preferences</summary>
    {vercelAnalyticsEnabled && <>
      <p>Vercel Analytics counts visitors and page views by section and shows approximate visitor locations.</p>
      <label><input type="checkbox" checked={webAllowed} disabled={privacySignal}
        onChange={event => setWebAnalyticsPreference(event.target.checked)} /> Share page view analytics</label>
    </>}
    {analyticsEnabled && <>
      <p>Optional usage analytics measure visits and active time. Reports use pseudonymous identifiers.</p>
      <label><input type="checkbox" checked={usageAllowed} disabled={privacySignal}
        onChange={event => setAnalyticsPreference(event.target.checked)} /> Share usage analytics</label>
    </>}
    {privacySignal && <p>Your browser privacy preference keeps analytics off.</p>}
  </details>;
}
