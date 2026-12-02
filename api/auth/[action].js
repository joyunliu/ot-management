import { createHash, randomBytes } from 'node:crypto';
import {
  config, allowedEmails, seal, unseal, cookie, setCookie, writeSession,
  requireSession, requireSameOrigin, isCanonicalHost, noStore, errorResponse,
  SESSION_COOKIE, FLOW_COOKIE, CALENDAR_SCOPES
} from '../../lib/session.js';
import { oauthClient } from '../../lib/google.js';

export default async function handler(req, res) {
  noStore(res);
  res.setHeader('Referrer-Policy', 'no-referrer');
  const action = req.query.action;
  try {
    const { origin } = config();
    // Vercel's Visit button can open an immutable deployment URL. Move the
    // top-level page to APP_URL before setting or looking up host-only cookies.
    if (!isCanonicalHost(req)) {
      if (req.method === 'GET' && action === 'session') {
        return res.status(200).json({ canonicalOrigin: origin });
      }
      if (req.method === 'GET' && ['start', 'callback'].includes(action)) {
        const target = new URL(`/api/auth/${action}`, origin);
        const keys = action === 'start' ? ['remember', 'calendar'] : ['code', 'state', 'error'];
        for (const key of keys) {
          if (typeof req.query[key] === 'string') target.searchParams.set(key, req.query[key]);
        }
        return res.redirect(302, target.toString());
      }
      return res.status(409).json({ error: '請從固定的網站網址開啟系統' });
    }
    if (action === 'session' && req.method === 'GET') {
      const session = requireSession(req);
      return res.status(200).json({ email: session.email, calendarConnected: CALENDAR_SCOPES.every(s => (session.scope || '').split(' ').includes(s)), expiresAt: session.exp });
    }
    if (action === 'logout' && req.method === 'POST') {
      requireSameOrigin(req);
      setCookie(res, SESSION_COOKIE, '', 0);
      setCookie(res, FLOW_COOKIE, '', 0);
      return res.status(200).json({ ok: true });
    }
    if (action === 'start' && req.method === 'GET') {
      const calendar = req.query.calendar === '1';
      const current = calendar ? requireSession(req) : null;
      const state = randomBytes(32).toString('base64url');
      const nonce = randomBytes(32).toString('base64url');
      const verifier = randomBytes(32).toString('base64url');
      const flow = { state, nonce, verifier, calendar, email: current?.email,
        remember: current ? current.remember : req.query.remember === '1', exp: Date.now() + 10 * 60 * 1000 };
      setCookie(res, FLOW_COOKIE, seal(flow, FLOW_COOKIE), 600);
      const url = oauthClient().generateAuthUrl({
        scope: ['openid', 'email', ...(calendar ? CALENDAR_SCOPES : [])],
        access_type: calendar ? 'offline' : 'online', include_granted_scopes: true,
        prompt: calendar ? 'consent' : 'select_account', state, nonce,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
        ...(current ? { login_hint: current.email } : {})
      });
      return res.redirect(302, url);
    }
    if (action === 'callback' && req.method === 'GET') {
      const flow = unseal(cookie(req, FLOW_COOKIE), FLOW_COOKIE);
      setCookie(res, FLOW_COOKIE, '', 0);
      if (!flow || typeof req.query.state !== 'string' || req.query.state !== flow.state) {
        return res.redirect(302, `${origin}/?auth_error=flow_expired`);
      }
      if (req.query.error) {
        return res.redirect(302, `${origin}/?auth_error=${req.query.error === 'access_denied' ? 'cancelled' : 'failed'}`);
      }
      if (typeof req.query.code !== 'string') {
        return res.redirect(302, `${origin}/?auth_error=failed`);
      }
      const client = oauthClient();
      const { tokens } = await client.getToken({ code: req.query.code, codeVerifier: flow.verifier });
      const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: process.env.GOOGLE_CLIENT_ID });
      const identity = ticket.getPayload();
      const email = String(identity.email || '').toLowerCase();
      if (!identity.email_verified || identity.nonce !== flow.nonce || !allowedEmails().includes(email) || (flow.calendar && email !== flow.email)) {
        return res.redirect(302, `${origin}/?auth_error=not_allowed`);
      }
      const previous = flow.calendar ? requireSession(req) : null;
      if (previous && previous.email !== email) throw Object.assign(new Error('請使用同一個帳號連接日曆'), { status: 403 });
      const session = { email, remember: flow.remember,
        exp: previous?.exp || Date.now() + (flow.remember ? 30 * 86400_000 : 8 * 3600_000),
        scope: tokens.scope || previous?.scope || '',
        tokens: flow.calendar ? {
          access_token: tokens.access_token,
          refresh_token: tokens.refresh_token || previous?.tokens?.refresh_token,
          expiry_date: tokens.expiry_date
        } : {} };
      writeSession(res, session);
      return res.redirect(302, `${origin}/${flow.calendar ? '?calendar_connected=1' : ''}`);
    }
    return res.status(405).json({ error: '不支援的操作' });
  } catch (error) {
    if (action === 'callback') {
      try { return res.redirect(302, `${config().origin}/?auth_error=failed`); } catch { return errorResponse(res, error); }
    }
    return errorResponse(res, error);
  }
}
