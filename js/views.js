/* ═══════════════════════════════════════════════════════════════
   views.js — render layer. Pure output; app.js wires the events.
   ═══════════════════════════════════════════════════════════════ */

import {
  $, rp, rpShort, pct, esc, fmtDateHuman, todayISO, thisMonth,
  daysBetween, daysInMonth, monthLabelShort, isoOf, fmtDate,
} from './ui.js';
import {
  data, txOfMonth, totals, byCategory, category, budgetOf, nextDue, last6Months,
  accounts, account, balanceOf, totalBalance, statement, debts, remainingOf, debtSummary,
  ACCOUNT_KIND_LABEL, ACCOUNT_KIND_ICON,
} from './store.js';
import { icon, categoryIcon } from './icons.js';

const MONTHS_FULL = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

/* ═══════════ header ═══════════ */

export function renderMonthLabel(month, { accountId = null } = {}) {
  const [y, m] = month.split('-').map(Number);
  $('#monthLabel').textContent = `${MONTHS_FULL[m - 1]} ${y}`;

  const isNow = month === thisMonth();
  $('#nextMonth').disabled = isNow;

  const days = daysInMonth(month);
  const last = isNow ? new Date().getDate() : days;
  const range = `1–${last} ${MONTHS_FULL[m - 1].slice(0, 3)}`;
  const list = accountId
    ? txOfMonth(month).filter(t => t.accountId === accountId || (t.type === 'transfer' && t.toAccountId === accountId))
    : txOfMonth(month);
  $('#monthSub').textContent = list.length
    ? `${list.length} transaksi · ${range}`
    : range;
}

/* ═══════════ home ═══════════ */

