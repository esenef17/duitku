/* ═══════════════════════════════════════════════════════════════
   app.js — application wiring and interaction layer
   ═══════════════════════════════════════════════════════════════ */

import {
  $, $$, rp, rpShort, parseAmount, todayISO, thisMonth, shiftMonth,
  monthLabel, esc, debounce, haptic, toast, fmtDate,
  openSheet, closeSheet, confirmSheet,
} from './ui.js';
import {
  load, save, data, addTx, updateTx, deleteTx, getTx, categories,
  addCategory, updateCategory, deleteCategory, setBudget, budgetOf,
  copyBudgetsFrom, addBill, updateBill, deleteBill, payBill, nextDue, category,
  exportJSON, replaceAll, accounts, account, addAccount, updateAccount, deleteAccount,
  balanceOf, transfer, runDueBills, addDebt, updateDebt, deleteDebt, payDebt,
  debts, remainingOf, debtSummary, ACCOUNT_KINDS, ACCOUNT_KIND_LABEL,
} from './store.js';
import {
  renderHome, renderTx, renderBudget, renderBills, renderDebts, renderMore,
  renderMonthLabel, renderSyncState,
} from './views.js';
import {
  isConnected, syncNow, pullAll, testConnection, exportCsv, APPS_SCRIPT,
  scheduleAutoSync, debouncedPush,
} from './sheets.js';
import { icon, ICON_KEYS } from './icons.js';

const state = {
  month: thisMonth(),
  view: 'home',
  txFilter: 'all',
  txQuery: '',
  accountId: null,
};

/* ═══════════ theme ═══════════ */

const THEME_KEY = 'duitku.theme';

function applyTheme(mode) {
  const root = document.documentElement;
  const resolved = mode === 'auto'
    ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : mode;
  root.setAttribute('data-theme', resolved);
  const btn = $('#themeBtn');
  if (btn) {
    const dark = resolved === 'dark';
    btn.innerHTML = icon(dark ? 'sun' : 'moon', 17);
    btn.title = dark ? 'Mode terang' : 'Mode gelap';
    btn.setAttribute('aria-label', btn.title);
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0e100f' : '#fbfbf9');
}

function initTheme() {
  let mode = localStorage.getItem(THEME_KEY) || 'auto';
  applyTheme(mode);
  $('#themeBtn').addEventListener('click', () => {
    const now = document.documentElement.getAttribute('data-theme');
    mode = now === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, mode);
    applyTheme(mode);
    haptic();
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if ((localStorage.getItem(THEME_KEY) || 'auto') === 'auto') applyTheme('auto');
  });
}

/* ═══════════ boot ═══════════ */

load();
initTheme();
if (!state.accountId) state.accountId = accounts()[0]?.id || null;
runDueBills();

function render() {
  if (!accounts().some(a => a.id === state.accountId)) state.accountId = accounts()[0]?.id || null;
  renderMonthLabel(state.month, state.view === 'tx' ? { accountId: state.accountId } : {});
  renderHome(state.month);
  renderTx(state.month, { filter: state.txFilter, query: state.txQuery, accountId: state.accountId });
  renderBudget(state.month);
  renderBills();
  renderDebts();
  renderMore();
  renderSyncState(isConnected() ? 'ok' : 'idle');
  scheduleAutoSync();
}

const PAGES = {
  home: ['Ringkasan', 'Saldo dompet, arus kas, dan tagihan terdekat.'],
  tx: ['Mutasi', 'Riwayat transaksi per dompet dengan saldo berjalan.'],
  budget: ['Anggaran', 'Batas pengeluaran untuk setiap kategori.'],
  debts: ['Utang & piutang', 'Pinjaman yang belum selesai, beserta tenggatnya.'],
  bills: ['Tagihan', 'Jadwal pembayaran dan pemasukan berulang.'],
  more: ['Pengaturan', 'Dompet, kategori, koneksi, dan cadangan data.'],
};

