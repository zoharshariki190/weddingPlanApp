// עותק של public/match.js לשימוש השרת (Vercel לא מצרף את public לפונקציות). לשנות את שניהם יחד.
/* זיהוי לפי מילות מפתח: על איזו שורה בתקציב נכתב תשלום ("מקדמה למנהל אירוע" ← מנהל אירוע).
   משותף לדפדפן (window.WedMatch) ולשרת (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WedMatch = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
  const norm = (s, dropParens = true) => String(s || '')
    .replace(dropParens ? /\([^)]*\)/g : /(?!)/g, ' ')   // בשמות: "ריי (סטודנטים)" ← ריי
    .replace(/[׳'"״`]/g, '')                   // דיג'יי ← דיגיי
    .replace(/[ךםןףץ]/g, (c) => FINALS[c])     // צלם ≈ צלמים
    .toLowerCase()
    .replace(/[^א-תa-z0-9]+/g, ' ')
    .trim();
  const tokens = (s, dropParens = true) => norm(s, dropParens).split(' ').filter(Boolean);
  const stem = (t) => (t.length > 4 ? t.replace(/(ימ|ות)$/, '') : t);

  // כל צורה אפשרית של מילה: בלי אותיות שימוש בתחילתה (ל/ה/ב/ו/מ/ש/כ) ובלי סיומת רבים
  function forms(t) {
    const out = new Set([t, stem(t)]);
    let x = t;
    for (let i = 0; i < 2 && x.length > 2 && /^[והלבמשכ]/.test(x); i++) {
      x = x.slice(1);
      out.add(x); out.add(stem(x));
    }
    return out;
  }
  function wordSet(text) {
    const set = new Set();
    for (const t of tokens(text, false)) for (const f of forms(t)) set.add(f);
    return set;
  }
  // כל המילים של השם מופיעות בטקסט?
  function covers(set, name) {
    const ts = tokens(name);
    if (!ts.length) return 0;
    for (const t of ts) if (!set.has(t) && !set.has(stem(t))) return 0;
    return ts.join('').length;
  }

  // מילים נפוצות שלא מופיעות בשם השורה עצמה
  const SYNONYMS = {
    'איפור': 'איפור שיער', 'מאפרת': 'איפור שיער', 'שיער': 'איפור שיער', 'תסרוקת': 'איפור שיער',
    'אולמ': 'מנה לפי מינימומ', 'גנ אירועימ': 'מנה לפי מינימומ',
    'צלמ': 'סטילס', 'צילומ': 'סטילס', 'וידאו': 'וידיאו',
    'מפיק': 'מנהל אירוע', 'הפקה': 'מנהל אירוע',
    'דיגי': 'דיגיי', 'דיגיי': 'דיגיי', 'די גיי': 'דיגיי', 'דיגייי': 'דיגיי',
    'טבעת': 'טבעות', 'טלית': 'טלית ותפילינ', 'תפילינ': 'טלית ותפילינ',
    'רבנות': 'אגרת נישואימ', 'הגברה': 'הגברה תאורה', 'תאורה': 'הגברה תאורה',
    'שמלת': 'שמלה', 'נעל': 'נעליימ', 'בר': 'אלכוהול', 'מגנט': 'מגנטימ',
  };

  /**
   * @param text      מה שנכתב בתשלום
   * @param budget    שורות התקציב [{id, name, category}]
   * @param vendors   ספקים [{id, name, category, status}]
   * @param linkOf    (vendor) => שורת תקציב מקושרת לספק או null
   * @returns {item, vendor, by} או null
   */
  function matchPayment(text, budget, vendors, linkOf) {
    const set = wordSet(text);
    if (!set.size) return null;
    let best = null;
    const consider = (item, score, by, vendor) => {
      if (item && score > 0 && (!best || score > best.score)) best = { item, vendor: vendor || null, by, score };
    };
    // 1. שם שורה בתקציב ("מקדמה למנהל אירוע")
    for (const b of budget) { const c = covers(set, b.name); if (c) consider(b, 10 + c, 'item'); }
    // 2. שם ספק ("מקדמה לענבל") – הכי ספציפי
    for (const v of vendors || []) {
      if (v.status === 'rejected') continue;
      const c = covers(set, v.name);
      if (c >= 2) consider(linkOf(v), 100 + c, 'vendor', v);
    }
    // 3. קטגוריית ספקים ("מקדמה לצלמים")
    const cats = [...new Set((vendors || []).map((v) => v.category))];
    for (const cat of cats) {
      const c = covers(set, cat);
      if (!c) continue;
      const vs = vendors.filter((v) => v.category === cat);
      const chosen = vs.find((v) => v.status === 'chosen');
      consider(linkOf(chosen || { category: cat }), 5 + c, 'category', chosen);
    }
    // 4. מילים נרדפות ("מקדמה לאולם")
    for (const [word, target] of Object.entries(SYNONYMS)) {
      if (!covers(set, word)) continue;
      const item = budget.find((b) => norm(b.name) === target);
      consider(item, 3 + word.length, 'synonym');
    }
    return best;
  }

  return { matchPayment, norm };
});
