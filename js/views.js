/* ═══════════════════════════════════════════════════════════════
   views.js — render layer. Pure output; app.js wires the events.
   ═══════════════════════════════════════════════════════════════ */

import {
  $, rp, rpShort, pct, esc, fmtDateHuman, todayISO, thisMonth,
  daysBetween, daysInMonth, monthLabelShort, isoOf,
} from './ui.js';
import {
  data, txOfMonth, totals, byCategory, category, budgetOf, nextDue, last6Months,
} from './store.js';
import { icon, categoryIcon } from './icons.js';

const MONTHS_FULL = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

/* ═══════════ header ═══════════ */

export function renderMonthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  $('#monthLabel').textContent = `${MONTHS_FULL[m - 1]} ${y}`;

  const isNow = month === thisMonth();
  const next = $('#nextMonth');
  next.disabled = isNow;

  const sub = $('#monthSub');
  const days = daysInMonth(month);
  const passed = isNow ? new Date().getDate() : days;
  const list = txOfMonth(month);
  sub.textContent = list.length
    ? `${list.length} transaksi · ${passed} hari`
    : `${days} hari`;
}

/* ═══════════ home ═══════════ */

export function renderHome(month) {
  const list = txOfMonth(month);
  const t = totals(list);
  const budgets = budgetOf(month);
  const budgetTotal = budgets.reduce((s, b) => s + b.amount, 0);

  /* balance */
  const balance = t.income - t.expense;
  const el = $('#heroBalance');
  el.textContent = rp(balance);
  el.classList.toggle('neg', balance < 0);

  /* delta vs previous month */
  const prevMonth = shiftKey(month, -1);
  const prev = totals(txOfMonth(prevMonth));
  const note = $('#heroDelta');
  if (!list.length) {
    note.innerHTML = `<span>Belum ada catatan bulan ini.</span>`;
  } else if (prev.income || prev.expense) {
    const diff = (t.income - t.expense) - (prev.income - prev.expense);
    const cls = diff >= 0 ? 'up' : 'down';
    const word = diff >= 0 ? 'lebih tinggi' : 'lebih rendah';
    note.innerHTML = `<span class="${cls}">${rp(Math.abs(diff))}</span><span>${word} dari ${MONTHS_FULL[parseInt(prevMonth.slice(5), 10) - 1]}</span>`;
  } else {
    note.innerHTML = `<span>Belum ada pembanding bulan lalu.</span>`;
  }

  $('#heroIn').textContent = rp(t.income);
  $('#heroOut').textContent = rp(t.expense);

  /* budget meter */
  const wrap = $('#heroBudgetWrap');
  const denom = budgetTotal || t.income || 0;
  if (!denom) {
    wrap.classList.add('is-hidden');
  } else {
    wrap.classList.remove('is-hidden');
    const used = pct(t.expense, denom);
    const bar = $('#heroBar');
    bar.style.width = Math.min(100, used) + '%';
    bar.classList.toggle('warn', used >= 75 && used < 100);
    bar.classList.toggle('over', used >= 100);
    $('#heroBudgetLabel').textContent = budgetTotal
      ? `Anggaran ${rpShort(budgetTotal)}`
      : `Dari pemasukan ${rpShort(t.income)}`;
    $('#heroBudgetPct').textContent = `${used}% terpakai`;
  }

  /* metrics */
  const days = daysInMonth(month);
  const elapsed = month === thisMonth() ? new Date().getDate() : days;
  $('#mDaily').textContent = t.expense ? rp(Math.round(t.expense / Math.max(1, elapsed))) : '—';

  const cats = byCategory(list, 'expense');
  $('#mTop').textContent = cats.length ? cats[0].category.name : '—';
  $('#mCount').textContent = String(list.length);

  renderBars(month);
  renderBreakdown(cats, t.expense);
  renderRecent(list);
}

function shiftKey(key, delta) {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return isoOf(d).slice(0, 7);
}

function renderBars(month) {
  const wrap = $('#barWrap');
  const months = last6Months(month);
  const rows = months.map(m => ({ m, ...totals(txOfMonth(m)) }));
  const max = Math.max(1, ...rows.map(r => Math.max(r.income, r.expense)));

  wrap.innerHTML = rows.map(r => {
    const hi = r.income ? Math.max(3, Math.round((r.income / max) * 100)) : 0;
    const ho = r.expense ? Math.max(3, Math.round((r.expense / max) * 100)) : 0;
    return `<div class="bcol ${r.m === month ? 'is-now' : ''}">
      <div class="bpair">
        <div class="bbar pos" style="height:${hi}%"></div>
        <div class="bbar neg" style="height:${ho}%"></div>
      </div>
      <em>${monthLabelShort(r.m).split(' ')[0]}</em>
    </div>`;
  }).join('');
}