function navigate(view) {
  if (!PAGES[view]) return;
  state.view = view;
  $('#pageTitle').textContent = PAGES[view][0];
  $('#pageDescription').textContent = PAGES[view][1];
  $('.monthbar').hidden = ['bills', 'more'].includes(view);
  $$('.view').forEach(el => el.classList.toggle('is-active', el.dataset.view === view));
  $$('.tab').forEach(el => {
    el.classList.toggle('is-active', el.dataset.goto === view);
    if (el.dataset.goto === view) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
}

function afterChange({ sync = true } = {}) {
  save(true);
  render();
  if (sync) debouncedPush();
}

render();

/* ═══════════ navigation + month ═══════════ */

document.addEventListener('click', async e => {
  const goto = e.target.closest('[data-goto]');
  if (goto) { navigate(goto.dataset.goto); return; }

  if (e.target.closest('#prevMonth')) { state.month = shiftMonth(state.month, -1); render(); return; }
  if (e.target.closest('#nextMonth')) { state.month = shiftMonth(state.month, 1); render(); return; }
  if (e.target.closest('#fabAdd') || e.target.closest('[data-newtx]')) { openTxForm(); return; }

  const chip = e.target.closest('[data-stmt-account]');
  if (chip) { state.accountId = chip.dataset.stmtAccount; render(); return; }

  const acct = e.target.closest('[data-account]');
  if (acct) { openAccountForm(acct.dataset.account); return; }

  const tx = e.target.closest('[data-tx]');
  if (tx) { openTxForm(getTx(tx.dataset.tx)); return; }

  const budget = e.target.closest('[data-budget]');
  if (budget) { openBudgetForm(budget.dataset.budget); return; }

  const debt = e.target.closest('[data-debt]');
  if (debt) { openDebtForm(debt.dataset.debt); return; }

  const pay = e.target.closest('[data-pay]');
  if (pay) {
    e.stopPropagation();
    const b = data().bills.find(x => x.id === pay.dataset.pay);
    if (!b || pay.classList.contains('done')) return;
    const verb = b.type === 'income' ? 'mencatat pemasukan' : 'membuat pengeluaran';
    const ok = await confirmSheet({
      title: 'Tandai lunas?',
      message: `Ini akan ${verb} <b>${esc(b.name)}</b> sebesar <b>${rp(b.amount)}</b> di dompet <b>${esc(account(b.accountId).name)}</b>.`,
      confirmText: 'Catat sekarang', danger: false,
    });
    if (ok) { payBill(b.id); haptic(); afterChange(); toast('Transaksi tercatat'); }
    return;
  }

  const bill = e.target.closest('[data-bill]');
  if (bill) { openBillForm(bill.dataset.bill); return; }

  const cat = e.target.closest('[data-cat]');
  if (cat) { openCategoryForm(cat.dataset.cat); return; }
});

$('#txSearch').addEventListener('input', debounce(e => {
  state.txQuery = e.target.value.trim();
  renderTx(state.month, { filter: state.txFilter, query: state.txQuery, accountId: state.accountId });
}, 170));

$('#txFilters').addEventListener('click', e => {
  const btn = e.target.closest('[data-filter]');
  if (!btn) return;
  state.txFilter = btn.dataset.filter;
  $$('#txFilters button').forEach(x => x.classList.toggle('is-active', x === btn));
  renderTx(state.month, { filter: state.txFilter, query: state.txQuery, accountId: state.accountId });
});

/* ═══════════ shared form helpers ═══════════ */

function categoryOptions(type, selected = '') {
  return categories(type).map(c =>
    `<option value="${esc(c.id)}" ${c.id === selected ? 'selected' : ''}>${esc(c.name)}</option>`
  ).join('');
}

function accountOptions(selected = '', { exclude = '' } = {}) {
  return accounts().filter(a => a.id !== exclude).map(a =>
    `<option value="${esc(a.id)}" ${a.id === selected ? 'selected' : ''}>${esc(a.name)} · ${rpShort(balanceOf(a.id))}</option>`
  ).join('');
}

/* ═══════════ transaction form ═══════════ */

function openTxForm(existing = null) {
  const fallbackAccount = state.accountId || accounts()[0]?.id || '';
  const tx = existing || {
    type: 'expense', amount: '', categoryId: categories('expense')[0]?.id || '',
    note: '', date: state.month === thisMonth() ? todayISO() : `${state.month}-01`,
    accountId: fallbackAccount, toAccountId: accounts()[1]?.id || fallbackAccount,
  };
  const isEdit = !!existing;
  const type = ['income', 'expense', 'transfer'].includes(tx.type) ? tx.type : 'expense';

  openSheet({
    title: isEdit ? 'Edit transaksi' : 'Transaksi baru',
    body: `
      <form id="txForm" novalidate>
        <div class="field">
          <label>Jenis</label>
          <div class="segmented" id="txType">
            <button type="button" data-type="expense" class="${type === 'expense' ? 'is-active expense' : ''}">Keluar</button>
            <button type="button" data-type="income" class="${type === 'income' ? 'is-active income' : ''}">Masuk</button>
            <button type="button" data-type="transfer" class="${type === 'transfer' ? 'is-active' : ''}">Transfer</button>
          </div>
        </div>
        <div class="field amountfield">
          <label for="txAmount">Jumlah</label>
          <input id="txAmount" inputmode="decimal" autocomplete="off" placeholder="0" value="${tx.amount ? esc(String(tx.amount)) : ''}" required>
          <div class="sub">Bisa tulis 150000 atau 1,5jt</div>
        </div>
        <div class="field" id="txFromField">
          <label for="txAccount">${type === 'transfer' ? 'Dari dompet' : 'Dompet'}</label>
          <select id="txAccount">${accountOptions(tx.accountId || fallbackAccount)}</select>
        </div>
        <div class="field" id="txToField">
          <label for="txTo">Ke dompet</label>
          <select id="txTo">${accountOptions(tx.toAccountId, { exclude: tx.accountId || fallbackAccount })}</select>
        </div>
        <div class="field" id="txCatField">
          <label for="txCat">Kategori</label>
          <select id="txCat">${categoryOptions(type === 'income' ? 'income' : 'expense', tx.categoryId)}</select>
        </div>
        <div class="field">
          <label for="txNote">Catatan</label>
          <input id="txNote" maxlength="200" placeholder="Opsional" value="${esc(tx.note || '')}">
        </div>
        <div class="field">
          <label for="txDate">Tanggal</label>
          <input id="txDate" type="date" value="${esc(tx.date || todayISO())}" required>
        </div>
        <div id="txError" class="form-error" hidden></div>
      </form>`,
    footer: `${isEdit ? '<button class="btn danger" id="txDelete">Hapus</button>' : ''}
             <button class="btn" id="txSave">${isEdit ? 'Simpan' : 'Tambah'}</button>`,
    onMount(sheet) {
      const form = $('#txForm', sheet);
      let currentType = type;

      const syncFields = () => {
        $('#txToField', sheet).hidden = currentType !== 'transfer';
        $('#txCatField', sheet).hidden = currentType === 'transfer';
        $('#txFromField label', sheet).textContent = currentType === 'transfer' ? 'Dari dompet' : 'Dompet';
        const from = $('#txAccount', sheet).value;
        $('#txTo', sheet).innerHTML = accountOptions($('#txTo', sheet).value, { exclude: from });
        if (!$('#txTo', sheet).value) $('#txTo', sheet).innerHTML = accountOptions('', { exclude: from });
      };
      syncFields();

      $('#txType', sheet).addEventListener('click', e => {
        const btn = e.target.closest('[data-type]');
        if (!btn) return;
        currentType = btn.dataset.type;
        $$('#txType button', sheet).forEach(x => {
          x.className = x.dataset.type === currentType ? `is-active ${currentType}` : '';
        });
        if (currentType !== 'transfer') {
          const select = $('#txCat', sheet);
          const old = select.value;
          const wanted = currentType === 'income' ? 'income' : 'expense';
          select.innerHTML = categoryOptions(wanted, old);
          if (!select.value) select.innerHTML = categoryOptions(wanted);
        }
        syncFields();
      });

      $('#txAccount', sheet).addEventListener('change', syncFields);

      $('#txSave', sheet).onclick = () => {
        const amount = parseAmount($('#txAmount', sheet).value);
        const date = $('#txDate', sheet).value;
        const err = $('#txError', sheet);
        const showErr = msg => { err.textContent = msg; err.hidden = false; };
        if (!Number.isSafeInteger(amount) || amount < 1) return showErr('Masukkan jumlah yang valid.');
        if (!date) return showErr('Pilih tanggal transaksi.');
        const accountId = $('#txAccount', sheet).value;
        if (!accountId) return showErr('Pilih dompet.');
        if (currentType === 'transfer' && (!$('#txTo', sheet).value || $('#txTo', sheet).value === accountId)) {
          return showErr('Pilih dompet tujuan yang berbeda.');
        }
        const payload = {
          type: currentType, amount, accountId,
          categoryId: currentType === 'transfer' ? null : $('#txCat', sheet).value,
          note: $('#txNote', sheet).value.trim(), date,
          ...(currentType === 'transfer' ? { toAccountId: $('#txTo', sheet).value } : {}),
        };
        if (isEdit) updateTx(tx.id, payload); else addTx(payload);
        closeSheet(); haptic(); afterChange();
        toast(isEdit ? 'Transaksi diperbarui' : 'Transaksi tersimpan');
      };

      if (isEdit) $('#txDelete', sheet).onclick = async () => {
        const ok = await confirmSheet({
          title: 'Hapus transaksi?',
          message: `Transaksi <b>${esc(tx.note || category(tx.categoryId).name)}</b> akan dihapus permanen.`,
        });
        if (ok) { deleteTx(tx.id); closeSheet(); afterChange(); toast('Transaksi dihapus'); }
      };

      setTimeout(() => $('#txAmount', sheet).focus(), 90);
      form.addEventListener('submit', e => { e.preventDefault(); $('#txSave', sheet).click(); });
    },
  });
}

/* ═══════════ transfer shortcut ═══════════ */

function openTransferForm() {
  const list = accounts();
  if (list.length < 2) {
    toast('Butuh minimal dua dompet untuk transfer.', true);
    openAccountForm();
    return;
  }
  openSheet({
    title: 'Transfer antar dompet',
    body: `<form id="trForm">
      <div class="field amountfield"><label for="trAmount">Jumlah</label><input id="trAmount" inputmode="decimal" placeholder="0" required><div class="sub">Tidak dihitung sebagai pengeluaran.</div></div>
      <div class="field"><label for="trFrom">Dari</label><select id="trFrom">${accountOptions(state.accountId || list[0].id)}</select></div>
      <div class="field"><label for="trTo">Ke</label><select id="trTo">${accountOptions(list[1].id, { exclude: state.accountId || list[0].id })}</select></div>
      <div class="field"><label for="trDate">Tanggal</label><input id="trDate" type="date" value="${todayISO()}" required></div>
      <div class="field"><label for="trNote">Catatan</label><input id="trNote" maxlength="200" placeholder="Opsional"></div>
      <div id="trError" class="form-error" hidden></div>
    </form>`,
    footer: '<button class="btn outline" data-close>Batal</button><button class="btn" id="trSave">Transfer</button>',
    onMount(sheet) {
      const sync = () => {
        const from = $('#trFrom', sheet).value;
        const prev = $('#trTo', sheet).value;
        $('#trTo', sheet).innerHTML = accountOptions(prev, { exclude: from });
        if (!$('#trTo', sheet).value) $('#trTo', sheet).innerHTML = accountOptions('', { exclude: from });
      };
      $('#trFrom', sheet).addEventListener('change', sync);
      $('#trSave', sheet).onclick = () => {
        const amount = parseAmount($('#trAmount', sheet).value);
        const err = $('#trError', sheet);
        const from = $('#trFrom', sheet).value;
        const to = $('#trTo', sheet).value;
        if (!Number.isSafeInteger(amount) || amount < 1) { err.textContent = 'Masukkan jumlah yang valid.'; err.hidden = false; return; }
        if (!from || !to || from === to) { err.textContent = 'Pilih dua dompet berbeda.'; err.hidden = false; return; }
        transfer({ amount, fromId: from, toId: to, date: $('#trDate', sheet).value || todayISO(), note: $('#trNote', sheet).value.trim() });
        closeSheet(); haptic(); afterChange(); toast('Transfer tercatat');
      };
      $('#trForm', sheet).addEventListener('submit', e => { e.preventDefault(); $('#trSave', sheet).click(); });
    },
  });
}

/* ═══════════ account form ═══════════ */

function openAccountForm(editId = null) {
  const existing = editId ? data().accounts.find(a => a.id === editId) : null;
  const a = existing || { name: '', kind: 'bank', openingBalance: 0, color: '#4a7c8c' };
  openSheet({
    title: existing ? 'Edit dompet' : 'Dompet baru',
    body: `<form id="acctForm">
      <div class="field"><label for="acctName">Nama</label><input id="acctName" maxlength="40" placeholder="BCA" value="${esc(a.name)}" required></div>
      <div class="field"><label for="acctKind">Jenis</label><select id="acctKind">
        ${ACCOUNT_KINDS.map(k => `<option value="${k}" ${k === a.kind ? 'selected' : ''}>${ACCOUNT_KIND_LABEL[k]}</option>`).join('')}
      </select></div>
      <div class="field amountfield"><label for="acctOpening">Saldo awal</label><input id="acctOpening" inputmode="decimal" placeholder="0" value="${a.openingBalance ? esc(String(a.openingBalance)) : ''}"><div class="sub">Saldo saat mulai memakai Duitku. Boleh minus untuk kartu kredit.</div></div>
      <div class="field"><label>Warna</label><div class="swatches" id="acctColor">
        ${['#4a7c8c','#17795e','#4f7a63','#c2693f','#b4472f','#8a6114','#7c6a9c','#a8547a','#6b7a9c','#7d837e'].map((col, i) =>
          `<button type="button" aria-label="Warna ${i + 1}" title="Warna ${i + 1}" aria-pressed="${col === a.color}" data-color="${col}" class="${col === a.color ? 'is-active' : ''}" style="background:${col}"></button>`).join('')}
      </div></div>
      <div id="acctError" class="form-error" hidden></div>
    </form>`,
    footer: `${existing ? '<button class="btn danger" id="acctDelete">Hapus</button>' : ''}<button class="btn" id="acctSave">Simpan</button>`,
    onMount(sheet) {
      let color = a.color;
      $('#acctColor', sheet).addEventListener('click', e => {
        const btn = e.target.closest('[data-color]');
        if (!btn) return;
        color = btn.dataset.color;
        $$('#acctColor button', sheet).forEach(x => { x.classList.toggle('is-active', x === btn); x.setAttribute('aria-pressed', String(x === btn)); });
      });
      $('#acctSave', sheet).onclick = () => {
        const name = $('#acctName', sheet).value.trim();
        const err = $('#acctError', sheet);
        if (!name) { err.textContent = 'Nama dompet wajib diisi.'; err.hidden = false; return; }
        const raw = $('#acctOpening', sheet).value.trim();
        const opening = raw ? parseAmount(raw) : 0;
        if (raw && !Number.isSafeInteger(opening)) { err.textContent = 'Saldo awal tidak valid.'; err.hidden = false; return; }
        const payload = { name, kind: $('#acctKind', sheet).value, openingBalance: opening, color };
        if (existing) updateAccount(existing.id, payload); else addAccount(payload);
        closeSheet(); afterChange(); toast(existing ? 'Dompet diperbarui' : 'Dompet ditambahkan');
      };
      if (existing) $('#acctDelete', sheet).onclick = async () => {
        const ok = await confirmSheet({ title: 'Hapus dompet?', message: `Dompet <b>${esc(existing.name)}</b> akan dihapus bila tidak punya transaksi.`, danger: true });
        if (!ok) return;
        const res = deleteAccount(existing.id);
        if (!res.ok) { const err = $('#acctError', sheet); err.textContent = res.reason; err.hidden = false; return; }
        closeSheet(); afterChange(); toast('Dompet dihapus');
      };
      $('#acctForm', sheet).addEventListener('submit', e => { e.preventDefault(); $('#acctSave', sheet).click(); });
    },
  });
}

$('#addAccountBtn').addEventListener('click', () => openAccountForm());
$('#addAccountBtn2').addEventListener('click', () => openAccountForm());
$('#transferBtn').addEventListener('click', openTransferForm);

/* ═══════════ budget form ═══════════ */

function openBudgetForm(editId = null) {
  const existing = editId ? budgetOf(state.month).find(b => b.id === editId) : null;
  const selected = existing?.categoryId || categories('expense')[0]?.id || '';
  openSheet({
    title: existing ? 'Edit anggaran' : `Anggaran ${monthLabel(state.month)}`,
    body: `<form id="budgetForm">
      <div class="field"><label for="budgetCat">Kategori</label><select id="budgetCat">${categoryOptions('expense', selected)}</select></div>
      <div class="field amountfield"><label for="budgetAmount">Batas</label><input id="budgetAmount" inputmode="decimal" placeholder="0" value="${existing ? esc(String(existing.amount)) : ''}" required><div class="sub">Isi 0 untuk menghapus anggaran kategori ini.</div></div>
      <div id="budgetError" class="form-error" hidden></div>
    </form>`,
    footer: `${existing ? '<button class="btn danger" id="budgetDelete">Hapus</button>' : ''}<button class="btn" id="budgetSave">Simpan</button>`,
    onMount(sheet) {
      $('#budgetSave', sheet).onclick = () => {
        const raw = $('#budgetAmount', sheet).value.trim();
        const amount = parseAmount(raw);
        const err = $('#budgetError', sheet);
        if (!raw || !Number.isSafeInteger(amount) || amount < 0 || (amount === 0 && !/^0+(?:[.,]0+)?$/.test(raw))) {
          err.textContent = 'Masukkan batas anggaran yang valid. Isi 0 untuk menghapus.'; err.hidden = false; return;
        }
        const catId = $('#budgetCat', sheet).value;
        if (!catId) { err.textContent = 'Pilih kategori.'; err.hidden = false; return; }
        setBudget(state.month, catId, amount);
        closeSheet(); afterChange(); toast(amount ? 'Anggaran disimpan' : 'Anggaran dihapus');
      };
      if (existing) $('#budgetDelete', sheet).onclick = async () => {
        const ok = await confirmSheet({
          title: 'Hapus anggaran?',
          message: `Anggaran ${esc(category(existing.categoryId).name)} bulan ini akan dihapus.`,
        });
        if (ok) { setBudget(state.month, existing.categoryId, 0); closeSheet(); afterChange(); toast('Anggaran dihapus'); }
      };
      $('#budgetForm', sheet).addEventListener('submit', e => { e.preventDefault(); $('#budgetSave', sheet).click(); });
    },
  });
}

$('#addBudgetBtn').addEventListener('click', () => openBudgetForm());
$('#copyBudgetBtn').addEventListener('click', async () => {
  const from = shiftMonth(state.month, -1);
  if (budgetOf(from).length && budgetOf(state.month).length) {
    const ok = await confirmSheet({ title: 'Ganti anggaran bulan ini?', message: 'Anggaran yang sudah diatur akan diganti dengan anggaran bulan sebelumnya.', confirmText: 'Ganti anggaran', danger: false });
    if (!ok) return;
  }
  const n = copyBudgetsFrom(from, state.month);
  afterChange();
  toast(n ? `${n} anggaran disalin dari bulan lalu` : 'Bulan lalu belum punya anggaran', !n);
});

/* ═══════════ bill form ═══════════ */

function openBillForm(editId = null) {
  const existing = editId ? data().bills.find(b => b.id === editId) : null;
  const b = existing || { name: '', amount: '', categoryId: 'c_tagihan', dueDay: 1, frequency: 'monthly', type: 'expense', auto: false, accountId: accounts()[0]?.id };
  const dueDate = existing ? nextDue(existing) : todayISO();
  openSheet({
    title: existing ? 'Edit tagihan' : 'Tagihan berulang',
    body: `<form id="billForm">
      <div class="field"><label for="billName">Nama</label><input id="billName" maxlength="60" placeholder="Internet rumah" value="${esc(b.name)}" required></div>
      <div class="field amountfield"><label for="billAmount">Jumlah</label><input id="billAmount" inputmode="decimal" placeholder="0" value="${b.amount ? esc(String(b.amount)) : ''}" required></div>
      <div class="field"><label>Jenis</label><div class="segmented" id="billType">
        <button type="button" data-type="expense" class="${b.type !== 'income' ? 'is-active expense' : ''}">Pengeluaran</button>
        <button type="button" data-type="income" class="${b.type === 'income' ? 'is-active income' : ''}">Pemasukan</button>
      </div></div>
      <div class="field"><label for="billCat">Kategori</label><select id="billCat">${categoryOptions(b.type === 'income' ? 'income' : 'expense', b.categoryId)}</select></div>
      <div class="field"><label for="billAccount">Dompet</label><select id="billAccount">${accountOptions(b.accountId)}</select></div>
      <div style="display:flex;gap:10px">
        <div class="field" style="flex:1;min-width:0"><label for="billDate">Jatuh tempo</label><input id="billDate" type="date" value="${esc(dueDate)}" required></div>
        <div class="field" style="flex:1"><label for="billFreq">Frekuensi</label><select id="billFreq"><option value="monthly" ${b.frequency === 'monthly' ? 'selected' : ''}>Bulanan</option><option value="weekly" ${b.frequency === 'weekly' ? 'selected' : ''}>Mingguan</option><option value="yearly" ${b.frequency === 'yearly' ? 'selected' : ''}>Tahunan</option></select></div>
      </div>
      <div class="field checkline">
        <input id="billAuto" type="checkbox" ${b.auto ? 'checked' : ''}>
        <label for="billAuto">Catat otomatis saat jatuh tempo</label>
      </div>
      <div id="billError" class="form-error" hidden></div>
    </form>`,
    footer: `${existing ? '<button class="btn danger" id="billDelete">Hapus</button>' : ''}<button class="btn" id="billSave">Simpan</button>`,
    onMount(sheet) {
      let type = b.type === 'income' ? 'income' : 'expense';
      $('#billType', sheet).addEventListener('click', e => {
        const btn = e.target.closest('[data-type]');
        if (!btn) return;
        type = btn.dataset.type;
        $$('#billType button', sheet).forEach(x => x.className = x.dataset.type === type ? `is-active ${type}` : '');
        $('#billCat', sheet).innerHTML = categoryOptions(type, '');
      });
      $('#billSave', sheet).onclick = () => {
        const name = $('#billName', sheet).value.trim();
        const amount = parseAmount($('#billAmount', sheet).value);
        const dueDate = $('#billDate', sheet).value;
        const err = $('#billError', sheet);
        if (!name || !Number.isSafeInteger(amount) || amount <= 0 || !dueDate) {
          err.textContent = 'Isi nama, jumlah, dan tanggal jatuh tempo.';
          err.hidden = false;
          return;
        }
        const payload = {
          name, amount, type, auto: $('#billAuto', sheet).checked,
          categoryId: $('#billCat', sheet).value,
          accountId: $('#billAccount', sheet).value,
          dueDay: Number(dueDate.slice(8, 10)),
          dueDate, nextDueDate: dueDate,
          frequency: $('#billFreq', sheet).value,
        };
        if (existing) updateBill(existing.id, payload); else addBill(payload);
        closeSheet(); afterChange(); toast(existing ? 'Tagihan diperbarui' : 'Tagihan ditambahkan');
      };
      if (existing) $('#billDelete', sheet).onclick = async () => {
        const ok = await confirmSheet({ title: 'Hapus tagihan?', message: `Tagihan <b>${esc(existing.name)}</b> tidak akan muncul lagi.` });
        if (ok) { deleteBill(existing.id); closeSheet(); afterChange(); toast('Tagihan dihapus'); }
      };
      $('#billForm', sheet).addEventListener('submit', e => { e.preventDefault(); $('#billSave', sheet).click(); });
    },
  });
}

$('#addBillBtn').addEventListener('click', () => openBillForm());

/* ═══════════ debt form ═══════════ */

function openDebtForm(editId = null) {
  const existing = editId ? data().debts.find(d => d.id === editId) : null;
  const d = existing || { kind: 'debt', name: '', amount: '', paid: 0, dueDate: '', note: '' };
  const rem = existing ? remainingOf(existing) : 0;

  openSheet({
    title: existing ? 'Utang / piutang' : 'Catat utang / piutang',
    body: `<form id="debtForm">
      <div class="field"><label>Jenis</label><div class="segmented" id="debtKind">
        <button type="button" data-kind="debt" class="${d.kind !== 'receivable' ? 'is-active expense' : ''}">Gua utang</button>
        <button type="button" data-kind="receivable" class="${d.kind === 'receivable' ? 'is-active income' : ''}">Gua piutang</button>
      </div></div>
      <div class="field"><label for="debtName">Nama</label><input id="debtName" maxlength="60" placeholder="Budi" value="${esc(d.name)}" required></div>
      <div class="field amountfield"><label for="debtAmount">Jumlah total</label><input id="debtAmount" inputmode="decimal" placeholder="0" value="${d.amount ? esc(String(d.amount)) : ''}" required></div>
      <div class="field amountfield"><label for="debtPaid">Sudah dibayar</label><input id="debtPaid" inputmode="decimal" placeholder="0" value="${d.paid ? esc(String(d.paid)) : ''}"><div class="sub">${existing ? `Sisa saat ini ${rp(rem)}.` : 'Kosongkan bila belum ada pembayaran.'}</div></div>
      <div class="field"><label for="debtDue">Tenggat</label><input id="debtDue" type="date" value="${esc(d.dueDate || '')}"><div class="sub">Opsional.</div></div>
      <div class="field"><label for="debtNote">Catatan</label><input id="debtNote" maxlength="200" placeholder="Opsional" value="${esc(d.note || '')}"></div>
      <div id="debtError" class="form-error" hidden></div>
    </form>`,
    footer: `${existing ? '<button class="btn danger" id="debtDelete">Hapus</button>' : ''}
             ${existing && rem > 0 ? '<button class="btn outline" id="debtPay">Catat bayar</button>' : ''}
             <button class="btn" id="debtSave">Simpan</button>`,
    onMount(sheet) {
      let kind = d.kind === 'receivable' ? 'receivable' : 'debt';
      $('#debtKind', sheet).addEventListener('click', e => {
        const btn = e.target.closest('[data-kind]');
        if (!btn) return;
        kind = btn.dataset.kind;
        $$('#debtKind button', sheet).forEach(x => x.className = x.dataset.kind === kind ? `is-active ${kind === 'receivable' ? 'income' : 'expense'}` : '');
      });
      $('#debtSave', sheet).onclick = () => {
        const name = $('#debtName', sheet).value.trim();
        const amount = parseAmount($('#debtAmount', sheet).value);
        const paidRaw = $('#debtPaid', sheet).value.trim();
        const paid = paidRaw ? parseAmount(paidRaw) : 0;
        const err = $('#debtError', sheet);
        if (!name) { err.textContent = 'Nama wajib diisi.'; err.hidden = false; return; }
        if (!Number.isSafeInteger(amount) || amount < 1) { err.textContent = 'Jumlah total tidak valid.'; err.hidden = false; return; }
        if (!Number.isSafeInteger(paid) || paid < 0 || paid > amount) { err.textContent = 'Jumlah dibayar harus antara 0 dan total.'; err.hidden = false; return; }
        const payload = { kind, name, amount, paid, dueDate: $('#debtDue', sheet).value, note: $('#debtNote', sheet).value.trim() };
        if (existing) updateDebt(existing.id, payload); else addDebt(payload);
        closeSheet(); afterChange(); toast(existing ? 'Catatan diperbarui' : 'Utang dicatat');
      };
      if (existing && rem > 0) $('#debtPay', sheet).onclick = () => { closeSheet(); openDebtPay(existing.id); };
      if (existing) $('#debtDelete', sheet).onclick = async () => {
        const ok = await confirmSheet({ title: 'Hapus catatan?', message: `Catatan <b>${esc(existing.name)}</b> akan dihapus. Transaksi yang sudah tercatat tidak ikut terhapus.` });
        if (ok) { deleteDebt(existing.id); closeSheet(); afterChange(); toast('Catatan dihapus'); }
      };
      $('#debtForm', sheet).addEventListener('submit', e => { e.preventDefault(); $('#debtSave', sheet).click(); });
    },
  });
}

function openDebtPay(id) {
  const d = debts(true).find(x => x.id === id);
  if (!d) return;
  const rem = remainingOf(d);
  const isDebt = d.kind === 'debt';
  openSheet({
    title: isDebt ? 'Bayar utang' : 'Terima piutang',
    body: `<form id="payForm">
      <p class="hint">Sisa <b>${rp(rem)}</b> untuk <b>${esc(d.name)}</b>. Nominal ini akan tercatat sebagai ${isDebt ? 'pengeluaran' : 'pemasukan'} di dompet yang dipilih.</p>
      <div class="field amountfield"><label for="payAmount">Jumlah</label><input id="payAmount" inputmode="decimal" value="${rem}" required></div>
      <div class="field"><label for="payAccount">Dompet</label><select id="payAccount">${accountOptions(accounts()[0]?.id)}</select></div>
      <div class="field"><label for="payDate">Tanggal</label><input id="payDate" type="date" value="${todayISO()}" required></div>
      <div id="payError" class="form-error" hidden></div>
    </form>`,
    footer: '<button class="btn outline" data-close>Batal</button><button class="btn" id="paySave">Catat</button>',
    onMount(sheet) {
      $('#paySave', sheet).onclick = () => {
        const amount = parseAmount($('#payAmount', sheet).value);
        const err = $('#payError', sheet);
        if (!Number.isSafeInteger(amount) || amount < 1) { err.textContent = 'Masukkan jumlah yang valid.'; err.hidden = false; return; }
        if (amount > rem) { err.textContent = `Maksimal ${rp(rem)}.`; err.hidden = false; return; }
        payDebt(d.id, { amount, accountId: $('#payAccount', sheet).value, date: $('#payDate', sheet).value || todayISO() });
        closeSheet(); haptic(); afterChange();
        toast(isDebt ? 'Pembayaran tercatat' : 'Penerimaan tercatat');
      };
      $('#payForm', sheet).addEventListener('submit', e => { e.preventDefault(); $('#paySave', sheet).click(); });
    },
  });
}

$('#addDebtBtn').addEventListener('click', () => openDebtForm());

/* ═══════════ categories form ═══════════ */

const ICON_NAMES = { utensils:'Makanan', car:'Transportasi', bag:'Belanja', receipt:'Tagihan', home:'Rumah', heart:'Kesehatan', film:'Hiburan', video:'Produksi', box:'Barang', briefcase:'Pekerjaan', handshake:'Klien', tag:'Penjualan', coffee:'Kopi', book:'Pendidikan', plane:'Perjalanan', gift:'Hadiah', dumbbell:'Olahraga', wifi:'Internet', bolt:'Listrik', shield:'Asuransi', wallet:'Dompet', card:'Kartu', landmark:'Bank', phone:'Ponsel', users:'Orang', coins:'Uang', chart:'Grafik', clock:'Waktu' };
const COLOR_NAMES = ['Terakota','Merah','Oker','Zaitun','Hijau','Teal','Biru laut','Biru','Ungu','Mawar','Abu-abu'];
const PALETTE = ['#c2693f','#b4472f','#8a6114','#4f7a63','#17795e','#2b6b6b','#4a7c8c','#6b7a9c','#7c6a9c','#a8547a','#7d837e'];

function openCategoryForm(editId = null) {
  const existing = editId ? data().categories.find(c => c.id === editId) : null;
  const c = existing || { name: '', icon: 'box', color: '#7d837e', type: 'expense' };

  openSheet({
    title: existing ? 'Edit kategori' : 'Kategori baru',
    body: `<form id="catForm">
      <div class="field"><label for="catName">Nama</label><input id="catName" maxlength="40" placeholder="Kopi" value="${esc(c.name)}" required></div>
      <div class="field">
        <label>Ikon</label>
        <div class="iconpick" id="catIcon">
          ${ICON_KEYS.map(k => `<button type="button" data-icon="${k}" aria-label="${ICON_NAMES[k] || k}" title="${ICON_NAMES[k] || k}" aria-pressed="${k === c.icon}" class="${k === c.icon ? 'is-active' : ''}">${icon(k, 17)}</button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label>Warna</label>
        <div class="swatches" id="catColor">
          ${PALETTE.map((col, i) => `<button type="button" aria-label="${COLOR_NAMES[i]}" title="${COLOR_NAMES[i]}" aria-pressed="${col === c.color}" data-color="${col}" class="${col === c.color ? 'is-active' : ''}" style="background:${col}"></button>`).join('')}
        </div>
      </div>
      <div class="field"><label>Jenis</label><div class="segmented" id="catType"><button type="button" data-type="expense" class="${c.type === 'expense' ? 'is-active expense' : ''}">Pengeluaran</button><button type="button" data-type="income" class="${c.type === 'income' ? 'is-active income' : ''}">Pemasukan</button></div></div>
      <div id="catError" class="form-error" hidden></div>
    </form>`,
    footer: `${existing ? '<button class="btn danger" id="catDelete">Hapus</button>' : ''}<button class="btn" id="catSave">Simpan</button>`,
    onMount(sheet) {
      let type = c.type, chosenIcon = c.icon, chosenColor = c.color;

      $('#catIcon', sheet).addEventListener('click', e => {
        const btn = e.target.closest('[data-icon]');
        if (!btn) return;
        chosenIcon = btn.dataset.icon;
        $$('#catIcon button', sheet).forEach(x => { x.classList.toggle('is-active', x === btn); x.setAttribute('aria-pressed', String(x === btn)); });
      });
      $('#catColor', sheet).addEventListener('click', e => {
        const btn = e.target.closest('[data-color]');
        if (!btn) return;
        chosenColor = btn.dataset.color;
        $$('#catColor button', sheet).forEach(x => { x.classList.toggle('is-active', x === btn); x.setAttribute('aria-pressed', String(x === btn)); });
      });
      $('#catType', sheet).addEventListener('click', e => {
        const btn = e.target.closest('[data-type]');
        if (!btn) return;
        type = btn.dataset.type;
        $$('#catType button', sheet).forEach(x => x.className = x.dataset.type === type ? `is-active ${type}` : '');
      });

      $('#catSave', sheet).onclick = () => {
        const name = $('#catName', sheet).value.trim();
        if (!name) { const err = $('#catError', sheet); err.textContent = 'Nama kategori wajib diisi.'; err.hidden = false; return; }
        const payload = { name, icon: chosenIcon, color: chosenColor, type };
        if (existing) updateCategory(existing.id, payload); else addCategory(payload);
        closeSheet(); afterChange(); toast(existing ? 'Kategori diperbarui' : 'Kategori ditambahkan');
      };

      if (existing) $('#catDelete', sheet).onclick = async () => {
        const result = deleteCategory(existing.id);
        if (!result.ok) { toast(result.reason, true); return; }
        closeSheet(); afterChange(); toast('Kategori dihapus');
      };

      $('#catForm', sheet).addEventListener('submit', e => { e.preventDefault(); $('#catSave', sheet).click(); });
    },
  });
}

$('#addCatBtn').addEventListener('click', () => openCategoryForm());

/* ═══════════ CSV import (bank / e-wallet statements) ═══════════ */

function splitCsvLine(line) {
  const out = [];
  let cur = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === ';') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map(s => s.trim().replace(/^'/, ''));
}

function parseCsv(text) {
  const lines = String(text).replace(/^\ufeff/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return [];
  const head = splitCsvLine(lines[0]).map(h => h.toLowerCase());
  const find = (...names) => head.findIndex(h => names.some(n => h.includes(n)));
  const iDate = find('tanggal', 'date', 'waktu', 'time');
  const iAmount = find('jumlah', 'amount', 'nominal', 'nilai');
  const iDebit = find('debit', 'keluar', 'pengeluaran');
  const iCredit = find('kredit', 'credit', 'masuk', 'pemasukan');
  const iType = find('jenis', 'type', 'tipe');
  const iNote = find('catatan', 'note', 'keterangan', 'deskripsi', 'description', 'memo');
  const iCat = find('kategori', 'category');

  const rows = [];
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line);
    const pick = i => (i >= 0 ? cells[i] || '' : '');
    const rawDate = pick(iDate);
    const m = rawDate.match(/(\d{4})-(\d{2})-(\d{2})/) || rawDate.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    let date = '';
    if (m) {
      date = m[1].length === 4
        ? `${m[1]}-${m[2]}-${m[3]}`
        : `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    let amount = parseAmount(pick(iAmount));
    let type = /masuk|income|credit|kredit|in\b/i.test(pick(iType)) ? 'income' : 'expense';
    const debit = parseAmount(pick(iDebit));
    const credit = parseAmount(pick(iCredit));
    if (!amount && (debit || credit)) {
      amount = debit || credit;
      type = credit ? 'income' : 'expense';
    }
    if (!date || !amount) continue;
    const catName = pick(iCat);
    const cat = categories(type).find(c => c.name.toLowerCase() === catName.toLowerCase());
    rows.push({
      date, amount, type,
      categoryId: cat?.id || (type === 'income' ? 'c_masuk' : 'c_lain'),
      note: pick(iNote).slice(0, 200),
    });
  }
  return rows;
}

$('#importCsvBtn').addEventListener('click', () => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.csv,text/csv';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    let rows = [];
    try { rows = parseCsv(await file.text()); }
    catch { toast('Berkas tidak bisa dibaca', true); return; }
    if (!rows.length) {
      toast('Tidak ada baris valid. Perlu kolom tanggal dan jumlah.', true);
      return;
    }
    const target = state.accountId || accounts()[0]?.id;
    openSheet({
      title: 'Impor mutasi',
      body: `<p class="hint">Ditemukan <b>${rows.length} baris</b>. Semua akan masuk ke dompet <b>${esc(account(target).name)}</b>. Baris tanpa tanggal atau jumlah dilewati.</p>
        <div class="import-preview">${rows.slice(0, 6).map(r =>
          `<div class="ip-row"><span>${esc(fmtDate(r.date))}</span><b class="${r.type === 'income' ? 'pos' : 'neg'}">${r.type === 'income' ? '+' : '−'}${rpShort(r.amount)}</b><small>${esc(r.note || category(r.categoryId).name)}</small></div>`).join('')}
          ${rows.length > 6 ? `<div class="ip-more">+${rows.length - 6} baris lain</div>` : ''}
        </div>
        <div class="field"><label for="importAccount">Dompet tujuan</label><select id="importAccount">${accountOptions(target)}</select></div>`,
      footer: '<button class="btn outline" data-close>Batal</button><button class="btn" id="importSave">Impor</button>',
      onMount(sheet) {
        $('#importSave', sheet).onclick = () => {
          const accountId = $('#importAccount', sheet).value;
          for (const r of rows) addTx({ ...r, accountId });
          save(true); closeSheet(); afterChange();
          toast(`${rows.length} transaksi diimpor`);
        };
      },
    });
  };
  input.click();
});

/* ═══════════ Sheets connection ═══════════ */

function openConnection() {
  const s = data().settings;
  openSheet({
    title: 'Google Sheets',
    body: `<p class="conn">Buat spreadsheet kosong → <b>Extensions → Apps Script</b> → tempel kode di bawah → <b>Deploy → New deployment → Web app</b>, akses <b>Anyone</b> → salin URL <code>/exec</code> ke sini.</p>
      <p class="hint" style="margin-bottom:16px">URL Web App bersifat pribadi: siapa pun yang memilikinya bisa membaca atau mengganti cadangan. Pengiriman ke Sheets mengganti isi tab cadangan, bukan menggabungkan data perangkat lain.</p>
      <form id="connForm">
        <div class="field"><label for="sheetsUrl">URL Web App</label><input id="sheetsUrl" type="url" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(s.sheetsUrl || '')}"></div>
        <div class="field"><label for="sheetLink">URL Spreadsheet</label><input id="sheetLink" type="url" placeholder="https://docs.google.com/spreadsheets/d/…" value="${esc(s.sheetsId || '')}"><div class="sub">Opsional, untuk tombol buka spreadsheet.</div></div>
        <div class="field">
          <label>Apps Script</label>
          <textarea id="scriptCode" readonly rows="6" style="font-family:ui-monospace,monospace;font-size:10px;line-height:1.4">${esc(APPS_SCRIPT)}</textarea>
          <button type="button" class="btn outline full" id="copyScript" style="margin-top:8px">Salin kode</button>
        </div>
        <div class="field checkline">
          <input id="autoSync" type="checkbox" ${s.autoSync !== false ? 'checked' : ''}>
          <label for="autoSync">Cadangkan otomatis setelah perubahan dan tiap 5 menit</label>
        </div>
        <div id="connError" class="form-error" hidden></div>
      </form>`,
    footer: `<button class="btn outline" id="testConn">Tes</button><button class="btn" id="saveConn">Simpan</button>`,
    onMount(sheet) {
      $('#copyScript', sheet).onclick = async () => {
        try { await navigator.clipboard.writeText(APPS_SCRIPT); toast('Kode disalin'); }
        catch { $('#scriptCode', sheet).select(); toast('Pilih lalu salin manual'); }
      };
      $('#saveConn', sheet).onclick = () => {
        const url = $('#sheetsUrl', sheet).value.trim();
        const err = $('#connError', sheet);
        if (url && !/^https:\/\/script\.google\.com\/macros\/s\//.test(url) && !/^https:\/\/script\.googleusercontent\.com\//.test(url)) {
          err.textContent = 'URL tidak terlihat seperti Web App Apps Script.';
          err.hidden = false;
          return;
        }
        data().settings.sheetsUrl = url;
        data().settings.autoSync = $('#autoSync', sheet).checked;
        data().settings.sheetsId = $('#sheetLink', sheet).value.trim();
        save(true); scheduleAutoSync(); closeSheet(); render();
        toast(url ? 'Koneksi disimpan' : 'Koneksi dihapus');
      };
      $('#testConn', sheet).onclick = async () => {
        const url = $('#sheetsUrl', sheet).value.trim();
        if (!url) { toast('Isi URL Web App dulu', true); return; }
        renderSyncState('busy');
        const btn = $('#testConn', sheet);
        btn.disabled = true;
        try {
          const result = await testConnection(url);
          renderSyncState('idle');
          toast(`Koneksi OK · ${result.transactions} transaksi di Sheets`);
        } catch (err) {
          renderSyncState('err');
          toast('Gagal: ' + err.message, true);
        } finally { btn.disabled = false; }
      };
    },
  });
}

$('#openConnBtn').addEventListener('click', openConnection);

$('#openSheetsBtn').addEventListener('click', () => {
  const url = String(data().settings.sheetsId || '');
  if (/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]+(?:[/?#]|$)/.test(url)) {
    window.open(url, '_blank', 'noopener,noreferrer');
  } else toast('Isi URL spreadsheet di pengaturan koneksi.', true);
});

$('#pullSheetsBtn').addEventListener('click', async () => {
  const ok = await confirmSheet({
    title: 'Pulihkan dari Sheets?',
    message: 'Transaksi, anggaran, dan tagihan di perangkat ini akan diganti dengan cadangan Google Sheets. Unduh cadangan JSON terlebih dahulu bila diperlukan.',
    confirmText: 'Pulihkan', danger: false,
  });
  if (!ok) return;
  const btn = $('#pullSheetsBtn');
  btn.disabled = true;
  try {
    await pullAll();
    save(true); render(); renderSyncState('ok');
    toast('Cadangan Sheets dipulihkan');
  } catch (err) { toast('Pemulihan gagal: ' + err.message, true); renderSyncState('err'); }
  finally { btn.disabled = false; }
});

$('#syncBtn').addEventListener('click', async () => {
  if (!isConnected()) { openConnection(); return; }
  renderSyncState('busy');
  const ok = await syncNow();
  render();
  renderSyncState(ok ? 'ok' : 'err');
});

$('#syncTopBtn').addEventListener('click', async () => {
  if (!isConnected()) { openConnection(); return; }
  renderSyncState('busy');
  const ok = await syncNow();
  render();
  renderSyncState(ok ? 'ok' : 'err');
  toast(ok ? 'Tersinkron' : 'Sinkron gagal', !ok);
});

/* ═══════════ data tools ═══════════ */

$('#exportCsvBtn').addEventListener('click', () => {
  const n = exportCsv();
  toast(`${n} transaksi diekspor`);
});

$('#backupBtn').addEventListener('click', () => {
  const blob = new Blob([exportJSON()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `duitku-${todayISO()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Cadangan diunduh');
});

$('#restoreBtn').addEventListener('click', () => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.transactions)) {
        toast('Berkas bukan cadangan Duitku', true);
        return;
      }
      const ok = await confirmSheet({
        title: 'Pulihkan data?',
        message: 'Seluruh data saat ini akan diganti dengan isi berkas cadangan.',
        confirmText: 'Pulihkan', danger: false,
      });
      if (!ok) return;
      replaceAll(parsed);
      load(); render();
      toast('Data dipulihkan');
    } catch {
      toast('Gagal membaca berkas', true);
    }
  };
  input.click();
});

/* ═══════════ keyboard / lifecycle ═══════════ */

document.addEventListener('click', e => {
  if (e.target.closest('[data-close]')) closeSheet();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
window.addEventListener('online', () => { if (isConnected()) syncNow({ silent: true }); });
window.addEventListener('storage', () => { load(); render(); });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
