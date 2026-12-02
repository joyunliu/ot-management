import { requireSession, noStore, errorResponse } from '../lib/session.js';
import { calendarAccess } from '../lib/google.js';

export default async function handler(req, res) {
  noStore(res);
  try {
    const session = requireSession(req);
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const token = await calendarAccess(session, res);
    const calendarId = typeof req.query.calendarId === 'string' ? req.query.calendarId : '';
    const events = req.query.action === 'events';
    if (events && (!calendarId || calendarId.length > 1024)) return res.status(400).json({ error: '請選擇日曆' });
    const start = new Date(req.query.start), end = new Date(req.query.end);
    if (events && (!Number.isFinite(+start) || !Number.isFinite(+end) || end <= start || end - start > 100 * 86400_000)) {
      return res.status(400).json({ error: '讀取範圍不得超過 100 天' });
    }
    const base = 'https://www.googleapis.com/calendar/v3/';
    const url = new URL(events ? `${base}calendars/${encodeURIComponent(calendarId)}/events` : `${base}users/me/calendarList`);
    if (events) {
      url.search = new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: 'true', showDeleted: 'true', maxResults: '2500', timeZone: 'Asia/Taipei', fields: 'items(id,summary,status,start,end,recurringEventId),nextPageToken' });
    } else url.search = new URLSearchParams({ maxResults: '250', fields: 'items(id,summary,primary),nextPageToken' });
    const items = [];
    do {
      const response = await fetch(url, { method: 'GET', headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw Object.assign(new Error(response.status === 403 ? '請確認已啟用 Calendar API 並允許讀取日曆' : '無法讀取 Google 日曆，請重新連接後再試'), { status: response.status === 403 ? 403 : 409 });
      const data = await response.json();
      items.push(...(data.items || []));
      if (!data.nextPageToken) break;
      url.searchParams.set('pageToken', data.nextPageToken);
    } while (true);
    return res.status(200).json({ items });
  } catch (error) { return errorResponse(res, error); }
}