function renderBreakdown(slices, total) {
  const wrap = $('#catBreakdown');
  $('#donutTotal').textContent = total ? rp(total) : '';

  if (!slices.length) {
    wrap.innerHTML = `<div class="empty">${icon('chart', 26)}Belum ada pengeluaran bulan ini</div>`;
    return;
  }

  const top = slices.slice(0, 5);
  const rest = slices.slice(5).reduce((s, x) => s + x.amount, 0);
  if (rest > 0) top.push({ categoryId: '_rest', amount: rest, category: { name: 'Lainnya', color: '#a8ada9' } });

  wrap.innerHTML = top.map(s => {
    const p = total ? Math.round((s.amount / total) * 100) : 0;
    return `<div class="bd-item">
      <div class="bd-top">
        <span class="bd-name">${esc(s.category.name)}</span>
        <span class="bd-val">${rp(s.amount).replace('Rp ', '')}</span>
        <span class="bd-pct">${p}%</span>
      </div>
      <div class="bd-bar"><i style="width:${Math.max(2, p)}%;background:${s.category.color || '#a8ada9'}"></i></div>
    </div>`;
  }).join('');
}

function renderRecent(list) {
  const el = $('#recentList');
  const recent = list.slice(0, 6);
  if (!recent.length) {
    el.innerHTML = `<li class="empty">${icon('receipt', 26)}Belum ada transaksi.<br>Tekan "Catat" untuk mulai.</li>`;
    return;
  }
  el.innerHTML = recent.map(t => txRow(t)).join('');
}

export function txRow(t) {
  const c = category(t.categoryId);
  const sign = t.type === 'income' ? '+' : '−';
  return `<li class="txentry"><button type="button" class="txitem" data-tx="${esc(t.id)}">
    <div class="txic">${categoryIcon(c, 17)}</div>
    <div class="txbody">
      <b>${esc(t.note || c.name)}</b>
      <small>${esc(c.name)} · ${esc(fmtDateHuman(t.date))}</small>
    </div>
    <div class="txamt ${t.type}">${sign}${rp(t.amount).replace('Rp ', '')}</div>
  </button></li>`;
}

