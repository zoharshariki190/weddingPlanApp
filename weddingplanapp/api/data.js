// API יחיד לכל הנתונים: GET מחזיר הכול, POST מבצע פעולה ומחזיר את המצב המעודכן
const { q, ensureSchema, resetSchema } = require('../lib/db');
const { send, readBody, isAuthed } = require('../lib/http');

const num = (v) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));
const str = (v, max = 5000) => String(v ?? '').slice(0, max);
const STATUSES = ['considering', 'chosen', 'rejected'];

async function state() {
  const [s, b, v, p, f] = await Promise.all([
    q('SELECT data FROM settings WHERE id = 1'),
    q('SELECT * FROM budget_items ORDER BY sort, id'),
    q(`SELECT id, category, name, price, price_text, includes, location, phone, notes, status, deposit, rating,
              budget_item_id, sort, created_at, instagram, (photo IS NOT NULL) AS has_photo,
              COALESCE(EXTRACT(EPOCH FROM photo_at)::bigint, 0) AS photo_v
       FROM vendors ORDER BY sort, id`),
    q(`SELECT id, budget_item_id, amount, payer, method, description, note, to_char(paid_on, 'YYYY-MM-DD') AS paid_on, created_at
       FROM payments ORDER BY paid_on DESC NULLS LAST, id DESC`),
    q('SELECT id, vendor_id, name, mime, size, created_at FROM vendor_files ORDER BY id'),
  ]);
  const fix = (r) => {
    const o = { ...r };
    for (const k of ['qty', 'unit_price', 'amount', 'paid', 'price', 'deposit']) if (k in o && o[k] !== null) o[k] = Number(o[k]);
    return o;
  };
  return { settings: s.rows[0]?.data || {}, budget: b.rows.map(fix), vendors: v.rows.map(fix), payments: p.rows.map(fix), files: f.rows };
}

async function getSettings() {
  return (await q('SELECT data FROM settings WHERE id = 1')).rows[0]?.data || {};
}
async function putSettings(s) {
  await q('UPDATE settings SET data = $1 WHERE id = 1', [JSON.stringify(s)]);
}

async function nextSort(table) {
  const r = await q(`SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM ${table}`);
  return r.rows[0].n;
}

