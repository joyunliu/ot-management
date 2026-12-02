import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export const SESSION_COOKIE = '__Host-ot_session';
export const FLOW_COOKIE = '__Host-ot_flow';
export const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events.readonly',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly'
];
export function config() {
  const origin = new URL(process.env.APP_URL || 'https://invalid.local').origin;
  if (origin === 'https://invalid.local' || !origin.startsWith('https://') ||
      !process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET ||
      (process.env.SESSION_SECRET || '').length < 32 || !allowedEmails().length) {
    throw new Error('登入服務尚未完成設定，請聯絡管理者');
  }
  return { origin, callback: `${origin}/api/auth/callback` };
}
export function allowedEmails() {
  return (process.env.ALLOWED_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}
function key() {
  if ((process.env.SESSION_SECRET || '').length < 32) throw new Error('Session configuration missing');
  return createHash('sha256').update(process.env.SESSION_SECRET).digest();
}
export function seal(value, purpose) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(purpose));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}
export function unseal(value, purpose) {
  try {
    const bytes = Buffer.from(value || '', 'base64url');
    const cipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12));
    cipher.setAAD(Buffer.from(purpose));
    cipher.setAuthTag(bytes.subarray(12, 28));
    const data = JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString());
    return Number.isFinite(data.exp) && data.exp > Date.now() ? data : null;
  } catch { return null; }
}
export function cookie(req, name) {
  const value = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(`${name}=`));
  return value ? value.slice(name.length + 1) : '';
}
export function isCanonicalHost(req) {
  // Use the actual request host, never a client-supplied forwarded-host header.
  // __Host- cookies belong to this exact host and cannot cross Vercel aliases.
  const host = req.headers.host;
  return typeof host === 'string' && host.toLowerCase() === new URL(config().origin).host.toLowerCase();
}
export function setCookie(res, name, value, maxAge) {
  const text = `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax${maxAge === undefined ? '' : `; Max-Age=${Math.max(0, Math.floor(maxAge))}`}`;
  if (text.length > 4096) throw new Error('Session too large');
  const previous = res.getHeader('Set-Cookie') || [];
  res.setHeader('Set-Cookie', [...(Array.isArray(previous) ? previous : [previous]), text]);
}
export function writeSession(res, session) {
  setCookie(res, SESSION_COOKIE, seal(session, SESSION_COOKIE), session.remember ? (session.exp - Date.now()) / 1000 : undefined);
}
export function requireSession(req) {
  config();
  if (!isCanonicalHost(req)) {
    throw Object.assign(new Error('請從固定的網站網址開啟系統'), { status: 409 });
  }
  const session = unseal(cookie(req, SESSION_COOKIE), SESSION_COOKIE);
  if (!session || !allowedEmails().includes(session.email)) {
    throw Object.assign(new Error('請先登入'), { status: 401 });
  }
  return session;
}
export function requireSameOrigin(req) {
  if (req.headers.origin !== config().origin) throw Object.assign(new Error('不允許的請求來源'), { status: 403 });
}
export function noStore(res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Vary', 'Cookie');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}
export function errorResponse(res, error) {
  return res.status(error.status || 503).json({ error: error.status ? error.message : '服務尚未設定完成或暫時無法連線，請稍後再試' });
}
