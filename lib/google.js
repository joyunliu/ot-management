import { OAuth2Client, JWT } from 'google-auth-library';
import { config, CALENDAR_SCOPES, writeSession } from './session.js';

export function oauthClient() {
  return new OAuth2Client(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, config().callback);
}
export async function calendarAccess(session, res) {
  if (!CALENDAR_SCOPES.every(scope => (session.scope || '').split(' ').includes(scope))) {
    throw Object.assign(new Error('請先連接 Google 日曆'), { status: 409 });
  }
  const client = oauthClient();
  client.setCredentials(session.tokens);
  try {
    const { token } = await client.getAccessToken();
    if (!token) throw new Error('Missing token');
    session.tokens = client.credentials;
    // Do not put ID tokens in cookies: they are not needed after verification.
    delete session.tokens.id_token;
    writeSession(res, session);
    return token;
  } catch {
    throw Object.assign(new Error('Google 日曆授權已失效，請重新連接'), { status: 409 });
  }
}
let serviceClient;
export async function sheetToken() {
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || !process.env.GOOGLE_PRIVATE_KEY || !process.env.GOOGLE_SHEET_ID) {
    throw new Error('Spreadsheet configuration missing');
  }
  serviceClient ||= new JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/spreadsheets']
  });
  const { token } = await serviceClient.getAccessToken();
  return token;
}