export function renderHome(month) {
  const list = txOfMonth(month);
  const t = totals(list);
  const budgets = budgetOf(month);
  const budgetTotal = budgets.reduce((s, b) => s + b.amount, 0);

  /* saldo seluruh dompet */
  const balance = totalBalance();
  const el = $('#heroBalance');
  el.textContent = rp(balance);
  el.classList.toggle('neg', balance < 0);

  /* delta vs previous month */
  const prevMonth = shiftKey(month, -1);
  const prev = totals(txOfMonth(prevMonth));
  const note = $('#heroDelta');
  if (!list.length) {
    note.innerHTML = `<span>Belum ada mutasi bulan ini.</span>`;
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
  const largest = list.filter(t => t.type === 'expense').reduce((best, t) => !best || t.amount > best.amount ? t : best, null);
  $('#mTop').textContent = largest ? rpShort(largest.amount) : '—';
  $('#mTop').title = largest ? rp(largest.amount) : '';
  $('#mTopCat').textContent = largest ? category(largest.categoryId).name : '';
  $('#mCount').textContent = String(list.length);

  renderAccounts();
  renderDue();
  renderBars(month);
  renderBreakdown(cats, t.expense);
  renderRecent(list);
}

function shiftKey(key, delta) {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return isoOf(d).slice(0, 7);
}

function renderAccounts() {
  const el = $('#accountList');
  const list = accounts();
  el.innerHTML = list.map(a => {
    const bal = balanceOf(a.id);
    return `<button class="acct" type="button" data-account="${esc(a.id)}">
      <span class="acct-ic" style="--c:${a.color}">${icon(ACCOUNT_KIND_ICON[a.kind] || 'wallet', 17)}</span>
      <span class="acct-name">${esc(a.name)}<small>${ACCOUNT_KIND_LABEL[a.kind] || 'Lainnya'}</small></span>
      <b class="acct-bal ${bal < 0 ? 'neg' : ''}">${rp(bal)}</b>
    </button>`;
  }).join('');
}

function renderDue() {
  const el = $('#dueList');
  const block = $('#dueBlock');
  const today = todayISO();
  const rows = data().bills
    .filter(b => b.active)
    .map(b => ({ b, due: nextDue(b, today) }))
    .filter(x => x.due)
    .sort((a, z) => a.due.localeCompare(z.due))
    .slice(0, 3);

  block.hidden = !rows.length;
  if (!rows.length) { el.innerHTML = ''; return; }

  el.innerHTML = rows.map(({ b, due }) => {
    const diff = daysBetween(today, due);
    const late = diff < 0;
    const soon = diff >= 0 && diff <= 5;
    const c = category(b.categoryId);
    return `<button class="row link due-row" type="button" data-bill="${esc(b.id)}">
      <span class="row-ic" style="color:${c.color}">${categoryIcon(c, 17)}</span>
      <span class="row-tx"><b>${esc(b.name)}</b><small class="${late ? 'late' : soon ? 'due' : ''}">${late ? `Terlambat ${-diff} hari` : diff === 0 ? 'Hari ini' : fmtDate(due)}${b.auto ? ' · otomatis' : ''}</small></span>
      <b class="due-amt">${b.type === 'income' ? '+' : '−'}${rpShort(b.amount)}</b>
    </button>`;
  }).join('');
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
  const isTransfer = t.type === 'transfer';
  const sign = t.type === 'income' ? '+' : isTransfer ? '' : '−';
  const title = isTransfer
    ? `${account(t.accountId).name} → ${account(t.toAccountId).name}`
    : (t.note || c.name);
  const sub = isTransfer ? 'Transfer antar dompet' : c.name;
  return `<li class="txentry"><button type="button" class="txitem" data-tx="${esc(t.id)}">
    <div class="txic ${isTransfer ? 'transfer' : ''}">${isTransfer ? icon('transfer', 17) : categoryIcon(c, 17)}</div>
    <div class="txbody">
      <b>${esc(title)}</b>
      <small>${esc(sub)} · ${esc(fmtDateHuman(t.date))}</small>
    </div>
    <div class="txamt ${isTransfer ? 'transfer' : t.type}">${sign}${rp(t.amount).replace('Rp ', '')}</div>
  </button></li>`;
}

/* ═══════════ mutasi (statement) ═══════════ */

const fmtChipBal = n => (n === 0 ? 'Rp 0' : rpShort(n));

export function renderTx(month, { filter = 'all', query = '', accountId } = {}) {
  const list = accounts();
  const active = list.find(a => a.id === accountId) || list[0];
  const chips = $('#stmtAccounts');
  chips.innerHTML = list.map(a =>
    `<button class="acct-chip ${a.id === active.id ? 'is-active' : ''}" type="button" role="tab"
      aria-selected="${a.id === active.id}" data-stmt-account="${esc(a.id)}">
      <span class="dot" style="background:${a.color}"></span>${esc(a.name)}<b>${fmtChipBal(balanceOf(a.id))}</b>
    </button>`).join('');

  const st = statement(active.id, month);
  const isNow = month === thisMonth();
  $('#stmtScope').textContent = isNow
    ? `Saldo per ${new Date().getDate()} ${MONTHS_FULL[new Date().getMonth()].slice(0, 3)}`
    : 'Saldo akhir bulan';
  $('#stmtClosing').textContent = rp(st.closing);
  $('#stmtClosing').classList.toggle('neg', st.closing < 0);
  $('#stmtOpening').textContent = rp(st.opening);
  $('#stmtIn').textContent = rp(st.income);
  $('#stmtOut').textContent = rp(st.expense);
  $('#stmtIn').classList.toggle('zero', !st.income);
  $('#stmtOut').classList.toggle('zero', !st.expense);

  let rows = st.rows;
  if (filter !== 'all') rows = rows.filter(r => r.tx.type === filter);
  if (query) {
    const q = query.toLowerCase();
    rows = rows.filter(r => {
      const t = r.tx;
      return (t.note || '').toLowerCase().includes(q) ||
        category(t.categoryId).name.toLowerCase().includes(q) ||
        (t.type === 'transfer' && (account(t.accountId).name + ' ' + account(t.toAccountId).name).toLowerCase().includes(q));
    });
  }

  const el = $('#txList');
  if (!rows.length) {
    const narrowed = filter !== 'all' || !!query;
    el.innerHTML = narrowed
      ? `<div class="empty">${icon('search', 26)}Tidak ada mutasi yang cocok.<br>Ubah saringan, kata kunci, atau bulan.</div>`
      : `<div class="empty">${icon('receipt', 26)}Belum ada transaksi di ${MONTHS_FULL[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}.<br><button class="btn outline empty-cta" data-newtx>Catat transaksi</button></div>`;
    return;
  }

  const head = `<div class="stmt-row stmt-row--head" aria-hidden="true">
    <span>Tanggal</span><span>Keterangan</span><span>Jumlah</span><span>Saldo</span>
  </div>`;

  const foot = `<div class="stmt-foot"><span>${rows.length === st.rows.length ? `${rows.length} transaksi` : `Menampilkan ${rows.length} dari ${st.rows.length} transaksi`}</span><span>Saldo setelah transaksi</span></div>`;

  el.innerHTML = head + rows.slice().reverse().map(({ tx: t, delta, balance }) => {
    const c = category(t.categoryId);
    const isTransfer = t.type === 'transfer';
    const inFlow = t.type === 'income' || (isTransfer && t.toAccountId === active.id);
    const title = isTransfer
      ? `${account(t.accountId).name} → ${account(t.toAccountId).name}`
      : (t.note || c.name);
    const meta = isTransfer ? 'Transfer' : c.name;
    return `<button class="stmt-row" type="button" data-tx="${esc(t.id)}">
      <span class="c-date">${esc(fmtDate(t.date).replace(/ \d{4}$/, ''))}</span>
      <span class="c-desc"><b>${esc(title)}</b><small>${esc(meta)}</small></span>
      <span class="c-amt ${inFlow ? 'pos' : 'neg'}">${inFlow ? '+' : '−'}${rp(Math.abs(delta)).replace('Rp ', '')}<small class="c-run">${rp(balance).replace('Rp ', '')}</small></span>
      <span class="c-bal">${rp(balance).replace('Rp ', '')}</span>
    </button>`;
  }).join('') + foot;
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
  const el = $('#billList');
  const bills = data().bills.filter(b => b.active);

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
        <small class="${dueCls}">${esc(dueTxt)} · ${freq}${b.auto ? ' · otomatis' : ''}</small>
      </div>
      <div class="billamt ${b.type === 'income' ? 'pos' : ''}">${b.type === 'income' ? '+' : '−'}${rpShort(b.amount)}</div>
      ${b.auto
        ? `<span class="paybtn done">Otomatis</span>`
        : `<button class="paybtn ${paid ? 'done' : ''}" data-pay="${esc(b.id)}" ${paid ? 'disabled' : ''}>${paid ? 'Lunas' : 'Bayar'}</button>`}
    </div>`;
  }).join('');
}

/* ═══════════ debts ═══════════ */

export function renderDebts() {
  const open = debts();
  const settled = debts(true).filter(d => d.settledAt);
  const s = debtSummary();

  $('#debtTotal').textContent = rp(s.debt);
  $('#receivableTotal').textContent = rp(s.receivable);

  const el = $('#debtList');
  if (!open.length) {
    el.innerHTML = `<div class="empty">${icon('users', 26)}Belum ada utang atau piutang.<br>Catat pinjaman supaya tidak lupa.</div>`;
  } else {
    el.innerHTML = open.map(d => {
      const rem = remainingOf(d);
      const p = d.amount ? Math.round((d.paid / d.amount) * 100) : 0;
      const late = d.dueDate && daysBetween(todayISO(), d.dueDate) < 0;
      return `<button class="debtitem" type="button" data-debt="${esc(d.id)}">
        <div class="debt-top">
          <span class="debt-kind ${d.kind}">${d.kind === 'debt' ? 'Utang' : 'Piutang'}</span>
          <b>${esc(d.name)}</b>
          <span class="debt-rem ${d.kind}">${rp(rem)}</span>
        </div>
        <div class="meter"><i class="${d.kind}" style="width:${Math.min(100, p)}%"></i></div>
        <div class="debt-foot">
          <span>${d.paid ? `Terbayar ${rpShort(d.paid)} dari ${rpShort(d.amount)}` : `Total ${rpShort(d.amount)}`}</span>
          ${d.dueDate ? `<span class="${late ? 'late' : ''}">${late ? 'Lewat ' : ''}${fmtDate(d.dueDate)}</span>` : '<span>Tanpa tenggat</span>'}
        </div>
      </button>`;
    }).join('');
  }

  const block = $('#settledBlock');
  const sel = $('#settledList');
  block.hidden = !settled.length;
  sel.innerHTML = settled.map(d => `<div class="debt-settled">
    <span class="debt-kind ${d.kind}">${d.kind === 'debt' ? 'Utang' : 'Piutang'}</span>
    <b>${esc(d.name)}</b>
    <span>${rp(d.amount)}</span>
    <span class="ok">Lunas ${esc(fmtDate(d.settledAt))}</span>
  </div>`).join('');
}

/* ═══════════ settings ═══════════ */

export function renderMore() {
  const d = data();

  $('#accountSettings').innerHTML = d.accounts.map(a => `
    <button class="row link" type="button" data-account="${esc(a.id)}">
      <span class="row-ic" style="color:${a.color}">${icon(ACCOUNT_KIND_ICON[a.kind] || 'wallet', 18)}</span>
      <span class="row-tx"><b>${esc(a.name)}${a.archived ? ' · arsip' : ''}</b><small>${ACCOUNT_KIND_LABEL[a.kind]} · saldo ${rp(balanceOf(a.id))}</small></span>
      <svg class="row-chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
    </button>`).join('');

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
