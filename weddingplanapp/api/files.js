// קבצים של ספקים (חוזה / הסכם / הצעת מחיר)
//   POST   /api/files?vendor=ID&name=...   גוף הבקשה = תוכן הקובץ
//   GET    /api/files?id=ID                 פתיחה / הורדה
//   DELETE /api/files?id=ID
const { q, ensureSchema } = require('../lib/db');
const { send, isAuthed } = require('../lib/http');

const MAX = 4 * 1024 * 1024; // Vercel מגביל בקשה ל-4.5MB

async function rawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'binary');
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX) { const e = new Error('TOO_BIG'); e.code = 'TOO_BIG'; throw e; }
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

module.exports = async (req, res) => {
  if (!isAuthed(req)) return send(res, 401, { error: 'צריך להתחבר' });
  const url = new URL(req.url, 'http://x');
  const id = parseInt(url.searchParams.get('id'), 10);
  try {
    await ensureSchema();

    if (req.method === 'GET') {
      const r = await q('SELECT name, mime, data FROM vendor_files WHERE id = $1', [id]);
      const f = r.rows[0];
      if (!f) return send(res, 404, { error: 'הקובץ לא נמצא' });
      const download = url.searchParams.get('download') === '1';
      res.statusCode = 200;
      res.setHeader('Content-Type', f.mime || 'application/octet-stream');
      res.setHeader('Content-Length', f.data.length);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      const ascii = f.name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
      res.setHeader('Content-Disposition',
        `${download ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
      return res.end(f.data);
    }

    if (req.method === 'POST') {
      const vendorId = parseInt(url.searchParams.get('vendor'), 10);
      const v = await q('SELECT 1 FROM vendors WHERE id = $1', [vendorId]);
      if (!v.rowCount) return send(res, 404, { error: 'הספק לא נמצא' });
      const name = (url.searchParams.get('name') || 'קובץ').slice(0, 200);
      // הקובץ נשלח כ-octet-stream (כך Vercel מעביר את הבייטים כמו שהם); הסוג האמיתי מגיע בפרמטר
      const mime = (url.searchParams.get('type') || 'application/octet-stream').replace(/[^\w.+\/-]/g, '').slice(0, 100) || 'application/octet-stream';
      const data = await rawBody(req);
      if (!data.length) return send(res, 400, { error: 'הקובץ ריק' });
      if (data.length > MAX) return send(res, 413, { error: 'TOO_BIG' });
      const r = await q('INSERT INTO vendor_files (vendor_id, name, mime, size, data) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [vendorId, name, mime, data.length, data]);
      return send(res, 200, { ok: true, id: r.rows[0].id });
    }

    if (req.method === 'DELETE') {
      await q('DELETE FROM vendor_files WHERE id = $1', [id]);
      return send(res, 200, { ok: true });
    }

    send(res, 405, { error: 'Method not allowed' });
  } catch (e) {
    if (e.code === 'TOO_BIG') return send(res, 413, { error: 'TOO_BIG' });
    if (e.code === 'NO_DB') return send(res, 503, { error: 'NO_DB' });
    console.error(e);
    send(res, 500, { error: 'שגיאת שרת', message: e.message });
  }
};
