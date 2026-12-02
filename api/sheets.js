import { requireSession, requireSameOrigin, noStore, errorResponse } from '../lib/session.js';
import { sheetToken } from '../lib/google.js';

export function sheetPath(raw) {
  if (typeof raw !== 'string' || raw.length > 12000) return null;
  const [pathname, ...search] = raw.split('?');
  if (!/^(?:|:batchUpdate|\/values:batchGet|\/values\/[^/?]+)$/.test(pathname) || /\.\.|[\\#]/.test(raw)) return null;
  const params = new URLSearchParams(search.join('?'));
  if ([...params.keys()].some(k => !['fields','ranges','valueInputOption','insertDataOption'].includes(k))) return null;
  return pathname + (params.size ? `?${params}` : '');
}
export default async function handler(req, res) {
  noStore(res);
  try {
    requireSession(req);
    if (!['GET', 'POST', 'PUT'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed' });
    if (req.method !== 'GET') requireSameOrigin(req);
    const path = sheetPath(req.query.path);
    if (path === null) return res.status(400).json({ error: '無效的資料請求' });
    const token = await sheetToken();
    const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(process.env.GOOGLE_SHEET_ID)}${path}`, {
      method: req.method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(req.method === 'GET' ? {} : { body: JSON.stringify(req.body) })
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: { message: '試算表操作失敗，請檢查連線與服務帳號權限' } });
    return res.status(200).json(data);
  } catch (error) { return errorResponse(res, error); }
}
