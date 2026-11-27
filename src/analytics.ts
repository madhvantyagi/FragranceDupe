const CHOICE_KEY = 'dube-analytics-choice';
const WEB_CHOICE_KEY = 'dube-web-analytics-choice';
const VISITOR_KEY = 'dube-analytics-browser';
const VISIT_KEY = 'dube-analytics-visit';
const IDLE_MS = 60_000;
const VISIT_GAP_MS = 30 * 60_000;
const MAX_SECONDS = 7200;
const PREFERENCE_EVENT = 'dube-analytics-preference';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type Visit = { id: string; visitor: string; activeMs: number; lastAction: number };
type Member = { id: string; token: string };
let visit: Visit | null = null;
let member: Member | null = null;
let lastTick = 0;
let active = false;
let lastSent = '';
let pendingLogin: { visitId: string; token: string } | null = null;
let pending = false;
let started = false;

export const analyticsEnabled = import.meta.env.VITE_DUBE_ANALYTICS === '1';

export function browserPrivacySignal() {
  return (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true
    || navigator.doNotTrack === '1';
}

export function analyticsOptedIn() {
  try { return !browserPrivacySignal() && localStorage.getItem(CHOICE_KEY) === 'yes'; }
  catch { return false; }
}

export function analyticsAllowed() {
  return analyticsEnabled && analyticsOptedIn();
}

export function webAnalyticsAllowed() {
  try {
    const choice = localStorage.getItem(WEB_CHOICE_KEY) ?? localStorage.getItem(CHOICE_KEY);
    return !browserPrivacySignal() && choice !== 'no';
  } catch { return false; }
}

export function setWebAnalyticsPreference(allowed: boolean) {
  try { localStorage.setItem(WEB_CHOICE_KEY, allowed ? 'yes' : 'no'); }
  catch { return; }
  window.dispatchEvent(new Event(PREFERENCE_EVENT));
}

export function subscribeAnalyticsPreference(refresh: () => void) {
  window.addEventListener(PREFERENCE_EVENT, refresh);
  window.addEventListener('storage', refresh);
  return () => {
    window.removeEventListener(PREFERENCE_EVENT, refresh);
    window.removeEventListener('storage', refresh);
  };
}

export function setAnalyticsPreference(allowed: boolean) {
  try {
    localStorage.setItem(CHOICE_KEY, allowed ? 'yes' : 'no');
    if (!allowed) localStorage.removeItem(VISITOR_KEY);
  } catch { /* Analytics stays off without a stored preference. */ }
  window.dispatchEvent(new Event(PREFERENCE_EVENT));
}

function visible() { return document.visibilityState === 'visible' && document.hasFocus(); }

function saveVisit() {
  try { sessionStorage.setItem(VISIT_KEY, JSON.stringify(visit)); } catch { /* Keep the visit in memory. */ }
}

function openVisit(now: number, restore: boolean) {
  try {
    let visitor = localStorage.getItem(VISITOR_KEY);
    if (!visitor || !UUID.test(visitor)) {
      visitor = crypto.randomUUID();
      localStorage.setItem(VISITOR_KEY, visitor);
    }
    const stored: Partial<Visit> | null = restore ? JSON.parse(sessionStorage.getItem(VISIT_KEY) ?? 'null') : null;
    visit = stored?.visitor === visitor && typeof stored.id === 'string' && UUID.test(stored.id)
      && typeof stored.activeMs === 'number' && stored.activeMs >= 0 && stored.activeMs <= MAX_SECONDS * 1000
      && typeof stored.lastAction === 'number' && stored.lastAction <= now && now - stored.lastAction < VISIT_GAP_MS
      ? stored as Visit : { id: crypto.randomUUID(), visitor, activeMs: 0, lastAction: now };
    visit.lastAction = now;
    lastTick = now;
    active = visible();
    lastSent = '';
    saveVisit();
  } catch { visit = null; }
}

export function foregroundElapsed(previous: number, now: number, lastAction: number, active: boolean) {
  return active ? Math.max(0, Math.min(now, lastAction + IDLE_MS) - Math.max(previous, now - 20_000)) : 0;
}

function sample(now: number) {
  if (!visit) return;
  visit.activeMs = Math.min(MAX_SECONDS * 1000, visit.activeMs + foregroundElapsed(lastTick, now, visit.lastAction, active));
  lastTick = now;
  active = visible();
  saveVisit();
}

async function send(final = false) {
  if ((!final && pending) || !visit || !analyticsAllowed()) return;
  const current = visit;
  const login = pendingLogin?.visitId === current.id ? pendingLogin : null;
  const token = login?.token ?? member?.token;
  const seconds = Math.floor(current.activeMs / 1000);
  const signature = `${current.id}:${seconds}:${member?.id ?? ''}`;
  if (!login && signature === lastSent) return;
  if (!final) pending = true;
  try {
    const result = await fetch('/api/analytics', {
      method: 'POST', credentials: 'omit', keepalive: true, referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify({ visit: current.id, visitor: current.visitor, seconds, event: login ? 'login' : 'visit' }),
    });
    if (login && pendingLogin === login && [204, 401, 409].includes(result.status)) pendingLogin = null;
    if (result.ok && visit === current) lastSent = signature;
    if (result.status === 409 && visit === current) openVisit(Date.now(), false);
  } catch { /* A subsequent heartbeat can retry a transient failure. */ }
  finally { if (!final) pending = false; }
}

function onPreference() {
  if (!analyticsAllowed()) {
    visit = null;
    pendingLogin = null;
    try { sessionStorage.removeItem(VISIT_KEY); } catch { /* Storage may be blocked. */ }
    return;
  }
  if (!visit) {
    openVisit(Date.now(), true);
    void send();
  }
}

export function startAnalytics() {
  if (!analyticsEnabled || started) return;
  started = true;
  subscribeAnalyticsPreference(onPreference);
  onPreference();
  const interaction = () => {
    if (!visit || !analyticsAllowed()) return;
    const now = Date.now();
    sample(now);
    if (now - visit.lastAction >= VISIT_GAP_MS) {
      openVisit(now, false);
      void send();
    } else {
      visit.lastAction = now;
      saveVisit();
    }
  };
  const updateVisibility = () => {
    sample(Date.now());
    if (!active) void send(true);
  };
  for (const event of ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const) {
    window.addEventListener(event, interaction, { passive: true, capture: true });
  }
  window.addEventListener('focus', updateVisibility);
  window.addEventListener('blur', updateVisibility);
  document.addEventListener('visibilitychange', updateVisibility);
  window.addEventListener('pagehide', () => {
    sample(Date.now());
    active = false;
    void send(true);
  });
  window.addEventListener('pageshow', updateVisibility);
  window.setInterval(() => {
    sample(Date.now());
    void send();
  }, 15_000);
}

function assignMember(next: Member | null) {
  const previous = member;
  if (visit && previous && previous.id !== next?.id) {
    sample(Date.now());
    void send(true);
    pendingLogin = null;
    openVisit(Date.now(), false);
  }
  member = next;
  return next?.id !== previous?.id;
}

export function setAnalyticsMember(next: Member | null) {
  if (analyticsEnabled && assignMember(next)) void send();
}

export function recordAnalyticsLogin(login: Member) {
  if (!visit || !analyticsAllowed()) return;
  assignMember(login);
  if (!visit) return;
  pendingLogin = { visitId: visit.id, token: login.token };
  void send(true);
}