/* ═══════════ transactions ═══════════ */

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
    <div><small>Masuk</small><b class="pos">${rp(t.income)}</b></div>
    <div><small>Keluar</small><b class="neg">${rp(t.expense)}</b></div>
    <div><small>Selisih</small><b>${rp(t.net)}</b></div>`;

  const el = $('#txList');
  if (!list.length) {
    el.innerHTML = `<div class="empty">${icon('search', 26)}Tidak ada transaksi yang cocok.<br>Coba ubah filter atau kata kunci.</div>`;
    return;
  }

  const groups = new Map();
  for (const tx of list) {
    if (!groups.has(tx.date)) groups.set(tx.date, []);
    groups.get(tx.date).push(tx);
  }

  let html = '';
  for (const [date, items] of groups) {
    const sub = totals(items);
    html += `<div class="txgroup-h">
      <span>${esc(fmtDateHuman(date))}</span>
      <b>${sub.net >= 0 ? '+' : '−'}${rp(Math.abs(sub.net)).replace('Rp ', '')}</b>
    </div><ul>${items.map(x => txRow(x)).join('')}</ul>`;
  }
  el.innerHTML = html;
}

/* ═══════════ budget ═══════════ */

export function renderBudget(month) {
  const budgets = budgetOf(month);
  const spentByCat = new Map(byCategory(txOfMonth(month), 'expense').map(x => [x.categoryId, x.amount]));

  const totalBudget = budgets.reduce((s, b) => s + b.amount, 0);
  const totalSpent = budgets.reduce((s, b) => s + (spentByCat.get(b.categoryId) || 0), 0);

  $('#budgetSpent').textContent = rp(totalSpent);
  $('#budgetOf').textContent = totalBudget ? `dari ${rp(totalBudget)}` : 'belum diatur';

  const used = totalBudget ? pct(totalSpent, totalBudget) : 0;
  const bar = $('#budgetBar');
  bar.style.width = Math.min(100, used) + '%';
  bar.classList.toggle('warn', used >= 75 && used < 100);
  bar.classList.toggle('over', used >= 100);

  const left = totalBudget - totalSpent;
  $('#budgetLeft').textContent = totalBudget
    ? (left >= 0 ? `Sisa ${rp(left)}` : `Lewat ${rp(-left)}`)
    : 'Belum ada anggaran';

  const status = $('#budgetStatus');
  if (!totalBudget) { status.className = 'tag none'; status.textContent = 'Belum diatur'; }
  else if (used >= 100) { status.className = 'tag over'; status.textContent = 'Lewat anggaran'; }
  else if (used >= 75) { status.className = 'tag warn'; status.textContent = 'Hampir habis'; }
  else { status.className = 'tag ok'; status.textContent = 'Dalam batas'; }

  const el = $('#budgetList');
  if (!budgets.length) {
    el.innerHTML = `<div class="empty">${icon('target', 26)}Belum ada anggaran bulan ini.<br>Tekan "Atur" untuk mulai.</div>`;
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
    return `<button class="bl-item" type="button" data-budget="${esc(b.id)}">
      <div class="bl-top">
        <span>${esc(c.name)}</span>
        <b>${rp(spent).replace('Rp ', '')} <small>/ ${rpShort(b.amount)}</small></b>
      </div>
      <div class="meter"><i class="${cls}" style="width:${Math.min(100, p)}%"></i></div>
    </button>`;
  }).join('');
}

/* ═══════════ bills ═══════════ */

export function renderBills() {
  const d = data();
  const el = $('#billList');
  const bills = d.bills.filter(b => b.active);

  if (!bills.length) {
    el.innerHTML = `<div class="empty">${icon('calendar', 26)}Belum ada tagihan berulang.<br>Tambahkan listrik, internet, atau langganan.</div>`;
    return;
  }

  const today = todayISO();
  const rows = bills.map(b => {
    const due = nextDue(b, today);
    const diff = daysBetween(today, due);
    const paid = Boolean(b.lastPaid && due > today);
    return { b, due, diff, paid };
  }).sort((a, z) => a.due.localeCompare(z.due));

  el.innerHTML = rows.map(({ b, due, diff, paid }) => {
    const c = category(b.categoryId);
    const freq = b.frequency === 'monthly' ? 'bulanan' : b.frequency === 'weekly' ? 'mingguan' : 'tahunan';
    let dueTxt = '', dueCls = '';
    if (paid) dueTxt = `Berikutnya ${fmtDateHuman(due)}`;
    else if (diff < 0) { dueTxt = `Terlambat ${-diff} hari`; dueCls = 'late'; }
    else if (diff === 0) { dueTxt = 'Jatuh tempo hari ini'; dueCls = 'due'; }
    else if (diff <= 5) { dueTxt = `${diff} hari lagi`; dueCls = 'due'; }
    else dueTxt = fmtDateHuman(due);

    return `<div class="billitem">
      <div class="billic">${categoryIcon(c, 17)}</div>
      <div class="billbody">
        <button class="bill-edit" data-bill="${esc(b.id)}" aria-label="Edit ${esc(b.name)}">${esc(b.name)}</button>
        <small class="${dueCls}">${esc(dueTxt)} · ${freq}</small>
      </div>
      <div class="billamt">${rpShort(b.amount)}</div>
      <button class="paybtn ${paid ? 'done' : ''}" data-pay="${esc(b.id)}" ${paid ? 'disabled' : ''}>${paid ? 'Lunas' : 'Bayar'}</button>
    </div>`;
  }).join('');
}

/* ═══════════ more ═══════════ */

export function renderMore() {
  const d = data();

  $('#catList').innerHTML = d.categories.map(c => `
    <button class="catpill" data-cat="${esc(c.id)}">
      <span style="color:${c.color}">${categoryIcon(c, 14)}</span>${esc(c.name)}
    </button>`).join('');

  const conn = $('#connStatus');
  const url = (d.settings.sheetsUrl || '').trim();
  const last = d.settings.lastSync;
  $('#openSheetsBtn').hidden = !d.settings.sheetsId;
  $('#pullSheetsBtn').hidden = !url;

  if (url) {
    conn.innerHTML = `
      <div class="ok">${icon('check', 14)}Koneksi tersimpan</div>
      <div class="conn-line">Terakhir sinkron ${last ? esc(relTime(last)) : 'belum pernah'}</div>`;
  } else {
    conn.innerHTML = `
      <div class="err">${icon('info', 14)}Belum tersambung</div>
      <div class="conn-line">Data tersimpan di browser ini. Hubungkan Sheets atau unduh cadangan sebelum pindah perangkat.</div>`;
  }

  $('#syncDetail').textContent = url
    ? (last ? `Terakhir ${relTime(last)}` : 'Belum pernah sinkron')
    : 'Belum tersambung';

  $('#storageInfo').textContent = storageLabel();
}

function storageLabel() {
  try {
    const raw = localStorage.getItem('duitku.v1') || '';
    const kb = new Blob([raw]).size / 1024;
    return kb < 1024 ? `${kb.toFixed(1)} KB lokal` : `${(kb / 1024).toFixed(2)} MB lokal`;
  } catch { return '—'; }
}

function relTime(iso) {
  const diff = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return 'baru saja';
  if (diff < 3600) return `${Math.floor(diff / 60)} menit lalu`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} jam lalu`;
  if (diff < 2592000) return `${Math.floor(diff / 86400)} hari lalu`;
  return `${Math.floor(diff / 2592000)} bulan lalu`;
}

/* ═══════════ sync badge (header) ═══════════ */

export function renderSyncState(state) {
  const btn = $('#syncTopBtn');
  if (!btn) return;
  btn.style.color = state === 'err' ? 'var(--neg)'
    : state === 'ok' ? 'var(--pos)'
    : state === 'busy' ? 'var(--warn)' : '';
}
