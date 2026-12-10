// חיבור למסד הנתונים של Vercel (Postgres דרך Neon) + יצירת טבלאות ונתוני פתיחה מהאקסל
const { Pool } = require('pg');
const { SEED_SETTINGS, SEED_BUDGET, SEED_VENDORS, SEED_PAYMENTS } = require('./seed');
// זיהוי מילות מפתח – אם משהו בו נכשל, האתר ממשיך לעבוד בלעדיו
let matchPayment = null;
try { ({ matchPayment } = require('./match')); } catch (e) { console.error('match.js not loaded', e); }

const connectionString =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING;

let pool;
function getPool() {
  if (!connectionString) {
    const err = new Error('NO_DB');
    err.code = 'NO_DB';
    throw err;
  }
  if (!pool) {
    const isLocal = /localhost|127\.0\.0\.1|\/tmp/.test(connectionString);
    pool = new Pool({
      connectionString,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 3,
    });
  }
  return pool;
}

async function q(text, params) {
  return getPool().query(text, params);
}

let ready = null;
function ensureSchema() {
  if (!ready) {
    ready = (async () => {
      await q(`CREATE TABLE IF NOT EXISTS settings (
        id INT PRIMARY KEY DEFAULT 1,
        data JSONB NOT NULL
      )`);
      await q(`CREATE TABLE IF NOT EXISTS budget_items (
        id SERIAL PRIMARY KEY,
        category TEXT NOT NULL,
        name TEXT NOT NULL,
        qty NUMERIC,
        unit_price NUMERIC,
        amount NUMERIC,
        paid NUMERIC NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT '',
        sort INT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await q(`CREATE TABLE IF NOT EXISTS vendors (
        id SERIAL PRIMARY KEY,
        category TEXT NOT NULL,
        name TEXT NOT NULL,
        price NUMERIC,
        price_text TEXT NOT NULL DEFAULT '',
        includes TEXT NOT NULL DEFAULT '',
        location TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'considering',
        deposit NUMERIC NOT NULL DEFAULT 0,
        rating INT NOT NULL DEFAULT 0,
        budget_item_id INT,
        sort INT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await q(`CREATE TABLE IF NOT EXISTS payments (
        id SERIAL PRIMARY KEY,
        budget_item_id INT,
        amount NUMERIC NOT NULL DEFAULT 0,
        payer TEXT NOT NULL DEFAULT '',
        method TEXT NOT NULL DEFAULT '',
        paid_on DATE,
        note TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      // קבצים של ספקים (חוזים, הצעות מחיר) – נשמרים במסד עצמו, בלי שירות נוסף
      await q(`CREATE TABLE IF NOT EXISTS vendor_files (
        id SERIAL PRIMARY KEY,
        vendor_id INT NOT NULL,
        name TEXT NOT NULL,
        mime TEXT NOT NULL DEFAULT 'application/octet-stream',
        size INT NOT NULL DEFAULT 0,
        data BYTEA NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await q('CREATE INDEX IF NOT EXISTS vendor_files_vendor ON vendor_files (vendor_id)');
      // תמונה וקישור לאינסטגרם לכל ספק (התמונה לא נשלחת עם שאר הנתונים – רק דרך /api/photo)
      await q(`ALTER TABLE vendors ADD COLUMN IF NOT EXISTS instagram TEXT NOT NULL DEFAULT ''`);
      await q('ALTER TABLE vendors ADD COLUMN IF NOT EXISTS photo BYTEA');
      await q(`ALTER TABLE vendors ADD COLUMN IF NOT EXISTS photo_mime TEXT NOT NULL DEFAULT ''`);
      await q('ALTER TABLE vendors ADD COLUMN IF NOT EXISTS photo_at TIMESTAMPTZ');
      // "על מה שילמנו" – טקסט חופשי (נוסף אחרי הגרסה הראשונה)
      await q(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''`);
      await q(`UPDATE payments SET description = note, note = '' WHERE description = '' AND note <> ''`);

      // נתוני פתיחה – רק בפעם הראשונה (כשהכול ריק)
      const s = await q('SELECT 1 FROM settings WHERE id = 1');
      if (s.rowCount === 0) {
        await q('INSERT INTO settings (id, data) VALUES (1, $1)', [JSON.stringify(SEED_SETTINGS)]);
        const b = await q('SELECT COUNT(*)::int AS n FROM budget_items');
        if (b.rows[0].n === 0) {
          let i = 0;
          for (const it of SEED_BUDGET) {
            await q(
              `INSERT INTO budget_items (category, name, qty, unit_price, amount, paid, note, sort)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
              [it.category, it.name, it.qty ?? null, it.unit_price ?? null, it.amount ?? null, it.paid ?? 0, it.note ?? '', i++]
            );
          }
        }
        const v = await q('SELECT COUNT(*)::int AS n FROM vendors');
        if (v.rows[0].n === 0) {
          let i = 0;
          for (const it of SEED_VENDORS) {
            let budgetId = null;
            if (it.link) {
              const r = await q('SELECT id FROM budget_items WHERE name = $1 LIMIT 1', [it.link]);
              budgetId = r.rows[0]?.id ?? null;
            }
            await q(
              `INSERT INTO vendors (category, name, price, price_text, includes, location, notes, status, deposit, budget_item_id, sort)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
              [it.category, it.name, it.price ?? null, it.price_text ?? '', it.includes ?? '', it.location ?? '',
               it.notes ?? '', it.status ?? 'considering', it.deposit ?? 0, budgetId, i++]
            );
          }
        }
        const p = await q('SELECT COUNT(*)::int AS n FROM payments');
        if (p.rows[0].n === 0) {
          for (const it of SEED_PAYMENTS) {
            const r = it.item ? await q('SELECT id FROM budget_items WHERE name = $1 LIMIT 1', [it.item]) : { rows: [] };
            await q('INSERT INTO payments (budget_item_id, amount, payer, method, description) VALUES ($1,$2,$3,$4,$5)',
              [r.rows[0]?.id ?? null, it.amount, it.payer || '', it.method || '', it.description || '']);
          }
        }
      } else {
        // שדרוג: סכומי "שולם" ישנים בשורות התקציב הופכים לתשלומים מפורטים
        const old = await q('SELECT id, paid FROM budget_items WHERE paid > 0');
        for (const r of old.rows) {
          await q(`INSERT INTO payments (budget_item_id, amount, description)
                   VALUES ($1, $2, (SELECT name FROM budget_items WHERE id = $1))`, [r.id, r.paid]);
          await q('UPDATE budget_items SET paid = 0 WHERE id = $1', [r.id]);
        }
      }
      try { await autoLinkOnce(); } catch (e) { console.error('autoLinkOnce failed', e); }
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

// פעם אחת: תשלומים שנרשמו בלי שורת תקציב מקושרים לפי מילות מפתח,
// והערה ישנה "ענבל – שולמה מקדמה 700 ₪" מתקצרת (המקדמה מוצגת עכשיו אוטומטית מתוך התשלומים)
async function autoLinkOnce() {
  const s = await q('SELECT data FROM settings WHERE id = 1');
  const settings = s.rows[0]?.data;
  if (!settings || settings.autoLinkV1 || !matchPayment) return;
  const budget = (await q('SELECT id, name, category FROM budget_items')).rows;
  const vendors = (await q('SELECT id, name, category, status, budget_item_id FROM vendors')).rows;
  const links = settings.vendorCategoryLinks || {};
  const linkOf = (v) => {
    if (!v) return null;
    if (v.budget_item_id) return budget.find((b) => b.id === v.budget_item_id) || null;
    const nm = links[v.category];
    return nm ? budget.find((b) => b.name === nm) || null : null;
  };
  const pays = (await q(`SELECT id, description, note FROM payments WHERE budget_item_id IS NULL`)).rows;
  for (const p of pays) {
    const m = matchPayment(`${p.description} ${p.note}`, budget, vendors, linkOf);
    if (m && m.item) await q('UPDATE payments SET budget_item_id = $2 WHERE id = $1', [p.id, m.item.id]);
  }
  await q(`UPDATE budget_items b SET note = btrim(regexp_replace(note, '\\s*[–-]?\\s*שולמה מקדמה.*$', ''))
           WHERE note LIKE '%שולמה מקדמה%' AND EXISTS (SELECT 1 FROM payments p WHERE p.budget_item_id = b.id)`);
  settings.autoLinkV1 = true;
  await q('UPDATE settings SET data = $1 WHERE id = 1', [JSON.stringify(settings)]);
}

function resetSchema() { ready = null; }

module.exports = { q, ensureSchema, resetSchema, getPool };
