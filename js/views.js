/* ═══════════════════════════════════════════════════════════════
   views.js — pure render functions. No event wiring here;
   app.js delegates via data-* attributes.
   ═══════════════════════════════════════════════════════════════ */

import {
  $, rp, rpShort, pct, esc, fmtDateHuman, monthKeyOf, todayISO, thisMonth,
  daysBetween, daysInMonth, monthLabelShort,
} from './ui.js';
import {
  data, txOfMonth, totals, byCategory, category, budgetOf, nextDue,
  last6Months,
} from './store.js';

/* ═══════════ HOME ═══════════ */

export function renderHome(month) {
  const list = txOfMonth(month);
  const t = totals(list);
  const budgets = budgetOf(month);
  const budgetTotal = budgets.reduce((s, b) => s + b.amount, 0);

  // hero
  const balance = t.income - t.expense;
  const heroEl = $('#heroBalance');
  heroEl.textContent = rp(balance);
  heroEl.classList.toggle('neg', balance < 0);
  $('#heroIn').textContent = rp(t.income);
  $('#heroOut').textContent = rp(t.expense);
  $('#heroTxCount').textContent = `${list.length} transaksi`;

  const denom = budgetTotal || t.income || 0;
  const usedPct = denom ? pct(t.expense, denom) : 0;
  const bar = $('#heroBar');
  bar.style.width = Math.min(100, usedPct) + '%';
  bar.classList.toggle('over', usedPct > 100);
  $('#heroPct').textContent = denom
    ? `${usedPct}% dari ${budgetTotal ? 'anggaran' : 'pemasukan'}`
    : 'belum ada anggaran';

  renderDonut(byCategory(list, 'expense'), t.expense);
  renderBars(month);
  renderRecent(list);
}

function renderDonut(slices, total) {
  const wrap = $('#donutWrap');
  $('#donutTotal').textContent = total ? rp(total) : '';

  if (!slices.length) {
    wrap.innerHTML = `<div class="empty" style="padding:26px 8px;width:100%">
      <span class="big">🍃</span>Belum ada pengeluaran bulan ini</div>`;
    return;
  }

  const top = slices.slice(0, 6);
  const restAmt = slices.slice(6).reduce((s, x) => s + x.amount, 0);
  if (restAmt > 0) top.push({ categoryId: '_rest', amount: restAmt, category: { name: 'Lainnya', color: '#64748b' } });

  const R = 46, C = 2 * Math.PI * R;
  let acc = 0;
  const segs = top.map(s => {
    const frac = total ? s.amount / total : 0;
    const seg = `<circle cx="60" cy="60" r="${R}" fill="none"
      stroke="${s.category.color || '#64748b'}" stroke-width="15"
      stroke-dasharray="${(frac * C).toFixed(2)} ${C.toFixed(2)}"
      stroke-dashoffset="${(-acc * C).toFixed(2)}"
      stroke-linecap="butt"/>`;
    acc += frac;
    return seg;
  }).join('');

  const legend = top.map(s => `
    <div class="dl-item">
      <i style="background:${s.category.color || '#64748b'}"></i>
      <span>${esc(s.category.name)}</span>
      <b>${rpShort(s.amount)}</b>
    </div>`).join('');

  wrap.innerHTML = `
    <div class="donut">
      <svg width="120" height="120" viewBox="0 0 120 120">
        <circle cx="60" cy="60" r="${R}" fill="none" stroke="rgba(255,255,255,.06)" stroke-width="15"/>
        ${segs}
      </svg>
      <div class="donut-c"><b>${rpShort(total)}</b><small>total</small></div>
    </div>
    <div class="donut-legend">${legend}</div>`;
}

function renderBars(month) {
  const wrap = $('#barWrap');
  const months = last6Months(month);
  const rows = months.map(m => {
    const t = totals(txOfMonth(m));
    return { m, ...t };
  });
  const max = Math.max(1, ...rows.map(r => Math.max(r.income, r.expense)));

  wrap.innerHTML = rows.map(r => {
    const hi = Math.max(2, Math.round((r.income / max) * 100));
    const ho = Math.max(2, Math.round((r.expense / max) * 100));
    return `<div class="bcol ${r.m === month ? 'is-now' : ''}">
      <div class="bpair">
        <div class="bbar in" style="height:${r.income ? hi : 0}%"></div>
        <div class="bbar out" style="height:${r.expense ? ho : 0}%"></div>
      </div>
      <em>${monthLabelShort(r.m).split(' ')[0]}</em>
    </div>`;
  }).join('');
}

function renderRecent(list) {
  const el = $('#recentList');
  const recent = list.slice(0, 6);
  if (!recent.length) {
    el.innerHTML = `<li class="empty"><span class="big">🧾</span>Belum ada transaksi.<br>Tekan tombol + untuk mulai.</li>`;
    return;
  }
  el.innerHTML = recent.map(t => txRow(t)).join('');
}

