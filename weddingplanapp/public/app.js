/* אתר החתונה של זהר וזיו – תקציב, השוואת ספקים וספירה לאחור */
(() => {
  'use strict';

  // ---------- מצב ----------
  const S = { settings: {}, budget: [], vendors: [], payments: [], files: [] };
  const ui = { vendorCat: null, vendorView: 'cards', vendorSort: 'price' };
  try { Object.assign(ui, JSON.parse(localStorage.getItem('wed-ui') || '{}')); } catch {}
  const saveUi = () => { try { localStorage.setItem('wed-ui', JSON.stringify(ui)); } catch {} };

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
  const money = (n) => (n === null || n === undefined || isNaN(n) ? '—' : '₪' + nf.format(Math.round(n)));
  const signed = (n) => `<span dir="ltr">${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n))}</span>`;

  const CAT_ICONS = {
    'אולם': '🏛️', 'צלמים': '📸', 'מוזיקה': '🎶', "דיג'יי": '🎧', 'לבוש': '👗', 'טיפוח': '💅', 'דת': '💍',
    'טכני': '🧰', 'רב': '📜', 'רבנות': '📜', 'הסעות': '🚌', 'קייטרינג': '🍽️', 'בר': '🍸', 'פרחים': '💐', 'הזמנות': '💌', 'שטויות': '🎉', 'איפור + שיער': '💄', 'מנהל אירוע': '📋', 'עיצוב': '💐', 'הסעות': '🚌',
  };
  const catIcon = (c) => CAT_ICONS[c] || '✨';
  const PALETTE = ['#B5121B', '#E63946', '#7A0C14', '#F28B95', '#C9A227', '#4A1C1F', '#FFB3BA', '#9C6B6F', '#D96C75', '#5E0B12', '#E9C46A', '#B08488'];
  const STATUS_TXT = { chosen: 'נבחר ✓', considering: 'בבדיקה', rejected: 'נפסל' };

  // ---------- חישובים ----------
  const itemCost = (it) => (it.qty != null && it.unit_price != null ? it.qty * it.unit_price : it.amount || 0);
  const categories = (list) => { const seen = []; for (const x of list) if (!seen.includes(x.category)) seen.push(x.category); return seen; };
  const catColor = (c) => PALETTE[categories(S.budget).indexOf(c) % PALETTE.length] || PALETTE[0];
  function totals() {
    const inc = S.settings.income || { guests: 0, avgGift: 0, extra: [] };
    const gifts = (inc.guests || 0) * (inc.avgGift || 0);
    const extra = (inc.extra || []).reduce((a, x) => a + (Number(x.amount) || 0), 0);
    const income = gifts + extra;
    const expenses = S.budget.reduce((a, it) => a + itemCost(it), 0);
    const paid = S.payments.reduce((a, p) => a + (p.amount || 0), 0);
    return { gifts, extra, income, expenses, paid, balance: income - expenses, toPay: expenses - paid, guests: inc.guests || 0 };
  }
  const paidFor = (id) => S.payments.filter((p) => p.budget_item_id === id).reduce((a, p) => a + (p.amount || 0), 0);
  const itemName = (id) => { const b = S.budget.find((x) => x.id === id); return b ? b.name : null; };
  const DEFAULT_PAYERS = ['זהר', 'זיו', 'הורים זהר', 'הורים זיו'];
  const METHODS = ['העברה בנקאית', 'אשראי', 'מזומן', 'ביט', 'פייבוקס', 'צ׳ק'];
  const payers = () => [...new Set([...DEFAULT_PAYERS, ...S.payments.map((p) => p.payer).filter(Boolean)])];
  const fmtIso = (iso) => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${+d}.${+m}.${y}`; };
  function groupSum(list, key) {
    const m = new Map();
    for (const p of list) { const k = key(p) || 'לא צוין'; m.set(k, (m.get(k) || 0) + (p.amount || 0)); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }
  // כל מי ששילם, בסדר קבוע (הורים זיו, הורים זהר, זהר, זיו) ואחריהם אחרים
  function payerTotals() {
    const order = ['הורים זיו', 'הורים זהר', 'זהר', 'זיו'];
    return groupSum(S.payments, (p) => p.payer).filter(([, v]) => v)
      .sort((a, b) => ((order.indexOf(a[0]) + 1) || 99) - ((order.indexOf(b[0]) + 1) || 99));
  }
  // זיהוי לפי מילות מפתח לאיזו שורה בתקציב שייך תשלום
  function detectItem(text) {
    if (!window.WedMatch || !String(text || '').trim()) return null;
    return window.WedMatch.matchPayment(text, S.budget, S.vendors, (v) => (v ? linkedItem(v) : null));
  }
  // מה מוצג מתחת לשם שורה בתקציב: ספק שנבחר, תשלומים, והערה
  function itemLines(it) {
    const lines = [];
    const chosen = S.vendors.filter((v) => v.status === 'chosen' && linkedItem(v)?.id === it.id);
    for (const v of chosen) lines.push(`<span class="il chosen-l">✓ נבחר: ${esc(v.name)}</span>`);
    for (const p of S.payments.filter((p) => p.budget_item_id === it.id)) {
      const what = p.description || 'תשלום';
      lines.push(`<span class="il pay-l">💳 ${esc(what)} · <b class="num">${money(p.amount)}</b>${p.payer ? ' · ' + esc(p.payer) : ''}${p.method ? ' · ' + esc(p.method) : ''}</span>`);
    }
    const note = (it.note || '').trim();
    if (note && !/^נבחר:/.test(note) && !chosen.some((v) => v.name === note)) lines.push(`<span class="il">${esc(note)}</span>`);
    return lines;
  }
  function weddingDate() {
    const [y, m, d] = (S.settings.weddingDate || '2027-12-12').split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function daysLeft() {
    const n = new Date();
    return Math.round((weddingDate() - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5);
  }
  const fmtDate = (d) => `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
  // קטגוריות ספקים: מה שיש בהן ספקים + קטגוריות ריקות שנוספו ידנית
  const vendorCats = () => { const c = categories(S.vendors); for (const x of S.settings.vendorCategories || []) if (!c.includes(x)) c.push(x); return c; };
  const linkedItem = (v) => {
    if (v.budget_item_id) return S.budget.find((b) => b.id === v.budget_item_id) || null;
    const nm = (S.settings.vendorCategoryLinks || {})[v.category];
    return nm ? S.budget.find((b) => b.name === nm) || null : null;
  };

  // ---------- API ----------
  async function api(op, payload = {}) {
    const r = await fetch('/api/data', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({ op, ...payload }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { showLogin(); throw new Error('auth'); }
    if (!r.ok) { toast(j.message || j.error || 'משהו השתבש'); throw new Error(j.error); }
    Object.assign(S, j);
    render();
    return j;
  }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }

  // ---------- ניווט ----------
  const route = () => (location.hash.replace('#', '').split('/')[0] || 'home');
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

  function render() {
    const r = route();
    $$('#tabs a').forEach((a) => a.classList.toggle('active', a.dataset.route === r));
    $('#brand-names').textContent = S.settings.coupleNames || 'Zohar & Ziv';
    const v = $('#view');
    if (r === 'budget') v.innerHTML = viewBudget();
    else if (r === 'payments') v.innerHTML = viewPayments();
    else if (r === 'vendors') {
      v.innerHTML = viewVendors();
      const act = $('.vtab.active'); const strip = act && act.parentElement;
      if (strip) strip.scrollLeft += act.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - act.offsetWidth) / 2;
    }
    else if (r === 'settings') v.innerHTML = viewSettings();
    else v.innerHTML = viewHome();
  }

  // ---------- בית ----------
  function viewHome() {
    const t = totals();
    const d = daysLeft();
    const wd = weddingDate();
    const dayName = wd.toLocaleDateString('he-IL', { weekday: 'long' });
    const months = monthsBetween(new Date(), wd);

    const cats = categories(S.budget).map((c) => ({ c, sum: S.budget.filter((b) => b.category === c).reduce((a, b) => a + itemCost(b), 0) }))
      .sort((a, b) => b.sum - a.sum);
    const vcats = vendorCats();
    const chosenCount = vcats.filter((c) => S.vendors.some((v) => v.category === c && v.status === 'chosen')).length;
    const paidPct = t.expenses ? Math.min(100, (t.paid / t.expenses) * 100) : 0;
    const usePct = t.income ? Math.min(100, (t.expenses / t.income) * 100) : 0;

    return `
      <section class="hero">
        <div class="hero-inner">
          <div>
            <div class="hero-label">${d > 0 ? 'נשארו עד החתונה' : d === 0 ? 'זה היום! 💍' : 'כבר נשואים ❤️'}</div>
            <div class="hero-days num">${nf.format(Math.abs(d))}<small>ימים</small></div>
            <div class="hero-meta">${d > 0 ? `שזה ${months}` : ''}</div>
          </div>
          <img class="hero-logo" src="/logo.png" alt="Zohar & Ziv · 12.12.2027">
        </div>
        <div class="hero-date">
          <span class="pill">💍 ${esc(S.settings.coupleNames || 'Zohar & Ziv')}</span>
          <span class="pill">📅 ${dayName}, ${fmtDate(wd)}</span>
        </div>
      </section>

      <div class="grid stats">
        <div class="card stat"><div class="label">צפי הכנסות</div><div class="value num">${money(t.income)}</div>
          <div class="hint">${nf.format(t.guests)} אורחים × ${money(S.settings.income?.avgGift)} + ${money(t.extra)}</div></div>
        <div class="card stat"><div class="label">סך הוצאות מתוכננות</div><div class="value num">${money(t.expenses)}</div>
          <div class="hint">${money(t.guests ? t.expenses / t.guests : 0)} לאורח</div></div>
        <div class="card stat"><div class="label">${t.balance >= 0 ? 'נשאר בכיס' : 'חסר לנו'}</div>
          <div class="value num ${t.balance >= 0 ? 'pos' : 'neg'}">${signed(t.balance)}</div>
          <div class="hint">הכנסות פחות הוצאות</div></div>
        <a class="card stat stat-link" href="#payments"><div class="label">שולם עד עכשיו <span class="go">פירוט ←</span></div><div class="value num">${money(t.paid)}</div>
          <div class="progress" style="margin-top:8px"><i style="width:${paidPct}%"></i></div>
          <div class="hint payer-hint">${payerTotals().map(([k, v]) => `<span>${esc(k)} <b class="num">${money(v)}</b></span>`).join('') || 'עוד לא נרשמו תשלומים'}</div>
          <div class="hint">נשאר לשלם ${money(t.toPay)}</div></a>
      </div>

      <div class="grid two-col">
        <div class="card">
          <h2>לאן הולך הכסף <a class="btn sm soft" href="#budget">לתקציב ←</a></h2>
          <div class="donut-wrap">
            ${donut(cats.map((x) => ({ v: x.sum, color: catColor(x.c) })), t.expenses)}
            <ul class="legend">
              ${cats.map((x) => `<li onclick="location.hash='budget'"><span class="sw" style="background:${catColor(x.c)}"></span>${catIcon(x.c)} ${esc(x.c)}
                <span class="amt">${money(x.sum)}</span><span class="pct">${t.expenses ? Math.round((x.sum / t.expenses) * 100) : 0}%</span></li>`).join('')}
            </ul>
          </div>
          <div style="margin-top:16px">
            <div class="progress"><i style="width:${usePct}%; ${t.expenses > t.income ? 'background:#7A0C14' : ''}"></i></div>
            <div class="bar-row"><span>ההוצאות הן ${t.income ? Math.round((t.expenses / t.income) * 100) : 0}% מההכנסות הצפויות</span><span>${money(t.income)}</span></div>
          </div>
        </div>

        <div class="card">
          <h2>ספקים · סגרנו ${chosenCount} מתוך ${vcats.length} <a class="btn sm soft" href="#vendors">להשוואה ←</a></h2>
          <div class="progress" style="margin-bottom:14px"><i style="width:${vcats.length ? (chosenCount / vcats.length) * 100 : 0}%"></i></div>
          <div class="vcat-list">
            ${vcats.map((c) => {
              const list = S.vendors.filter((v) => v.category === c);
              const chs = list.filter((v) => v.status === 'chosen');
              const ch = chs[0];
              const open = list.filter((v) => v.status === 'considering').length;
              return `<a class="vcat-row" href="#vendors" data-goto-cat="${esc(c)}">
                <span class="ico">${catIcon(c)}</span>
                <span class="t"><b>${esc(c)}</b><span>${chs.length ? 'נבחר: ' + chs.map((x) => `${esc(x.name)} · ${money(x.price)}`).join(' | ') : list.length ? `${open} בבדיקה` : 'עוד אין ספקים'}</span></span>
                ${ch ? '<span class="chip chosen">סגור ✓</span>' : '<span class="chip considering">פתוח</span>'}
              </a>`;
            }).join('') || '<div class="muted">עוד אין ספקים</div>'}
          </div>
        </div>
      </div>`;
  }

  function monthsBetween(a, b) {
    let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    let anchor = new Date(a.getFullYear(), a.getMonth() + m, a.getDate());
    if (anchor > b) { m--; anchor = new Date(a.getFullYear(), a.getMonth() + m, a.getDate()); }
    const days = Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate())) / 864e5);
    return `${m} חודשים${days ? ` ו-${days} ימים` : ''}`;
  }

  function donut(parts, total) {
    const R = 80, C = 2 * Math.PI * R;
    let off = 0;
    const segs = total > 0 ? parts.filter((p) => p.v > 0).map((p) => {
      const len = (p.v / total) * C;
      const s = `<circle r="${R}" cx="100" cy="100" fill="none" stroke="${p.color}" stroke-width="30"
        stroke-dasharray="${Math.max(0, len - 1.5)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 100 100)"/>`;
      off += len; return s;
    }).join('') : '';
    return `<svg class="donut" viewBox="0 0 200 200" role="img" aria-label="התפלגות ההוצאות">
      <circle r="${R}" cx="100" cy="100" fill="none" stroke="#FDECEE" stroke-width="30"/>${segs}
      <text x="100" y="94" text-anchor="middle" font-size="13" fill="#7D6468">סה״כ</text>
      <text x="100" y="118" text-anchor="middle" font-size="21" font-weight="700" fill="#2B1B1E">${money(total)}</text></svg>`;
  }

  // ---------- תקציב ----------
  function viewBudget() {
    const t = totals();
    const inc = S.settings.income || { guests: 0, avgGift: 0, extra: [] };
    const cats = categories(S.budget);
    return `
      <div class="page-title">
        <div><h1>תקציב כללי</h1><p>לחצו על כל שורה כדי לערוך. הכול נשמר אוטומטית.</p></div>
        <div style="display:flex;gap:8px"><button class="btn ghost" data-act="add-cat">+ קטגוריה</button><button class="btn" data-act="add-item">+ הוצאה</button></div>
      </div>

      <div class="card income-card">
        <h2>💌 הכנסות צפויות</h2>
        <div class="income-grid">
          <label class="field"><span>מינימום מוזמנים</span><input type="number" inputmode="numeric" data-inc="guests" value="${inc.guests ?? ''}"></label>
          <label class="field"><span>מתנה ממוצעת (₪)</span><input type="number" inputmode="numeric" data-inc="avgGift" value="${inc.avgGift ?? ''}"></label>
          ${(inc.extra || []).map((x, i) => `
            <label class="field"><span style="display:flex;justify-content:space-between">${esc(x.name)}
              <button class="icon-btn" style="padding:0 4px" data-act="del-extra" data-i="${i}" title="מחיקה">✕</button></span>
              <input type="number" inputmode="numeric" data-extra="${i}" value="${x.amount ?? ''}"></label>`).join('')}
          <div><button class="btn soft" data-act="add-extra" style="width:100%">+ מקור הכנסה</button></div>
        </div>
        <div class="muted small" style="margin-top:10px">מתנות: ${nf.format(inc.guests || 0)} × ${money(inc.avgGift)} = <b>${money(t.gifts)}</b></div>
      </div>

      <div class="summary-strip">
        <div class="card"><div class="label">סך תקציב (הכנסות)</div><div class="value num">${money(t.income)}</div></div>
        <div class="card"><div class="label">סך הוצאות</div><div class="value num">${money(t.expenses)}</div></div>
        <div class="card"><div class="label">הפרש</div><div class="value num ${t.balance >= 0 ? 'pos' : 'neg'}">${signed(t.balance)}</div></div>
        <a class="card stat-link" href="#payments"><div class="label">שולם / נשאר לשלם <span class="go">פירוט ←</span></div><div class="value num">${money(t.paid)} <span class="muted small">/ ${money(t.toPay)}</span></div></a>
      </div>

      <div class="grid cats">
        ${cats.map((c) => {
          const items = S.budget.filter((b) => b.category === c);
          const sum = items.reduce((a, b) => a + itemCost(b), 0);
          const share = t.expenses ? (sum / t.expenses) * 100 : 0;
          return `<div class="card cat-card">
            <div class="cat-head"><span class="dot" style="background:${catColor(c)}"></span>
              <h3>${catIcon(c)} ${esc(c)}</h3>
              <button class="icon-btn" data-act="rename-cat" data-cat="${esc(c)}" title="שינוי שם">✎</button>
              <span class="total num">${money(sum)}</span></div>
            <div class="cat-share"><div class="progress"><i style="width:${share}%;background:${catColor(c)}"></i></div></div>
            <ul class="items">
              ${items.map((it) => `<li data-act="edit-item" data-id="${it.id}">
                <div class="nm"><b>${esc(it.name)}</b>${
                  it.qty != null && it.unit_price != null ? `<span>${nf.format(it.qty)} × ${money(it.unit_price)}</span>` : ''}${itemLines(it).join('')}</div>
                <div class="amt">${it.amount == null && it.qty == null ? '<span class="muted">—</span>' : money(itemCost(it))}
                  ${paidFor(it.id) ? `<small>שולם ${money(paidFor(it.id))}</small>` : ''}</div>
              </li>`).join('')}
            </ul>
            <div class="cat-foot"><button class="btn sm soft" data-act="add-item" data-cat="${esc(c)}">+ הוספה ל${esc(c)}</button>
              <span class="muted small">${Math.round(share)}% מההוצאות</span></div>
          </div>`;
        }).join('')}
      </div>`;
  }

  function itemModal(it = {}) {
    const isCalc = it.qty != null || it.unit_price != null;
    openModal(it.id ? 'עריכת הוצאה' : 'הוצאה חדשה', `
      <label class="field"><span>שם</span><input type="text" name="name" value="${esc(it.name || '')}" required></label>
      <label class="field"><span>קטגוריה</span><input type="text" name="category" list="dl-bcats" value="${esc(it.category || '')}" required>
        <datalist id="dl-bcats">${categories(S.budget).map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
      <div class="seg" role="tablist"><button type="button" data-mode="fixed" class="${isCalc ? '' : 'on'}">סכום קבוע</button><button type="button" data-mode="calc" class="${isCalc ? 'on' : ''}">כמות × מחיר</button></div>
      <div data-show="fixed" ${isCalc ? 'hidden' : ''}><label class="field"><span>סכום (₪)</span><input type="number" inputmode="decimal" name="amount" value="${it.amount ?? ''}"></label></div>
      <div data-show="calc" class="row2" ${isCalc ? '' : 'hidden'}>
        <label class="field"><span>כמות</span><input type="number" inputmode="decimal" name="qty" value="${it.qty ?? ''}"></label>
        <label class="field"><span>מחיר ליחידה (₪)</span><input type="number" inputmode="decimal" name="unit_price" value="${it.unit_price ?? ''}"></label>
      </div>
      <label class="field"><span>הערה</span><input type="text" name="note" value="${esc(it.note || '')}"></label>
      ${it.id ? (() => {
        const ps = S.payments.filter((p) => p.budget_item_id === it.id);
        return `<div class="item-pays"><div class="ip-head"><b>תשלומים על הפריט</b><span class="num">${money(paidFor(it.id))} מתוך ${money(itemCost(it))}</span></div>
          ${ps.map((p) => `<div class="ip-row"><span>${p.description ? esc(p.description) + ' · ' : ''}${esc(p.payer || 'לא צוין')}${p.method ? ' · ' + esc(p.method) : ''}${p.paid_on ? ' · ' + fmtIso(p.paid_on) : ''}</span><b class="num">${money(p.amount)}</b></div>`).join('') || '<div class="muted small">עוד לא שולם כלום</div>'}
          <button type="button" class="btn sm soft" data-act="add-payment" data-item="${it.id}">+ רישום תשלום</button></div>`;
      })() : ''}
    `, {
      danger: it.id ? { label: 'מחיקה', fn: async () => { if (confirm(`למחוק את "${it.name}"?`)) { await api('budget.delete', { id: it.id }); return true; } } } : null,
      onOpen: (m) => {
        $$('[data-mode]', m).forEach((b) => b.onclick = () => {
          $$('[data-mode]', m).forEach((x) => x.classList.toggle('on', x === b));
          $$('[data-show]', m).forEach((x) => (x.hidden = x.dataset.show !== b.dataset.mode));
        });
      },
      submit: async (f, m) => {
        const calc = $('[data-mode="calc"]', m).classList.contains('on');
        const item = { id: it.id, name: f.name, category: f.category, note: f.note,
          qty: calc ? f.qty : null, unit_price: calc ? f.unit_price : null, amount: calc ? null : f.amount };
        await api('budget.upsert', { item });
        toast('נשמר ✓');
      },
    });
  }

  // ---------- תשלומים ----------
  const whatOf = (p) => p.description || itemName(p.budget_item_id) || p.note || '';
  const PAYER_ORDER = ['הורים זיו', 'הורים זהר', 'זהר', 'זיו'];
  const openPayers = new Set();

  function viewPayments() {
    const t = totals();
    const names = [...PAYER_ORDER, ...new Set(S.payments.map((p) => p.payer || 'לא צוין').filter((n) => !PAYER_ORDER.includes(n)))];
    const rows = names.map((name) => {
      const list = S.payments.filter((p) => (p.payer || 'לא צוין') === name);
      return { name, list, sum: list.reduce((a, p) => a + (p.amount || 0), 0) };
    }).filter((r) => r.list.length || PAYER_ORDER.includes(r.name));
    const max = Math.max(1, ...rows.map((r) => r.sum));
    return `
      <div class="page-title">
        <div><h1>שולם עד עכשיו</h1><p>לוחצים על שם כדי לראות על מה שילם, כמה ובאיזה אופן</p></div>
        <button class="btn" data-act="add-payment">+ תשלום</button>
      </div>
      <div class="summary-strip">
        <div class="card"><div class="label">שולם עד עכשיו</div><div class="value num">${money(t.paid)}</div></div>
        <div class="card"><div class="label">נשאר לשלם</div><div class="value num">${money(t.toPay)}</div></div>
        <div class="card"><div class="label">אחוז ששולם מההוצאות</div><div class="value num">${t.expenses ? Math.round((t.paid / t.expenses) * 100) : 0}%</div>
          <div class="progress" style="margin-top:6px"><i style="width:${t.expenses ? Math.min(100, (t.paid / t.expenses) * 100) : 0}%"></i></div></div>
      </div>
      <div class="card payers">
        <h2>👛 המאזן לפי מי ששילם</h2>
        ${rows.map((r) => {
          const open = openPayers.has(r.name);
          return `<div class="payer ${open ? 'open' : ''}">
            <button type="button" class="payer-head" data-act="toggle-payer" data-name="${esc(r.name)}" aria-expanded="${open}">
              <span class="pname">${esc(r.name)}</span>
              <span class="pcount muted small">${r.list.length === 1 ? 'תשלום אחד' : r.list.length ? `${r.list.length} תשלומים` : 'עוד לא שילמו'}</span>
              <b class="num psum">${money(r.sum)}</b>
              <span class="chev" aria-hidden="true">‹</span>
              <span class="progress pbar"><i style="width:${(r.sum / max) * 100}%"></i></span>
            </button>
            ${open ? `<div class="payer-body">
              ${r.list.map((p) => `<div class="pd-row" data-act="edit-payment" data-id="${p.id}">
                <b class="num pd-amt">${money(p.amount)}</b>
                <span class="pd-what">${whatOf(p) ? esc(whatOf(p)) : '<span class="muted">לא צוין על מה</span>'}</span>
                <span class="pd-meta muted">${[p.method ? '💳 ' + esc(p.method) : '', p.paid_on ? '📅 ' + fmtIso(p.paid_on) : ''].filter(Boolean).join(' · ')}</span>
              </div>`).join('')}
              <button class="btn sm soft" data-act="add-payment" data-payer="${esc(r.name === 'לא צוין' ? '' : r.name)}">+ תשלום של ${esc(r.name)}</button>
            </div>` : ''}
          </div>`;
        }).join('')}
      </div>`;
  }

  function paymentModal(p = {}) {
    const today = new Date(); const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const what0 = whatOf(p);
    openModal(p.id ? 'עריכת תשלום' : 'תשלום חדש', `
      <label class="field"><span>על מה שילמנו?</span><input type="text" name="description" list="dl-what" value="${esc(what0)}" placeholder="למשל: מקדמה לאיפור שיער" required>
        <datalist id="dl-what">${S.budget.map((b) => `<option value="${esc(b.name)}">`).join('')}</datalist></label>
      <div class="link-hint" id="link-hint"></div>
      <details class="link-pick"><summary>לשייך לשורה אחרת בתקציב</summary>
        <select name="budget_item_id"><option value="">בלי שיוך לתקציב</option>${categories(S.budget).map((c) => `<optgroup label="${esc(c)}">${
          S.budget.filter((b) => b.category === c).map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join('')}</optgroup>`).join('')}</select></details>
      <div class="row2">
        <label class="field"><span>כמה (₪)</span><input type="number" inputmode="decimal" name="amount" value="${p.amount ?? ''}" required></label>
        <label class="field"><span>מתי</span><input type="date" name="paid_on" value="${p.id ? esc(p.paid_on || '') : iso}"></label>
      </div>
      <label class="field"><span>מי שילם</span><input type="text" name="payer" list="dl-payers" value="${esc(p.payer || '')}">
        <datalist id="dl-payers">${payers().map((x) => `<option value="${esc(x)}">`).join('')}</datalist></label>
      <div class="quick" data-for="payer">${payers().map((x) => `<button type="button" class="${p.payer === x ? 'on' : ''}">${esc(x)}</button>`).join('')}</div>
      <label class="field"><span>באיזה אופן</span><input type="text" name="method" list="dl-methods" value="${esc(p.method || '')}">
        <datalist id="dl-methods">${METHODS.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></label>
      <div class="quick" data-for="method">${METHODS.map((x) => `<button type="button" class="${p.method === x ? 'on' : ''}">${esc(x)}</button>`).join('')}</div>
    `, {
      danger: p.id ? { label: 'מחיקה', fn: async () => { if (confirm('למחוק את התשלום?')) { await api('payment.delete', { id: p.id }); return true; } } } : null,
      onOpen: (m) => {
        const desc = $('[name=description]', m), sel = $('[name=budget_item_id]', m), hint = $('#link-hint', m);
        let manual = !!(p.id && p.budget_item_id);
        if (p.budget_item_id) sel.value = p.budget_item_id;
        const show = () => {
          const b = S.budget.find((x) => x.id === Number(sel.value));
          hint.innerHTML = b ? `🔗 יופיע בתקציב תחת <b>${esc(b.name)}</b> <span class="muted">(${catIcon(b.category)} ${esc(b.category)})</span>`
            : desc.value.trim() ? '<span class="muted">לא זוהתה שורה בתקציב – התשלום ייספר רק בסך הכול</span>' : '';
        };
        const auto = () => { if (!manual) { const d = detectItem(desc.value); sel.value = d && d.item ? d.item.id : ''; } show(); };
        desc.addEventListener('input', auto);
        sel.addEventListener('change', () => { manual = true; show(); });
        auto();
        $$('.quick', m).forEach((q) => {
          const input = $(`[name=${q.dataset.for}]`, m);
          $$('button', q).forEach((b) => (b.onclick = () => {
            input.value = b.textContent; $$('button', q).forEach((x) => x.classList.toggle('on', x === b));
          }));
          input.addEventListener('input', () => $$('button', q).forEach((x) => x.classList.toggle('on', x.textContent === input.value)));
        });
      },
      submit: async (f) => {
        const desc = f.description.trim();
        const budget_item_id = f.budget_item_id ? Number(f.budget_item_id) : null;
        await api('payment.upsert', { item: { ...f, description: desc, note: '', budget_item_id, id: p.id } });
        if (f.payer) openPayers.add(f.payer);
        toast('התשלום נשמר ✓');
      },
    });
  }

  // ---------- ספקים ----------
  function viewVendors() {
    const cats = vendorCats();
    if (!ui.vendorCat || !cats.includes(ui.vendorCat)) ui.vendorCat = cats[0] || null;
    const cat = ui.vendorCat;
    const list = S.vendors.filter((v) => v.category === cat);
    const RANK = { chosen: 0, considering: 1, rejected: 2 };
    const sorters = {
      price: (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity),
      rating: (a, b) => (b.rating || 0) - (a.rating || 0),
      name: (a, b) => a.name.localeCompare(b.name, 'he'),
    };
    list.sort((a, b) => RANK[a.status] - RANK[b.status] || sorters[ui.vendorSort](a, b));
    const priced = list.filter((v) => v.price != null && v.status !== 'rejected');
    const minPrice = priced.length ? Math.min(...priced.map((v) => v.price)) : null;
    const ref = list.map(linkedItem).find(Boolean) || (cat && linkedItem({ category: cat }));

    return `
      <div class="page-title">
        <div><h1>השוואת ספקים</h1><p>בוחרים קטגוריה, משווים, ולוחצים "בחרנו!" – והתקציב מתעדכן.</p></div>
        <button class="btn" data-act="add-vendor">+ ספק</button>
      </div>
      <div class="vtabs">
        ${cats.map((c) => {
          const n = S.vendors.filter((v) => v.category === c && v.status !== 'rejected').length;
          const ch = S.vendors.some((v) => v.category === c && v.status === 'chosen');
          return `<button class="vtab ${c === cat ? 'active' : ''}" data-act="vcat" data-cat="${esc(c)}">${catIcon(c)} ${esc(c)} <span class="cnt">${n}</span>${ch ? '<span class="ok">✓</span>' : ''}</button>`;
        }).join('')}
        <button class="vtab vtab-add" data-act="add-vcat">+ קטגוריה חדשה</button>
      </div>
      ${cat ? `
      <div class="toolbar">
        <div class="seg"><button class="${ui.vendorView === 'cards' ? 'on' : ''}" data-act="vview" data-v="cards">כרטיסים</button><button class="${ui.vendorView === 'table' ? 'on' : ''}" data-act="vview" data-v="table">טבלת השוואה</button></div>
        <label class="check">מיון:
          <select data-act="vsort" style="width:auto;padding:6px 10px">
            <option value="price" ${ui.vendorSort === 'price' ? 'selected' : ''}>מחיר</option>
            <option value="rating" ${ui.vendorSort === 'rating' ? 'selected' : ''}>דירוג</option>
            <option value="name" ${ui.vendorSort === 'name' ? 'selected' : ''}>שם</option>
          </select></label>
        <span class="spacer"></span>
        <button class="icon-btn" data-act="rename-vcat" data-cat="${esc(cat)}" title="שינוי שם הקטגוריה">✎ שינוי שם</button>
      </div>
      ${ref ? `<div class="budget-ref">💰 <span>בתקציב: <b>${esc(ref.name)}</b> (${esc(ref.category)})</span> <b class="num">${money(itemCost(ref))}</b>
        <span class="muted small">· כל ספק מראה כמה הוא מעל/מתחת לסכום הזה</span></div>` : ''}
      ${list.length === 0 ? `<div class="card empty"><div class="big">${catIcon(cat)}</div>אין עדיין ספקים ב"${esc(cat)}"<br><br>
          <button class="btn" data-act="add-vendor">+ הוספת ספק</button>
          <div style="margin-top:14px"><button class="icon-btn small" data-act="del-vcat" data-cat="${esc(cat)}">🗑 מחיקת הקטגוריה</button></div></div>`
        : ui.vendorView === 'table' ? vendorTable(list, minPrice) : `<div class="vgrid">${list.map((v) => vendorCard(v, minPrice)).join('')}</div>`}
      ` : `<div class="card empty"><div class="big">🤝</div>עוד אין ספקים. מתחילים?<br><br><button class="btn" data-act="add-vendor">+ ספק ראשון</button></div>`}`;
  }

  function diffHtml(v) {
    const li = linkedItem(v);
    if (!li || v.price == null || v.status === 'chosen') return '';
    const d = v.price - itemCost(li);
    if (d === 0) return '<span class="diff muted">בדיוק לפי התקציב</span>';
    return `<span class="diff ${d > 0 ? 'neg' : 'pos'}">${money(Math.abs(d))} ${d > 0 ? 'מעל התקציב' : 'מתחת לתקציב'}</span>`;
  }
  const stars = (v) => `<span class="stars" title="דירוג">${[1, 2, 3, 4, 5].map((n) =>
    `<button data-act="rate" data-id="${v.id}" data-n="${n}" class="${n <= (v.rating || 0) ? 'on' : ''}" aria-label="${n} כוכבים">★</button>`).join('')}</span>`;
  const lines = (s) => String(s || '').split(/\n|,\s+(?![^(]*\))/).map((x) => x.trim()).filter(Boolean);

  // ---------- קבצים (חוזה / הסכם) ----------
  const filesOf = (vid) => (S.files || []).filter((f) => f.vendor_id === vid);
  const fsize = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB');
  const ficon = (f) => (/pdf/.test(f.mime) ? '📄' : /^image\//.test(f.mime) ? '🖼️' : '📎');
  function filesBox(v, compact = false) {
    const fl = filesOf(v.id);
    return `<div class="vfiles">
      ${fl.map((f) => `<div class="vfile">
        <a href="/api/files?id=${f.id}" target="_blank" rel="noopener">${ficon(f)} <span>${esc(f.name)}</span></a>
        ${compact ? '' : `<span class="muted small num">${fsize(f.size)}</span>`}
        <button type="button" class="icon-btn" data-act="del-file" data-id="${f.id}" title="מחיקת הקובץ" aria-label="מחיקת ${esc(f.name)}">✕</button>
      </div>`).join('')}
      <label class="btn sm soft file-btn">📎 ${fl.length ? 'הוספת קובץ' : 'הוספת חוזה / הסכם'}
        <input type="file" class="sr-file" data-act="upload" data-vendor="${v.id}" accept=".pdf,image/*,.doc,.docx,.xls,.xlsx"></label>
    </div>`;
  }
  async function reload() {
    const r = await fetch('/api/data', { credentials: 'same-origin' });
    if (r.status === 401) return showLogin();
    Object.assign(S, await r.json()); render();
  }
  // תמונה גדולה (למשל צילום של חוזה בטלפון) מוקטנת לפני ההעלאה
  function shrinkImage(file, maxDim = 2400, quality = 0.85) {
    return new Promise((resolve) => {
      const img = new Image(); const url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, maxDim / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob((b) => resolve(b && (b.size < file.size || maxDim < 2400) ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file), 'image/jpeg', quality);
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }
  // ---------- תמונה ואינסטגרם ----------
  const photoUrl = (v) => `/api/photo?vendor=${v.id}&v=${v.photo_v || 0}`;
  function igHandle(s) {
    s = String(s || '').trim(); if (!s) return '';
    const m = s.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
    return (m ? m[1] : s.replace(/^@/, '').split(/[/?#\s]/)[0]).trim();
  }
  const igUrl = (s) => (/^https?:\/\//i.test(String(s).trim()) ? String(s).trim() : `https://instagram.com/${encodeURIComponent(igHandle(s))}`);
  async function uploadPhoto(vendorId, file) {
    if (!/^image\//.test(file.type || '') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) return toast('צריך לבחור קובץ תמונה');
    toast('מעלה תמונה…');
    const small = await shrinkImage(file, 900, 0.82);   // בערך 100KB – מהיר גם בטלפון
    const r = await fetch(`/api/photo?vendor=${vendorId}&type=${encodeURIComponent(small.type || 'image/jpeg')}`, {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: small });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast(j.error || 'העלאת התמונה נכשלה'); return false; }
    return true;
  }

  async function uploadFile(vendorId, file) {
    if (/^image\//.test(file.type) && !/gif|svg/.test(file.type) && file.size > 1.5 * 1048576) file = await shrinkImage(file);
    if (file.size > 4 * 1048576) return toast('הקובץ גדול מ-4MB. נסו PDF קטן יותר או צילום');
    toast('מעלה את הקובץ…');
    const r = await fetch(`/api/files?vendor=${vendorId}&name=${encodeURIComponent(file.name)}&type=${encodeURIComponent(file.type || '')}`, {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return toast(j.error === 'TOO_BIG' ? 'הקובץ גדול מ-4MB' : j.message || j.error || 'ההעלאה נכשלה');
    await reload(); toast('הקובץ נשמר ✓');
  }

  // ---------- טלפונים ----------
  const telDigits = (p) => String(p || '').replace(/[^\d+]/g, '');
  const waNumber = (p) => { let d = telDigits(p).replace(/^\+/, ''); if (d.startsWith('0')) d = '972' + d.slice(1); return d; };
  function phoneBox(v, compact = false) {
    const phone = v.phone ? `<a class="btn sm call" href="tel:${esc(telDigits(v.phone))}">📞 ${compact ? '' : 'חיוג · '}<span class="num" dir="ltr">${esc(v.phone)}</span></a>
      <a class="btn sm wa" href="https://wa.me/${esc(waNumber(v.phone))}" target="_blank" rel="noopener" title="וואטסאפ">💬${compact ? '' : ' וואטסאפ'}</a>`
      : `<button type="button" class="btn sm ghost" data-act="add-phone" data-id="${v.id}">📞 הוספת טלפון</button>`;
    const ig = v.instagram ? `<a class="btn sm ig" href="${esc(igUrl(v.instagram))}" target="_blank" rel="noopener" title="אינסטגרם">📷 ${compact ? '' : esc('@' + igHandle(v.instagram))}</a>`
      : `<button type="button" class="btn sm ghost" data-act="add-ig" data-id="${v.id}">📷 הוספת אינסטגרם</button>`;
    return `<div class="phone-row">${phone}${ig}</div>`;
  }

  function vendorCard(v, minPrice) {
    const inc = lines(v.includes);
    const best = v.price != null && v.price === minPrice && v.status !== 'rejected';
    return `<div class="card vcard ${v.status}">
      ${v.has_photo ? `<label class="vphoto" title="החלפת תמונה"><img src="${photoUrl(v)}" alt="${esc(v.name)}" loading="lazy">
          <input type="file" class="sr-file" data-act="upload-photo" data-vendor="${v.id}" accept="image/*"></label>`
        : `<label class="vphoto vphoto-empty" title="הוספת תמונה">
            <span class="ve-icon" aria-hidden="true">${catIcon(v.category)}</span>
            <span class="ve-add">🖼️ הוספת תמונה</span>
            <input type="file" class="sr-file" data-act="upload-photo" data-vendor="${v.id}" accept="image/*"></label>`}
      <div class="top">
        <div><h3>${esc(v.name)}</h3>${stars(v)}</div>
        <div style="display:flex;flex-direction:column;gap:4px;align-items:flex-end">
          <span class="chip ${v.status}">${STATUS_TXT[v.status]}</span>${best ? '<span class="chip best">הכי זול</span>' : ''}${filesOf(v.id).length ? '<span class="chip info">📄 חוזה</span>' : ''}
        </div>
      </div>
      <div class="price num">${v.price != null ? money(v.price) + (v.price_text ? `<small>${esc(v.price_text)}</small>` : '')
        : v.price_text ? esc(v.price_text) : '<span class="muted" style="font-size:1.1rem">אין הצעת מחיר</span>'}</div>
      ${diffHtml(v)}
      ${phoneBox(v)}
      ${v.location || v.deposit ? `<div class="meta">${v.location ? `<span>📍 ${esc(v.location)}</span>` : ''}${v.deposit ? `<span>💳 מקדמה ${money(v.deposit)}</span>` : ''}</div>` : ''}
      ${inc.length ? `<ul class="incl">${inc.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${v.notes ? `<div class="notes ${v.notes.length > 160 ? 'clamp' : ''}">${esc(v.notes)}</div>${v.notes.length > 160 ? '<button class="more" data-act="more">קראו עוד</button>' : ''}` : ''}
      ${filesBox(v)}
      ${v.status === 'rejected' ? `<div class="vactions"><button class="btn sm restore" data-act="status" data-s="considering" data-id="${v.id}">↩ שחזור</button>
        <button class="btn sm ghost" data-act="edit-vendor" data-id="${v.id}">עריכה</button></div>` : `<div class="vactions">
        ${v.status !== 'chosen' ? `<button class="btn sm ok" data-act="choose" data-id="${v.id}">בחרנו! 💍</button>` : `<button class="btn sm soft" data-act="status" data-s="considering" data-id="${v.id}">ביטול בחירה</button>`}
        <button class="btn sm ghost" data-act="edit-vendor" data-id="${v.id}">עריכה</button>
        ${v.status !== 'chosen' ? `<button class="btn sm danger" data-act="status" data-s="rejected" data-id="${v.id}">פסילה</button>` : ''}
      </div>`}
    </div>`;
  }

  function vendorTable(list, minPrice) {
    const rows = [
      ['סטטוס', (v) => `<span class="chip ${v.status}">${STATUS_TXT[v.status]}</span>`],
      ['מחיר', (v) => v.price == null ? (esc(v.price_text) || '—')
        : money(v.price) + (v.price_text ? `<div class="muted small">${esc(v.price_text)}</div>` : ''), (v) => v.price != null && v.price === minPrice],
      ['מול התקציב', (v) => diffHtml(v) || '—'],
      ['דירוג', (v) => stars(v)],
      ['מה כלול', (v) => `<div class="pre">${esc(v.includes) || '—'}</div>`],
      ['טלפון / אינסטגרם', (v) => phoneBox(v, true)],
      ['מיקום', (v) => esc(v.location) || '—'],
      ['מקדמה', (v) => (v.deposit ? money(v.deposit) : '—')],
      ['חוזה / קבצים', (v) => filesBox(v, true)],
      ['הערות', (v) => `<div class="pre">${esc(v.notes) || '—'}</div>`],
      ['', (v) => v.status === 'rejected' ? `<button class="btn sm restore" data-act="status" data-s="considering" data-id="${v.id}">↩ שחזור</button>`
        : v.status !== 'chosen' ? `<button class="btn sm ok" data-act="choose" data-id="${v.id}">בחרנו!</button> <button class="btn sm ghost" data-act="edit-vendor" data-id="${v.id}">עריכה</button>`
        : `<button class="btn sm ghost" data-act="edit-vendor" data-id="${v.id}">עריכה</button>`],
    ];
    return `<div class="cmp-wrap"><table class="cmp"><thead><tr><th></th>${list.map((v) => `<th class="${v.status === 'rejected' ? 'col-rej' : ''}">${
      v.has_photo ? `<img class="th-photo" src="${photoUrl(v)}" alt="" loading="lazy">` : ''}${esc(v.name)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([label, f, best]) => `<tr><th>${label}</th>${list.map((v) =>
        `<td class="${best && best(v) ? 'best' : ''} ${v.status === 'chosen' ? 'col-chosen' : ''} ${v.status === 'rejected' ? 'col-rej' : ''}">${f(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  function vcatModal() {
    openModal('קטגוריית ספקים חדשה', `
      <label class="field"><span>שם הקטגוריה</span><input type="text" name="name" placeholder="למשל: רב, הסעות, עיצוב" required></label>
      <label class="field"><span>שורה בתקציב שהיא שייכת אליה <span class="muted">(לא חובה)</span></span>
        <select name="budget"><option value="">בלי</option>${categories(S.budget).map((c) => `<optgroup label="${esc(c)}">${
          S.budget.filter((b) => b.category === c).map((b) => `<option value="${esc(b.name)}">${esc(b.name)} (${money(itemCost(b))})</option>`).join('')}</optgroup>`).join('')}</select></label>
      <p class="muted small" style="margin:0">אפשר להוסיף ספקים לקטגוריה מתי שרוצים.</p>
    `, {
      okLabel: 'הוספה',
      onOpen: (m) => {
        const name = $('[name=name]', m), sel = $('[name=budget]', m); let manual = false;
        sel.addEventListener('change', () => (manual = true));
        name.addEventListener('input', () => {
          if (manual) return;
          const n = name.value.trim();
          const exact = S.budget.find((b) => b.name === n);
          const d = exact ? { item: exact } : detectItem(n);
          sel.value = d && d.item ? d.item.name : '';
        });
      },
      submit: async (f) => {
        const name = f.name.trim();
        if (vendorCats().includes(name)) { ui.vendorCat = name; saveUi(); render(); return toast('הקטגוריה כבר קיימת'); }
        await api('vcat.add', { name, budgetItemName: f.budget || null });
        ui.vendorCat = name; saveUi(); render();
        toast(`הקטגוריה "${name}" נוספה ✓`);
      },
    });
  }

  function vendorModal(v = {}) {
    const linkOpts = S.budget.map((b) => `<option value="${b.id}" ${v.budget_item_id === b.id ? 'selected' : ''}>${esc(b.category)} · ${esc(b.name)}</option>`).join('');
    openModal(v.id ? `עריכת ${v.name}` : 'ספק חדש', `
      <div class="row2">
        <label class="field"><span>שם הספק</span><input type="text" name="name" value="${esc(v.name || '')}" required></label>
        <label class="field"><span>קטגוריה</span><input type="text" name="category" list="dl-vcats" value="${esc(v.category ?? ui.vendorCat ?? '')}" required>
          <datalist id="dl-vcats">${vendorCats().map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
      </div>
      <div class="row2">
        <label class="field"><span>מחיר כולל (₪) – להשוואה</span><input type="number" inputmode="decimal" name="price" value="${v.price ?? ''}"></label>
        <label class="field"><span>מחיר כפי שנאמר (טווח / הערה)</span><input type="text" name="price_text" value="${esc(v.price_text || '')}" placeholder="למשל 8,500–9,000"></label>
      </div>
      <div class="row3">
        <label class="field"><span>מיקום</span><input type="text" name="location" value="${esc(v.location || '')}"></label>
        <label class="field"><span>טלפון</span><input type="tel" name="phone" inputmode="tel" dir="ltr" placeholder="050-1234567" value="${esc(v.phone || '')}"></label>
        <label class="field"><span>מקדמה ששולמה (₪)</span><input type="number" inputmode="decimal" name="deposit" value="${v.deposit || ''}"></label>
      </div>
      <div class="row2 photo-row">
        <div class="field"><span>תמונה</span>
          <div class="photo-pick">
            <img class="pp-preview" ${v.has_photo ? `src="${photoUrl(v)}"` : 'hidden'} alt="">
            <label class="btn sm soft file-btn">🖼️ ${v.has_photo ? 'החלפה' : 'בחירת תמונה'}<input type="file" class="sr-file" name="photo_file" accept="image/*"></label>
            ${v.has_photo ? '<label class="check small"><input type="checkbox" name="photo_remove"> הסרה</label>' : ''}
          </div></div>
        <label class="field"><span>אינסטגרם (קישור או @שם)</span><input type="text" name="instagram" dir="ltr" placeholder="@name או https://instagram.com/…" value="${esc(v.instagram || '')}"></label>
      </div>
      <label class="field"><span>מה כלול (שורה לכל פריט)</span><textarea name="includes">${esc(v.includes || '')}</textarea></label>
      <label class="field"><span>הערות והתרשמות</span><textarea name="notes" rows="4">${esc(v.notes || '')}</textarea></label>
      <div class="row2">
        <label class="field"><span>סטטוס</span><select name="status">
          ${Object.entries(STATUS_TXT).map(([k, t]) => `<option value="${k}" ${(v.status || 'considering') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="field"><span>שורה בתקציב</span><select name="budget_item_id"><option value="">— לפי הקטגוריה —</option>${linkOpts}</select></label>
      </div>
      <input type="hidden" name="rating" value="${v.rating || 0}">
    `, {
      danger: v.id ? { label: 'מחיקה', fn: async () => { if (confirm(`למחוק את ${v.name}?`)) { await api('vendor.delete', { id: v.id }); return true; } } } : null,
      onOpen: (m) => {
        const inp = $('[name=photo_file]', m), prev = $('.pp-preview', m);
        inp.addEventListener('change', () => { const file = inp.files[0]; if (file) { prev.src = URL.createObjectURL(file); prev.hidden = false; } });
      },
      submit: async (f, m) => {
        const file = $('[name=photo_file]', m).files[0];
        const { photo_file, photo_remove, ...item } = f;
        const j = await api('vendor.upsert', { item: { ...item, id: v.id } });
        const vid = j.savedId || v.id;
        if (file && vid) { if (await uploadPhoto(vid, file)) await reload(); }
        else if (photo_remove && vid) { await fetch(`/api/photo?vendor=${vid}`, { method: 'DELETE', credentials: 'same-origin' }); await reload(); }
        ui.vendorCat = f.category; saveUi(); render();
        toast('נשמר ✓');
      },
    });
  }

  function chooseModal(v) {
    const others = S.vendors.filter((x) => x.category === v.category && x.status === 'chosen' && x.id !== v.id);
    const taken = new Set(others.map((x) => linkedItem(x)?.id).filter(Boolean));
    // שורת תקציב ברירת מחדל: לפי שם הספק ("מגנטים של דני") ואם לא – לפי הקטגוריה
    const byName = detectItem(v.name);
    const li = (byName && byName.item) || linkedItem(v);
    const opts = categories(S.budget).map((c) => `<optgroup label="${esc(c)}">${S.budget.filter((b) => b.category === c).map((b) =>
      `<option value="${b.id}" ${li && li.id === b.id ? 'selected' : ''}>${esc(b.name)} (${money(itemCost(b))})${taken.has(b.id) ? ' · תפוס' : ''}</option>`).join('')}</optgroup>`).join('');
    openModal(`בוחרים את ${v.name}? 💍`, `
      <p style="margin:0">${esc(v.name)} יסומן כנבחר ב"${esc(v.category)}".</p>
      <label class="field"><span>על איזו שורה בתקציב?</span><select name="budget"><option value="">בלי לקשר לתקציב</option>${opts}</select></label>
      ${others.length ? `<div class="already">
        <div class="small"><b>כבר בחרתם בקטגוריה הזו.</b> אפשר לבחור כמה ספקים (למשל סטילס וגם מגנטים) – סמנו רק את מי שהספק החדש מחליף:</div>
        ${others.map((x) => `<label class="check"><input type="checkbox" name="replace_${x.id}" data-item="${linkedItem(x)?.id || ''}">
          להחליף את ${esc(x.name)}${linkedItem(x) ? ` <span class="muted">(${esc(linkedItem(x).name)})</span>` : ''}</label>`).join('')}
      </div>` : ''}
      ${v.price != null ? `<label class="check"><input type="checkbox" name="update" checked> לעדכן את הסכום בתקציב ל-${money(v.price)}${v.deposit ? ` ולסמן ששולמה מקדמה ${money(v.deposit)}` : ''}</label>` : ''}
    `, {
      okLabel: 'כן, בחרנו!',
      onOpen: (m) => {
        const sel = $('[name=budget]', m);
        const boxes = $$('[name^=replace_]', m);
        const touched = new Set();
        boxes.forEach((b) => b.addEventListener('change', () => touched.add(b.name)));
        // ברירת מחדל: מחליפים רק ספק שנמצא על אותה שורה בתקציב
        const sync = () => boxes.forEach((b) => { if (!touched.has(b.name)) b.checked = !!sel.value && b.dataset.item === sel.value; });
        sel.addEventListener('change', sync); sync();
      },
      submit: async (f) => {
        const replaceIds = Object.keys(f).filter((k) => k.startsWith('replace_') && f[k]).map((k) => Number(k.slice(8)));
        await api('vendor.choose', { id: v.id, budgetItemId: f.budget ? Number(f.budget) : null, updateBudget: !!f.update, replaceIds });
        toast('מזל טוב! הספק נבחר 🎉');
      },
    });
  }

  // ---------- גיבוי ושחזור ----------
  function b64(buf) {
    const bytes = new Uint8Array(buf); let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(str) { const s = atob(str); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }
  function saveBlob(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function makeBackup(label = '') {
    const r = await fetch('/api/backup', { credentials: 'same-origin' });
    if (!r.ok) throw new Error('backup');
    const data = await r.json();
    for (let i = 0; i < data.files.length; i++) {
      const f = data.files[i];
      toast(`מגבה קבצים ${i + 1}/${data.files.length}…`);
      const fr = await fetch(`/api/files?id=${f.id}`, { credentials: 'same-origin' });
      if (fr.ok) f.data = b64(await fr.arrayBuffer());
    }
    for (let i = 0; i < (data.photos || []).length; i++) {
      const ph = data.photos[i];
      toast(`מגבה תמונות ${i + 1}/${data.photos.length}…`);
      const pr = await fetch(`/api/photo?vendor=${ph.vendor_id}`, { credentials: 'same-origin' });
      if (pr.ok) ph.data = b64(await pr.arrayBuffer());
    }
    const d = new Date(); const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    saveBlob(`גיבוי-חתונה-${stamp}${label}.json`, new Blob([JSON.stringify(data)], { type: 'application/json' }));
    return data;
  }
  async function restoreBackup(file) {
    let data;
    try { data = JSON.parse(await file.text()); } catch { return toast('הקובץ לא נקרא – צריך קובץ גיבוי ‎.json'); }
    if (data.app !== 'zohar-ziv-wedding') return toast('זה לא קובץ גיבוי של האתר');
    const when = data.exported_at ? new Date(data.exported_at).toLocaleString('he-IL') : '';
    openModal('שחזור מגיבוי', `
      <p style="margin:0">הגיבוי מ-<b>${esc(when)}</b>: ${data.budget_items.length} שורות תקציב, ${data.vendors.length} ספקים, ${data.payments.length} תשלומים, ${(data.files || []).length} קבצים.</p>
      <div class="already"><b>כל הנתונים שיש עכשיו באתר יוחלפו בנתוני הגיבוי.</b> לפני השחזור יורד אוטומטית גיבוי של המצב הנוכחי, ליתר ביטחון.</div>
      <label class="field"><span>כדי לאשר, כתבו <b>שחזור</b></span><input type="text" name="confirm" autocomplete="off" required></label>
    `, {
      okLabel: 'לשחזר',
      submit: async (f) => {
        if (f.confirm.trim() !== 'שחזור') { toast('צריך לכתוב "שחזור"'); throw new Error('confirm'); }
        toast('שומר גיבוי של המצב הנוכחי…');
        await makeBackup('-לפני-שחזור');
        const { files = [], photos = [], ...rest } = data;
        const r = await fetch('/api/backup', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rest) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { toast(j.error || 'השחזור נכשל'); throw new Error('restore'); }
        let failed = 0;
        for (let i = 0; i < files.length; i++) {
          const x = files[i]; if (!x.data) { failed++; continue; }
          toast(`משחזר קבצים ${i + 1}/${files.length}…`);
          const up = await fetch(`/api/files?vendor=${x.vendor_id}&name=${encodeURIComponent(x.name)}&type=${encodeURIComponent(x.mime || '')}`, {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: unb64(x.data) });
          if (!up.ok) failed++;
        }
        for (let i = 0; i < photos.length; i++) {
          const x = photos[i]; if (!x.data) { failed++; continue; }
          toast(`משחזר תמונות ${i + 1}/${photos.length}…`);
          const up = await fetch(`/api/photo?vendor=${x.vendor_id}&type=${encodeURIComponent(x.mime || 'image/jpeg')}`, {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: unb64(x.data) });
          if (!up.ok) failed++;
        }
        await reload();
        toast(failed ? `שוחזר ✓ (${failed} קבצים לא שוחזרו)` : 'השחזור הושלם ✓');
      },
    });
  }

  // ---------- הגדרות ----------
  function viewSettings() {
    return `
      <div class="page-title"><div><h1>הגדרות</h1></div></div>
      <div class="grid" style="max-width:640px">
        <div class="card">
          <h2>החתונה</h2>
          <div class="grid">
            <label class="field"><span>שמות</span><input type="text" data-set="coupleNames" value="${esc(S.settings.coupleNames || '')}"></label>
            <label class="field"><span>תאריך החתונה</span><input type="date" data-set="weddingDate" value="${esc(S.settings.weddingDate || '')}"></label>
          </div>
        </div>
        <div class="card">
          <h2>ייצוא</h2>
          <p class="muted" style="margin-top:0">קבצי CSV שנפתחים באקסל.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost" data-act="export-budget">⬇ תקציב</button><button class="btn ghost" data-act="export-vendors">⬇ ספקים</button><button class="btn ghost" data-act="export-payments">⬇ תשלומים</button></div>
        </div>
        <div class="card">
          <h2>גיבוי מלא</h2>
          <p class="muted" style="margin-top:0">קובץ אחד עם כל הנתונים: תקציב, ספקים, תשלומים, הגדרות וגם החוזים שצירפתן. כדאי לשמור אחד מדי פעם.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn" data-act="backup">⬇ הורדת גיבוי מלא</button>
            <label class="btn ghost file-btn">⬆ שחזור מגיבוי<input type="file" class="sr-file" data-act="restore" accept=".json,application/json"></label>
          </div>
        </div>
        <div class="card">
          <h2>חשבון</h2>
          <button class="btn danger" data-act="logout">יציאה</button>
        </div>
      </div>`;
  }

  function csv(rows) {
    const c = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
    return '﻿' + rows.map((r) => r.map(c).join(',')).join('\r\n');
  }
  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- מודאל ----------
  function openModal(title, bodyHtml, opts = {}) {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-bg"><form class="modal" novalidate>
      <header><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="סגירה">✕</button></header>
      <div class="body">${bodyHtml}</div>
      <footer>${opts.danger ? `<button type="button" class="btn danger" data-danger>${opts.danger.label}</button>` : ''}<span class="spacer"></span>
        <button type="button" class="btn ghost" data-close>ביטול</button><button type="submit" class="btn">${opts.okLabel || 'שמירה'}</button></footer>
    </form></div>`;
    const bg = $('.modal-bg', root), form = $('form', root);
    const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
    $$('[data-close]', root).forEach((b) => (b.onclick = close));
    if (opts.danger) $('[data-danger]', root).onclick = async () => { if (await opts.danger.fn()) close(); };
    opts.onOpen && opts.onOpen(form);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const req = $$('[required]', form).find((x) => !x.value.trim());
      if (req) { req.focus(); req.style.borderColor = '#D7192A'; return; }
      const f = {};
      for (const el of form.elements) if (el.name) f[el.name] = el.type === 'checkbox' ? el.checked : el.value;
      const btn = $('button[type=submit]', form); btn.disabled = true;
      try { await opts.submit(f, form); close(); } catch { btn.disabled = false; }
    };
    setTimeout(() => { const first = $('input[type=text], input[type=number]', form); first && !('ontouchstart' in window) && first.focus(); }, 50);
  }

  function promptModal(title, label, value, fn) {
    openModal(title, `<label class="field"><span>${esc(label)}</span><input type="text" name="v" value="${esc(value)}" required></label>`, {
      submit: async (f) => fn(f.v.trim()),
    });
  }

  // ---------- אירועים ----------
  let saveSettingsTimer;
  function saveSettings(patch, rerender = false) {
    Object.assign(S.settings, patch);
    clearTimeout(saveSettingsTimer);
    saveSettingsTimer = setTimeout(async () => {
      try {
        const r = await fetch('/api/data', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ op: 'settings.save', data: S.settings }) });
        if (!r.ok) throw new Error();
        toast('נשמר ✓');
      } catch { toast('השמירה נכשלה'); }
    }, 500);
    if (rerender) render();
  }

  document.addEventListener('click', async (e) => {
    const goto = e.target.closest('[data-goto-cat]');
    if (goto) { ui.vendorCat = goto.dataset.gotoCat; saveUi(); }
    const el = e.target.closest('[data-act]');
    if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
    const act = el.dataset.act, id = Number(el.dataset.id);
    const vendor = () => S.vendors.find((v) => v.id === id);
    switch (act) {
      case 'add-item': itemModal({ category: el.dataset.cat || categories(S.budget)[0] || '' }); break;
      case 'edit-item': itemModal(S.budget.find((b) => b.id === id)); break;
      case 'add-cat': promptModal('קטגוריה חדשה', 'שם הקטגוריה', '', async (name) => {
        itemModal({ category: name });
      }); break;
      case 'rename-cat': promptModal('שינוי שם קטגוריה', 'שם חדש', el.dataset.cat, async (to) => {
        await api('budget.renameCategory', { from: el.dataset.cat, to });
      }); break;
      case 'rename-vcat': promptModal('שינוי שם קטגוריה', 'שם חדש', el.dataset.cat, async (to) => {
        await api('vendor.renameCategory', { from: el.dataset.cat, to }); ui.vendorCat = to; saveUi(); render();
      }); break;
      case 'add-extra': {
        const inc = S.settings.income || (S.settings.income = { guests: 0, avgGift: 0, extra: [] });
        promptModal('מקור הכנסה חדש', 'שם (למשל: מתנה מסבתא)', '', async (name) => {
          inc.extra = [...(inc.extra || []), { name, amount: 0 }]; saveSettings({ income: inc }, true);
        }); break;
      }
      case 'del-extra': {
        e.preventDefault();
        const inc = S.settings.income; const x = inc.extra[Number(el.dataset.i)];
        if (confirm(`למחוק את "${x.name}"?`)) { inc.extra.splice(Number(el.dataset.i), 1); saveSettings({ income: inc }, true); }
        break;
      }
      case 'del-file': {
        const f = (S.files || []).find((x) => x.id === id);
        if (f && confirm(`למחוק את "${f.name}"?`)) { await fetch(`/api/files?id=${id}`, { method: 'DELETE', credentials: 'same-origin' }); await reload(); toast('הקובץ נמחק'); }
        break;
      }
      case 'add-payment': paymentModal(el.dataset.item ? { budget_item_id: Number(el.dataset.item) } : el.dataset.payer ? { payer: el.dataset.payer } : {}); break;
      case 'toggle-payer': { const n = el.dataset.name; openPayers.has(n) ? openPayers.delete(n) : openPayers.add(n); render(); break; }
      case 'edit-payment': paymentModal(S.payments.find((p) => p.id === id)); break;
      case 'vcat': ui.vendorCat = el.dataset.cat; saveUi(); render(); break;
      case 'vview': ui.vendorView = el.dataset.v; saveUi(); render(); break;
      case 'add-vendor': vendorModal({}); break;
      case 'add-vcat': vcatModal(); break;
      case 'add-ig': {
        const v = vendor();
        openModal(`אינסטגרם של ${v.name}`, `<label class="field"><span>קישור לעמוד או @שם</span>
          <input type="text" name="instagram" dir="ltr" placeholder="@name" autocomplete="off" autocapitalize="off" required></label>
          <p class="muted small" style="margin:0">טיפ: באינסטגרם ← ⋯ בפרופיל ← "העתקת קישור", ולהדביק כאן.</p>`, {
          submit: async (f) => { await api('vendor.upsert', { item: { ...v, instagram: f.instagram.trim() } }); toast('האינסטגרם נשמר ✓'); },
        });
        break;
      }
      case 'add-phone': {
        const v = vendor();
        openModal(`טלפון של ${v.name}`, `<label class="field"><span>מספר טלפון</span>
          <input type="tel" name="phone" inputmode="tel" dir="ltr" placeholder="050-1234567" autocomplete="off" required></label>`, {
          submit: async (f) => { await api('vendor.upsert', { item: { ...v, phone: f.phone.trim() } }); toast('הטלפון נשמר ✓'); },
        });
        break;
      }
      case 'del-vcat': if (confirm(`למחוק את הקטגוריה "${el.dataset.cat}"?`)) { await api('vcat.delete', { name: el.dataset.cat }); ui.vendorCat = null; saveUi(); render(); toast('הקטגוריה נמחקה'); } break;
      case 'edit-vendor': vendorModal(vendor()); break;
      case 'choose': chooseModal(vendor()); break;
      case 'status': await api('vendor.status', { id, status: el.dataset.s }); toast(el.dataset.s === 'rejected' ? 'הספק נפסל וירד לסוף הרשימה' : 'הספק שוחזר ✓'); break;
      case 'rate': { const v = vendor(); const n = Number(el.dataset.n); await api('vendor.upsert', { item: { ...v, rating: v.rating === n ? 0 : n } }); break; }
      case 'more': { const n = el.previousElementSibling; n.classList.toggle('clamp'); el.textContent = n.classList.contains('clamp') ? 'קראו עוד' : 'פחות'; break; }
      case 'export-budget': download('תקציב.csv', csv([['קטגוריה', 'פריט', 'כמות', 'מחיר ליחידה', 'סכום', 'שולם', 'הערה'],
        ...S.budget.map((b) => [b.category, b.name, b.qty ?? '', b.unit_price ?? '', itemCost(b), b.paid || 0, b.note])])); break;
      case 'export-vendors': download('ספקים.csv', csv([['קטגוריה', 'שם', 'מחיר', 'מחיר כפי שנאמר', 'סטטוס', 'דירוג', 'מיקום', 'טלפון', 'מקדמה', 'מה כלול', 'הערות'],
        ...S.vendors.map((v) => [v.category, v.name, v.price ?? '', v.price_text, STATUS_TXT[v.status], v.rating, v.location, v.phone, v.deposit, v.includes, v.notes])])); break;
      case 'export-payments': download('תשלומים.csv', csv([['תאריך', 'על מה', 'קטגוריה', 'סכום', 'מי שילם', 'אופן תשלום', 'הערה'],
        ...S.payments.map((p) => { const b = S.budget.find((x) => x.id === p.budget_item_id); return [fmtIso(p.paid_on), whatOf(p), b ? b.category : '', p.amount, p.payer, p.method, p.note]; })])); break;
      case 'backup': {
        el.disabled = true;
        try { const d = await makeBackup(); toast(`הגיבוי ירד ✓ (${d.vendors.length} ספקים, ${d.files.length} קבצים)`); }
        catch { toast('הגיבוי נכשל'); }
        el.disabled = false; break;
      }
      case 'logout': await fetch('/api/login', { method: 'DELETE' }); location.reload(); break;
    }
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.act === 'upload-photo' && t.files && t.files[0]) {
      const f = t.files[0]; t.value = '';
      uploadPhoto(Number(t.dataset.vendor), f).then(async (ok) => { if (ok) { await reload(); toast('התמונה נשמרה ✓'); } });
      return;
    }
    if (t.dataset.act === 'restore' && t.files && t.files[0]) { const f = t.files[0]; t.value = ''; restoreBackup(f); return; }
    if (t.dataset.act === 'upload' && t.files && t.files[0]) { const f = t.files[0]; t.value = ''; uploadFile(Number(t.dataset.vendor), f); return; }
    if (t.dataset.act === 'vsort') { ui.vendorSort = t.value; saveUi(); render(); }
    if (t.dataset.inc) { const inc = S.settings.income; inc[t.dataset.inc] = Number(t.value) || 0; saveSettings({ income: inc }, true); }
    if (t.dataset.extra) { const inc = S.settings.income; inc.extra[Number(t.dataset.extra)].amount = Number(t.value) || 0; saveSettings({ income: inc }, true); }
    if (t.dataset.set) saveSettings({ [t.dataset.set]: t.value });
  });

  // ---------- התחברות ----------
  function showLogin() {
    hideLoader();
    $('#app').hidden = true;
    const l = $('#login'); l.hidden = false;
    const d = daysLeft();
    l.innerHTML = `<div class="card login-card">
      <img src="/logo.png" alt="Zohar & Ziv · 12.12.2027" class="login-logo">
      <div class="login-days"><b class="num">${nf.format(Math.max(0, d))}</b>ימים לחתונה 💍</div>
      <form><input type="password" name="password" placeholder="סיסמה" autocomplete="current-password" required>
        <button class="btn" type="submit">כניסה</button><div class="err"></div></form></div>`;
    const f = $('form', l);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: f.password.value }) });
      if (r.ok) { l.hidden = true; boot(); } else { $('.err', l).textContent = 'סיסמה שגויה, נסו שוב'; f.password.select(); }
    };
    setTimeout(() => f.password.focus(), 50);
  }

  function showSetup(msg) {
    hideLoader();
    $('#app').hidden = false;
    $('#tabs').hidden = true;
    $('#view').innerHTML = `<div class="card setup"><h2>כמעט מוכן! 🛠️</h2><p>${esc(msg)}</p>
      <ol><li>בפרויקט ב-Vercel: <b>Storage</b> ← <b>Create Database</b> ← <b>Neon (Postgres)</b>.</li>
      <li>לחברו לפרויקט (Connect Project) – משתנה <code>DATABASE_URL</code> נוסף לבד.</li>
      <li><b>Deployments</b> ← Redeploy. הטבלאות ונתוני האקסל ייווצרו אוטומטית בכניסה הראשונה.</li></ol>
      <button class="btn" onclick="location.reload()">לנסות שוב</button></div>`;
  }

  function showError(msg) {
    hideLoader();
    $('#app').hidden = false;
    $('#tabs').hidden = true;
    $('#view').innerHTML = `<div class="card setup"><h2>אופס, משהו השתבש 😕</h2><p>${esc(msg)}</p>
      <p class="muted small">הנתונים שלכן שמורים. אפשר לנסות שוב בעוד רגע, ואם זה חוזר – לשלוח צילום מסך של ההודעה הזו.</p>
      <button class="btn" onclick="location.reload()">לנסות שוב</button></div>`;
  }

  // ---------- מסך פתיחה ----------
  const FIRST = !sessionStorage.getItem('wed-seen');
  const loaderMin = new Promise((r) => setTimeout(r, FIRST ? 4100 : 300));
  function hideLoader() {
    const L = $('#loader'); if (!L || L.classList.contains('out')) return;
    sessionStorage.setItem('wed-seen', '1');
    L.classList.add('out'); setTimeout(() => L.remove(), 450);
  }

  async function boot() {
    try {
      const r = await fetch('/api/data', { credentials: 'same-origin' });
      const j = await r.json().catch(() => ({}));
      await loaderMin;
      if (r.status === 401) return showLogin();
      if (j.error === 'NO_DB') return showSetup(j.message);
      if (!r.ok) return showError(`שגיאה בטעינת הנתונים (קוד ${r.status})${j.message ? ': ' + j.message : ''}`);
      Object.assign(S, j);
      $('#login').hidden = true;
      $('#app').hidden = false;
      $('#tabs').hidden = false;
      render();
      hideLoader();
    } catch (e) {
      await loaderMin;
      showSetup('לא הצלחנו להתחבר לשרת. בדקו את החיבור לאינטרנט ונסו שוב.');
    }
  }

  boot();
})();
