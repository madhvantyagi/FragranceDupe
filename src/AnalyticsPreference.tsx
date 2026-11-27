import { useSyncExternalStore } from 'react';
import { analyticsAllowed, analyticsEnabled, browserPrivacySignal, setAnalyticsPreference, subscribeAnalyticsPreference } from './analytics';
import './analytics-preference.css';

export default function AnalyticsPreference() {
  const allowed = useSyncExternalStore(subscribeAnalyticsPreference, analyticsAllowed);
  if (!analyticsEnabled) return null;
  return <details className="analytics-preference">
    <summary>Analytics preferences</summary>
    <p>Optional analytics measure visits, active time, and the approximate country of successful sign-ins. Reports use pseudonymous identifiers and cover the last 90 days.</p>
    <label><input type="checkbox" checked={allowed} disabled={browserPrivacySignal()}
      onChange={event => setAnalyticsPreference(event.target.checked)} /> Share usage analytics</label>
    {browserPrivacySignal() && <p>Your browser privacy preference keeps analytics off.</p>}
  </details>;
}
