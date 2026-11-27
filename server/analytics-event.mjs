const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function parseAnalytics(bytes) {
  try {
    const data = JSON.parse(bytes);
    if (!data || Object.keys(data).length !== 4 || typeof data.visit !== 'string' || !UUID.test(data.visit)
      || typeof data.visitor !== 'string' || !UUID.test(data.visitor)
      || !Number.isInteger(data.seconds) || data.seconds < 0 || data.seconds > 7200
      || (data.event !== 'visit' && data.event !== 'login')) return null;
    return data;
  } catch { return null; }
}

export function verifiedAuthIds(token) {
  try {
    const { sub, session_id: session } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return typeof sub === 'string' && UUID.test(sub) && typeof session === 'string' && UUID.test(session)
      ? { sub, session } : null;
  } catch { return null; }
}