export function txRow(t) {
  const c = category(t.categoryId);
  const sign = t.type === 'income' ? '+' : '−';
  return `<li class="txitem" data-tx="${t.id}">
    <div class="txic" style="background:${hexA(c.color, .14)}">${esc(c.emoji || '📦')}</div>
    <div class="txbody">
      <b>${esc(t.note || c.name)}</b>
      <small>${esc(c.name)} · ${esc(fmtDateHuman(t.date))}</small>
    </div>
    <div class="txamt ${t.type}">${sign}${rp(t.amount).replace('Rp ', '')}</div>
  </li>`;
}

function hexA(hex, a) {
  const h = String(hex || '#94a3b8').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/* ═══════════ TRANSACTIONS ═══════════ */

export function renderTx(month, { filter = 'all', query = '' } = {}) {
  let list = txOfMonth(month);
  if (filter !== 'all') list = list.filter(t => t.type === filter);
  if (query) {
    const q = query.toLowerCase();
    list = list.filter(t =>
      (t.note || '').toLowerCase().includes(q) ||
      category(t.categoryId).name.toLowerCase().includes(q)
    );
  }

  const t = totals(list);
  $('#txSummary').innerHTML = `
    <div><small>Masuk</small><b class="in">${rp(t.income)}</b></div>
    <div><small>Keluar</small><b class="out">${rp(t.expense)}</b></div>
    <div><small>Selisih</small><b>${rp(t.net)}</b></div>`;

  const el = $('#txList');
  if (!list.length) {
    el.innerHTML = `<div class="empty"><span class="big">🔍</span>Tidak ada transaksi<br><span class="muted">Coba ubah filter atau kata kunci</span></div>`;
    return;
  }

  // group by date
  const groups = new Map();
  for (const tx of list) {
    if (!groups.has(tx.date)) groups.set(tx.date, []);
    groups.get(tx.date).push(tx);
  }

  let html = '';
  for (const [date, items] of groups) {
    const sub = totals(items);
    html += `<div class="txgroup-h"><span>${esc(fmtDateHuman(date))}</span><b>${sub.net >= 0 ? '+' : '−'}${rp(Math.abs(sub.net)).replace('Rp ', '')}</b></div>`;
    html += `<ul>${items.map(x => txRow(x)).join('')}</ul>`;
  }
  el.innerHTML = html;
}

/* ═══════════ BUDGET ═══════════ */

export function renderBudget(month) {
  const budgets = budgetOf(month);
  const spentByCat = new Map(byCategory(txOfMonth(month), 'expense').map(x => [x.categoryId, x.amount]));

  const totalBudget = budgets.reduce((s, b) => s + b.amount, 0);
  const totalSpent = [...spentByCat.entries()]
    .filter(([id]) => budgets.some(b => b.categoryId === id))
    .reduce((s, [, v]) => s + v, 0);

  $('#budgetSpent').textContent = rp(totalSpent);
  $('#budgetOf').textContent = totalBudget ? `dari ${rp(totalBudget)}` : 'belum diatur';

  const usedPct = totalBudget ? pct(totalSpent, totalBudget) : 0;
  const bar = $('#budgetBar');
  bar.style.width = Math.min(100, usedPct) + '%';
  bar.classList.toggle('warn', usedPct >= 75 && usedPct < 100);
  bar.classList.toggle('over', usedPct >= 100);

  const left = totalBudget - totalSpent;
  $('#budgetLeft').textContent = totalBudget
    ? (left >= 0 ? `Sisa ${rp(left)}` : `Lewat ${rp(-left)}`)
    : 'Atur anggaran per kategori di bawah';

  const statusEl = $('#budgetStatus');
  if (!totalBudget) {
    statusEl.className = 'pill none';
    statusEl.textContent = 'Belum diatur';
  } else if (usedPct >= 100) {
    statusEl.className = 'pill over';
    statusEl.textContent = 'Lewat anggaran';
  } else if (usedPct >= 75) {
    statusEl.className = 'pill warn';
    statusEl.textContent = 'Hampir habis';
  } else {
    statusEl.className = 'pill ok';
    statusEl.textContent = 'Aman';
  }

  const el = $('#budgetList');
  if (!budgets.length) {
    el.innerHTML = `<div class="empty" style="padding:20px 8px">
      <span class="big">🎯</span>Belum ada anggaran bulan ini<br>
      <span class="muted">Tekan "+ Atur" untuk mulai</span></div>`;
    return;
  }

  const sorted = budgets.slice().sort((a, b) => {
    const pa = a.amount ? (spentByCat.get(a.categoryId) || 0) / a.amount : 0;
    const pb = b.amount ? (spentByCat.get(b.categoryId) || 0) / b.amount : 0;
    return pb - pa;
  });

  el.innerHTML = sorted.map(b => {
    const c = category(b.categoryId);
    const spent = spentByCat.get(b.categoryId) || 0;
    const p = pct(spent, b.amount);
    const cls = p >= 100 ? 'over' : p >= 75 ? 'warn' : '';
    return `<div class="bl-item" data-budget="${b.id}">
      <div class="bl-top">
        <i style="background:${c.color}"></i>
        <span>${esc(c.emoji)} ${esc(c.name)}</span>
        <b>${rp(spent).replace('Rp ', '')} <small>/ ${rpShort(b.amount)}</small></b>
      </div>
      <div class="progress"><i class="${cls}" style="width:${Math.min(100, p)}%"></i></div>
    </div>`;
  }).join('');
}

/* ═══════════ BILLS ═══════════ */

export function renderBills() {
  const d = data();
  const el = $('#billList');
  const bills = d.bills.filter(b => b.active);

  if (!bills.length) {
    el.innerHTML = `<div class="empty"><span class="big">📅</span>Belum ada tagihan berulang<br>
      <span class="muted">Tekan "+ Tambah" untuk listrik, internet, langganan…</span></div>`;
    return;
  }

  const today = todayISO();
  const rows = bills.map(b => {
    const due = nextDue(b, today);
    const diff = daysBetween(today, due);
    const paidThisCycle = b.lastPaid && monthKeyOf(b.lastPaid) === monthKeyOf(due);
    return { b, due, diff, paidThisCycle };
  }).sort((a, z) => a.due.localeCompare(z.due));

  el.innerHTML = rows.map(({ b, due, diff, paidThisCycle }) => {
    const c = category(b.categoryId);
    let dueTxt, dueCls = '';
    if (paidThisCycle) { dueTxt = 'Sudah dibayar'; }
    else if (diff < 0) { dueTxt = `Terlambat ${-diff} hari`; dueCls = 'late'; }
    else if (diff === 0) { dueTxt = 'Jatuh tempo hari ini'; dueCls = 'due'; }
    else if (diff <= 5) { dueTxt = `${diff} hari lagi`; dueCls = 'due'; }
    else { dueTxt = fmtDateHuman(due); }

    return `<div class="billitem" data-bill="${b.id}">
      <div class="billic" style="background:${hexA(c.color, .14)}">${esc(c.emoji)}</div>
      <div class="billbody">
        <b>${esc(b.name)}</b>
        <small class="${dueCls}">${esc(dueTxt)} · tiap ${b.frequency === 'monthly' ? 'bulan' : b.frequency === 'weekly' ? 'minggu' : 'tahun'}</small>
      </div>
      <div class="billamt">${rpShort(b.amount)}</div>
      <button class="paybtn ${paidThisCycle ? 'done' : ''}" data-pay="${b.id}">
        ${paidThisCycle ? 'Lunas' : 'Bayar'}</button>
    </div>`;
  }).join('');
}

/* ═══════════ MORE ═══════════ */

export function renderMore() {
  const d = data();

  $('#catList').innerHTML = d.categories.map(c => `
    <button class="catpill" data-cat="${c.id}">
      <i style="background:${c.color}"></i>${esc(c.emoji)} ${esc(c.name)}
    </button>`).join('');

  const conn = $('#connStatus');
  const url = (d.settings.sheetsUrl || '').trim();
  const last = d.settings.lastSync;

  conn.innerHTML = url
    ? `<div class="ok">✓ Tersambung ke Google Sheets</div>
       <div class="muted" style="margin-top:4px">${esc(shortenUrl(url))}</div>
       <div class="muted">Terakhir sinkron: ${last ? esc(relTime(last)) : 'belum pernah'}</div>`
    : `<div class="err">✗ Belum tersambung</div>
       <div class="muted" style="margin-top:4px">Data tetap aman di perangkat ini. Sambungkan untuk mencadangkan ke Google Sheets.</div>`;

  $('#syncDetail').textContent = url
    ? (last ? `Terakhir: ${relTime(last)}` : 'Belum pernah sinkron')
    : 'Belum tersambung';

  $('#openSheetsBtn').style.display = d.settings.sheetsId ? '' : 'none';
}

function shortenUrl(u) {
  try { return new URL(u).host + '/…' + u.slice(-8); }
  catch { return u.slice(0, 48); }
}

function relTime(iso) {
  const diff = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return 'baru saja';
  if (diff < 3600) return `${Math.floor(diff / 60)} menit lalu`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} jam lalu`;
  return `${Math.floor(diff / 86400)} hari lalu`;
}

/* ═══════════ header ═══════════ */

export function renderMonthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  $('#monthLabel').textContent = `${names[m - 1]} ${y}`;
  const isNow = month === thisMonth();
  $('#nextMonth').style.opacity = isNow ? '.35' : '';
  $('#nextMonth').style.pointerEvents = isNow ? 'none' : '';
}

export function renderSyncState(state, detail = '') {
  const el = $('#syncState');
  el.className = 'muted ' + state;
  el.textContent = detail || {
    ok: 'tersinkron', err: 'gagal sinkron', busy: 'menyinkron…', idle: 'lokal',
  }[state] || 'lokal';
}

export { hexA };
