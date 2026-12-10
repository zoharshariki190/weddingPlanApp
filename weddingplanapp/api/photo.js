// תמונה של ספק
//   GET    /api/photo?vendor=ID            התמונה עצמה
//   POST   /api/photo?vendor=ID&type=...   גוף = התמונה (כבר מוקטנת בדפדפן)
//   DELETE /api/photo?vendor=ID
const { q, ensureSchema } = require('../lib/db');
const { send, isAuthed } = require('../lib/http');

const MAX = 3 * 1024 * 1024;

async function rawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > MAX) { const e = new Error('TOO_BIG'); e.code = 'TOO_BIG'; throw e; } chunks.push(c); }
  return Buffer.concat(chunks);
}

module.exports = async (req, res) => {
  if (!isAuthed(req)) return send(res, 401, { error: 'צריך להתחבר' });
  const url = new URL(req.url, 'http://x');
  const id = parseInt(url.searchParams.get('vendor'), 10);
  try {
    await ensureSchema();
    if (req.method === 'GET') {
      const r = await q('SELECT photo, photo_mime FROM vendors WHERE id = $1', [id]);
      const p = r.rows[0];
      if (!p || !p.photo) return send(res, 404, { error: 'אין תמונה' });
      res.statusCode = 200;
      res.setHeader('Content-Type', p.photo_mime || 'image/jpeg');
      res.setHeader('Content-Length', p.photo.length);
      // הכתובת כוללת גרסה (v=...), אז אפשר לשמור בזיכרון של הדפדפן הרבה זמן
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      return res.end(p.photo);
    }
    if (req.method === 'POST') {
      const type = (url.searchParams.get('type') || 'image/jpeg').replace(/[^\w.+\/-]/g, '');
      if (!/^image\//.test(type)) return send(res, 400, { error: 'צריך קובץ תמונה' });
      const data = await rawBody(req);
      if (!data.length) return send(res, 400, { error: 'התמונה ריקה' });
      const r = await q('UPDATE vendors SET photo = $2, photo_mime = $3, photo_at = now() WHERE id = $1', [id, data, type]);
      if (!r.rowCount) return send(res, 404, { error: 'הספק לא נמצא' });
      return send(res, 200, { ok: true });
    }
    if (req.method === 'DELETE') {
      await q(`UPDATE vendors SET photo = NULL, photo_mime = '', photo_at = NULL WHERE id = $1`, [id]);
      return send(res, 200, { ok: true });
    }
    send(res, 405, { error: 'Method not allowed' });
  } catch (e) {
    if (e.code === 'TOO_BIG') return send(res, 413, { error: 'התמונה גדולה מדי' });
    if (e.code === 'NO_DB') return send(res, 503, { error: 'NO_DB' });
    console.error(e);
    send(res, 500, { error: 'שגיאת שרת', message: e.message });
  }
};