const ops = {
  async 'settings.save'({ data }) {
    if (!data || typeof data !== 'object') throw new Error('bad settings');
    await q('UPDATE settings SET data = $1 WHERE id = 1', [JSON.stringify(data)]);
  },

  async 'budget.upsert'({ item }) {
    const vals = [str(item.category, 100) || 'כללי', str(item.name, 200) || 'פריט חדש', num(item.qty), num(item.unit_price),
      num(item.amount), 0, str(item.note, 2000)];
    if (item.id) {
      await q(`UPDATE budget_items SET category=$1, name=$2, qty=$3, unit_price=$4, amount=$5, paid=$6, note=$7 WHERE id=$8`,
        [...vals, item.id]);
    } else {
      await q(`INSERT INTO budget_items (category, name, qty, unit_price, amount, paid, note, sort) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [...vals, await nextSort('budget_items')]);
    }
  },
  async 'budget.delete'({ id }) {
    await q('UPDATE vendors SET budget_item_id = NULL WHERE budget_item_id = $1', [id]);
    await q('UPDATE payments SET budget_item_id = NULL WHERE budget_item_id = $1', [id]);
    await q('DELETE FROM budget_items WHERE id = $1', [id]);
  },
  async 'budget.renameCategory'({ from, to }) {
    await q('UPDATE budget_items SET category = $2 WHERE category = $1', [str(from, 100), str(to, 100)]);
  },

  async 'vendor.upsert'({ item }) {
    const status = STATUSES.includes(item.status) ? item.status : 'considering';
    const vals = [str(item.category, 100) || 'כללי', str(item.name, 200) || 'ספק חדש', num(item.price), str(item.price_text, 100),
      str(item.includes), str(item.location, 200), str(item.phone, 50), str(item.notes), status, num(item.deposit) || 0,
      Math.max(0, Math.min(5, parseInt(item.rating) || 0)), num(item.budget_item_id), str(item.instagram, 300).trim()];
    if (item.id) {
      await q(`UPDATE vendors SET category=$1, name=$2, price=$3, price_text=$4, includes=$5, location=$6, phone=$7, notes=$8,
               status=$9, deposit=$10, rating=$11, budget_item_id=$12, instagram=$13 WHERE id=$14`, [...vals, item.id]);
      return { savedId: Number(item.id) };
    }
    const r = await q(`INSERT INTO vendors (category, name, price, price_text, includes, location, phone, notes, status, deposit, rating,
             budget_item_id, instagram, sort) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [...vals, await nextSort('vendors')]);
    return { savedId: r.rows[0].id };
  },
  async 'vendor.delete'({ id }) {
    await q('DELETE FROM vendor_files WHERE vendor_id = $1', [id]);
    await q('DELETE FROM vendors WHERE id = $1', [id]);
  },
  async 'vendor.status'({ id, status }) {
    if (!STATUSES.includes(status)) throw new Error('bad status');
    await q('UPDATE vendors SET status = $2 WHERE id = $1', [id, status]);
  },
  // בחירת ספק: מסמנים "נבחר", מחזירים את הנבחר הקודם באותה קטגוריה ל"בבדיקה", ומעדכנים את שורת התקציב המקושרת
  // אפשר לבחור כמה ספקים באותה קטגוריה (למשל סטילס וגם מגנטים).
  // רק ספקים שנשלחו ב-replaceIds חוזרים ל"בבדיקה".
  async 'vendor.choose'({ id, budgetItemId, updateBudget, replaceIds }) {
    const r = await q('SELECT * FROM vendors WHERE id = $1', [id]);
    const v = r.rows[0];
    if (!v) throw new Error('vendor not found');
    const repl = (Array.isArray(replaceIds) ? replaceIds : []).map(Number).filter((x) => x && x !== Number(id));
    if (repl.length) {
      await q(`UPDATE vendors SET status = 'considering' WHERE category = $1 AND status = 'chosen' AND id = ANY($2::int[])`, [v.category, repl]);
    }
    await q(`UPDATE vendors SET status = 'chosen', budget_item_id = $2 WHERE id = $1`, [id, num(budgetItemId)]);
    if (updateBudget && budgetItemId && v.price !== null) {
      await q(`UPDATE budget_items SET amount = $2, qty = NULL, unit_price = NULL, note = $3 WHERE id = $1`,
        [budgetItemId, v.price, `נבחר: ${v.name}`]);
    }
    // מקדמה שנרשמה אצל הספק נכנסת לתשלומים (אם עוד אין תשלום על השורה הזו)
    if (budgetItemId && Number(v.deposit) > 0) {
      const has = await q('SELECT 1 FROM payments WHERE budget_item_id = $1 LIMIT 1', [budgetItemId]);
      if (has.rowCount === 0) {
        await q('INSERT INTO payments (budget_item_id, amount, description) VALUES ($1,$2,$3)', [budgetItemId, v.deposit, `מקדמה – ${v.name}`]);
      }
    }
  },
  async 'payment.upsert'({ item }) {
    const amount = num(item.amount);
    if (!amount) throw new Error('צריך סכום');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(item.paid_on || '') ? item.paid_on : null;
    const vals = [num(item.budget_item_id), amount, str(item.payer, 100), str(item.method, 100), date,
      str(item.description, 300), str(item.note, 1000)];
    if (item.id) {
      await q(`UPDATE payments SET budget_item_id=$1, amount=$2, payer=$3, method=$4, paid_on=$5, description=$6, note=$7
               WHERE id=$8`, [...vals, item.id]);
    } else {
      await q(`INSERT INTO payments (budget_item_id, amount, payer, method, paid_on, description, note)
               VALUES ($1,$2,$3,$4,$5,$6,$7)`, vals);
    }
  },
  async 'payment.delete'({ id }) {
    await q('DELETE FROM payments WHERE id = $1', [id]);
  },
  // קטגוריות ספקים ריקות (למשל "רב" לפני שיש ספקים) נשמרות בהגדרות
  async 'vcat.add'({ name, budgetItemName }) {
    const n = str(name, 100).trim();
    if (!n) throw new Error('צריך שם לקטגוריה');
    const s = await getSettings();
    s.vendorCategories = [...new Set([...(s.vendorCategories || []), n])];
    if (budgetItemName) s.vendorCategoryLinks = { ...(s.vendorCategoryLinks || {}), [n]: str(budgetItemName, 200) };
    await putSettings(s);
  },
  async 'vcat.delete'({ name }) {
    const used = await q('SELECT 1 FROM vendors WHERE category = $1 LIMIT 1', [name]);
    if (used.rowCount) throw new Error('יש ספקים בקטגוריה הזו – אפשר למחוק רק קטגוריה ריקה');
    const s = await getSettings();
    s.vendorCategories = (s.vendorCategories || []).filter((c) => c !== name);
    if (s.vendorCategoryLinks) delete s.vendorCategoryLinks[name];
    await putSettings(s);
  },
  async 'vendor.renameCategory'({ from, to }) {
    const s = await getSettings();
    s.vendorCategories = [...new Set((s.vendorCategories || []).map((c) => (c === from ? to : c)))];
    if (s.vendorCategoryLinks && from in s.vendorCategoryLinks) {
      s.vendorCategoryLinks[to] = s.vendorCategoryLinks[from]; delete s.vendorCategoryLinks[from];
    }
    await putSettings(s);
    await q('UPDATE vendors SET category = $2 WHERE category = $1', [str(from, 100), str(to, 100)]);
  },
};

module.exports = async (req, res) => {
  if (!isAuthed(req)) return send(res, 401, { error: 'צריך להתחבר' });
  try {
    await ensureSchema();
    if (req.method === 'GET') {
      try { return send(res, 200, await state()); }
      catch (e) {
        if (e.code !== '42P01') throw e; // טבלה נמחקה – יוצרים מחדש
        resetSchema(); await ensureSchema();
        return send(res, 200, await state());
      }
    }
    if (req.method === 'POST') {
      const body = await readBody(req);
      const fn = ops[body.op];
      if (!fn) return send(res, 400, { error: 'פעולה לא מוכרת' });
      const extra = await fn(body);
      return send(res, 200, { ...(await state()), ...(extra || {}) });
    }
    send(res, 405, { error: 'Method not allowed' });
  } catch (e) {
    if (e.code === 'NO_DB') {
      return send(res, 503, { error: 'NO_DB', message: 'מסד הנתונים עוד לא מחובר. חברו Postgres (Neon) לפרויקט ב-Vercel ופרסו מחדש.' });
    }
    console.error(e);
    send(res, 500, { error: 'שגיאת שרת', message: e.message });
  }
};
