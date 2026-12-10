// גיבוי ושחזור
//   GET  /api/backup   כל הנתונים (בלי תוכן הקבצים – הדפדפן מוריד כל קובץ בנפרד ומצרף לגיבוי)
//   POST /api/backup   שחזור: מחליף את כל הנתונים בנתוני הגיבוי (הקבצים מועלים אחר כך אחד-אחד)
const { q, ensureSchema, getPool } = require('../lib/db');
const { send, readBody, isAuthed } = require('../lib/http');

const TABLES = {
  budget_items: ['id', 'category', 'name', 'qty', 'unit_price', 'amount', 'paid', 'note', 'sort', 'created_at'],
  vendors: ['id', 'category', 'name', 'price', 'price_text', 'includes', 'location', 'phone', 'notes', 'status', 'deposit', 'rating', 'budget_item_id', 'sort', 'created_at', 'instagram'],
  payments: ['id', 'budget_item_id', 'amount', 'payer', 'method', 'paid_on', 'description', 'note', 'created_at'],
};

module.exports = async (req, res) => {
  if (!isAuthed(req)) return send(res, 401, { error: 'צריך להתחבר' });
  try {
    await ensureSchema();

    if (req.method === 'GET') {
      const out = { app: 'zohar-ziv-wedding', version: 1, exported_at: new Date().toISOString() };
      out.settings = (await q('SELECT data FROM settings WHERE id = 1')).rows[0]?.data || {};
      for (const [t, cols] of Object.entries(TABLES)) {
        out[t] = (await q(`SELECT ${cols.join(', ')} FROM ${t} ORDER BY id`)).rows;
      }
      for (const p of out.payments) if (p.paid_on instanceof Date) p.paid_on = p.paid_on.toISOString().slice(0, 10);
      out.files = (await q('SELECT id, vendor_id, name, mime, size, created_at FROM vendor_files ORDER BY id')).rows;
      out.photos = (await q('SELECT id AS vendor_id, photo_mime AS mime FROM vendors WHERE photo IS NOT NULL ORDER BY id')).rows;
      return send(res, 200, out, { 'Content-Disposition': 'attachment; filename="wedding-backup.json"' });
    }

    if (req.method === 'POST') {
      const b = await readBody(req);
      if (b.app !== 'zohar-ziv-wedding' || b.version !== 1 || !b.settings
          || !Array.isArray(b.budget_items) || !Array.isArray(b.vendors) || !Array.isArray(b.payments)) {
        return send(res, 400, { error: 'זה לא קובץ גיבוי של האתר' });
      }
      const client = await getPool().connect();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM vendor_files');
        await client.query('DELETE FROM payments');
        await client.query('DELETE FROM vendors');
        await client.query('DELETE FROM budget_items');
        await client.query('UPDATE settings SET data = $1 WHERE id = 1', [JSON.stringify(b.settings)]);
        for (const [t, cols] of Object.entries(TABLES)) {
          for (const row of b[t]) {
            const use = cols.filter((c) => row[c] !== undefined);
            await client.query(
              `INSERT INTO ${t} (${use.join(', ')}) VALUES (${use.map((_, i) => '$' + (i + 1)).join(', ')})`,
              use.map((c) => row[c]));
          }
          await client.query(`SELECT setval(pg_get_serial_sequence('${t}', 'id'), COALESCE((SELECT MAX(id) FROM ${t}), 0) + 1, false)`);
        }
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
      return send(res, 200, { ok: true });
    }

    send(res, 405, { error: 'Method not allowed' });
  } catch (e) {
    if (e.code === 'NO_DB') return send(res, 503, { error: 'NO_DB' });
    console.error(e);
    send(res, 500, { error: 'שגיאת שרת', message: e.message });
  }
};
