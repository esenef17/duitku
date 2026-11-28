/* ═══════════════════════════════════════════════════════════════
   app.js — application wiring and interaction layer
   ═══════════════════════════════════════════════════════════════ */

import {
  $, $$, rp, parseAmount, uid, todayISO, thisMonth, shiftMonth,
  monthLabel, fmtDate, esc, debounce, haptic, toast,
  openSheet, closeSheet, confirmSheet,
} from './ui.js';
import {
  load, save, data, addTx, updateTx, deleteTx, getTx, categories,
  addCategory, updateCategory, deleteCategory, setBudget, budgetOf,
  copyBudgetsFrom, addBill, updateBill, deleteBill, payBill, category,
} from './store.js';
import {
  renderHome, renderTx, renderBudget, renderBills, renderMore,
  renderMonthLabel, renderSyncState,
} from './views.js';
import {
  isConnected, syncNow, pullAll, exportCsv, APPS_SCRIPT,
  scheduleAutoSync, debouncedPush,
} from './sheets.js';

const state = {
  month: thisMonth(),
  view: 'home',
  txFilter: 'all',
  txQuery: '',
};

/* ═══════════ boot ═══════════ */

load();

function render() {
  renderMonthLabel(state.month);
  renderHome(state.month);
  renderTx(state.month, { filter: state.txFilter, query: state.txQuery });
  renderBudget(state.month);
  renderBills();
  renderMore();
  renderSyncState(isConnected() ? 'ok' : 'idle');
  scheduleAutoSync();
}

function navigate(view) {
  state.view = view;
  $$('.view').forEach(el => el.classList.toggle('is-active', el.dataset.view === view));
  $$('.tab').forEach(el => el.classList.toggle('is-active', el.dataset.goto === view));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
}

function afterChange({ sync = true } = {}) {
  save();
  render();
  if (sync) debouncedPush();
}

render();
// Keep the primary action direct as well as delegated for touch/PWA shells.
$('#fabAdd').addEventListener('click', () => openTxForm());

/* ═══════════ navigation + month ═══════════ */

document.addEventListener('click', async e => {
  const goto = e.target.closest('[data-goto]');
  if (goto) { navigate(goto.dataset.goto); return; }

  if (e.target.closest('#prevMonth')) {
    state.month = shiftMonth(state.month, -1); render(); return;
  }
  if (e.target.closest('#nextMonth')) {
    state.month = shiftMonth(state.month, 1); render(); return;
  }
  if (e.target.closest('#fabAdd')) { openTxForm(); return; }

  const tx = e.target.closest('[data-tx]');
  if (tx) { openTxForm(getTx(tx.dataset.tx)); return; }

  const budget = e.target.closest('[data-budget]');
  if (budget) { openBudgetForm(budget.dataset.budget); return; }

  const bill = e.target.closest('[data-bill]');
  const pay = e.target.closest('[data-pay]');
  if (pay) {
    e.stopPropagation();
    const b = data().bills.find(x => x.id === pay.dataset.pay);
    if (!b || pay.classList.contains('done')) return;
    const ok = await confirmSheet({
      title: 'Tandai tagihan lunas?',
      message: `Ini akan membuat pengeluaran <b>${esc(b.name)}</b> sebesar <b>${rp(b.amount)}</b> hari ini.`,
      confirmText: 'Bayar & catat', danger: false,
    });
    if (ok) { payBill(b.id); haptic(); afterChange(); toast('Tagihan dicatat sebagai pengeluaran'); }
    return;
  }
  if (bill) { openBillForm(bill.dataset.bill); return; }

  const cat = e.target.closest('[data-cat]');
  if (cat) { openCategoryForm(cat.dataset.cat); return; }
});

$('#txSearch').addEventListener('input', debounce(e => {
  state.txQuery = e.target.value.trim();
  renderTx(state.month, { filter: state.txFilter, query: state.txQuery });
}, 170));

$('#txFilters').addEventListener('click', e => {
  const btn = e.target.closest('[data-filter]');
  if (!btn) return;
  state.txFilter = btn.dataset.filter;
  $$('#txFilters .chip').forEach(x => x.classList.toggle('is-active', x === btn));
  renderTx(state.month, { filter: state.txFilter, query: state.txQuery });
});

/* ═══════════ transaction form ═══════════ */

function categoryOptions(type, selected = '') {
  return categories(type).map(c =>
    `<option value="${esc(c.id)}" ${c.id === selected ? 'selected' : ''}>${esc(c.emoji)} ${esc(c.name)}</option>`
  ).join('');
}

function openTxForm(existing = null) {
  const tx = existing || { type: 'expense', amount: '', categoryId: 'c_makan', note: '', date: todayISO() };
  const isEdit = !!existing;
  const type = tx.type === 'income' ? 'income' : 'expense';
  const cats = categoryOptions(type, tx.categoryId);
  openSheet({
    title: isEdit ? 'Edit transaksi' : 'Tambah transaksi',
    body: `
      <form id="txForm" novalidate>
        <div class="field">
          <label>Jenis</label>
          <div class="segmented" id="txType">
            <button type="button" data-type="expense" class="${type === 'expense' ? 'is-active out' : ''}">− Pengeluaran</button>
            <button type="button" data-type="income" class="${type === 'income' ? 'is-active in' : ''}">+ Pemasukan</button>
          </div>
        </div>
        <div class="field amountfield">
          <label>Jumlah</label>
          <input id="txAmount" inputmode="decimal" autocomplete="off" placeholder="0" value="${tx.amount ? esc(String(tx.amount)) : ''}" required>
          <div class="sub">Contoh: 150000 atau 1,5jt</div>
        </div>
        <div class="field">
          <label for="txCat">Kategori</label>
          <select id="txCat">${cats}</select>
        </div>
        <div class="field">
          <label for="txNote">Catatan</label>
          <input id="txNote" maxlength="200" placeholder="Misalnya: makan siang kantor" value="${esc(tx.note || '')}">
        </div>
        <div class="field">
          <label for="txDate">Tanggal</label>
          <input id="txDate" type="date" value="${esc(tx.date || todayISO())}" required>
        </div>
        <div id="txError" class="hint" style="padding:0;color:var(--out);display:none"></div>
      </form>`,
    footer: `${isEdit ? '<button class="btn btn-danger" id="txDelete">Hapus</button>' : ''}
             <button class="btn" id="txSave">${isEdit ? 'Simpan perubahan' : 'Simpan transaksi'}</button>`,
    onMount(sheet) {
      const form = $('#txForm', sheet);
      const typeEl = $('#txType', sheet);
      let currentType = type;
      typeEl.addEventListener('click', e => {
        const btn = e.target.closest('[data-type]');
        if (!btn) return;
        currentType = btn.dataset.type;
        $$('#txType button', sheet).forEach(x => {
          x.className = x.dataset.type === currentType ? `is-active ${currentType === 'income' ? 'in' : 'out'}` : '';
        });
        const select = $('#txCat', sheet);
        const old = select.value;
        select.innerHTML = categoryOptions(currentType, old);
        if (!select.value) select.innerHTML = categoryOptions(currentType);
      });

      $('#txSave', sheet).onclick = () => {
        const amount = parseAmount($('#txAmount', sheet).value);
        const date = $('#txDate', sheet).value;
        const err = $('#txError', sheet);
        if (!amount || amount < 1) { err.textContent = 'Masukkan jumlah yang valid.'; err.style.display = 'block'; return; }
        if (!date) { err.textContent = 'Pilih tanggal transaksi.'; err.style.display = 'block'; return; }
        const payload = {
          type: currentType, amount, categoryId: $('#txCat', sheet).value,
          note: $('#txNote', sheet).value.trim(), date,
        };
        if (isEdit) updateTx(tx.id, payload); else addTx(payload);
        closeSheet(); haptic(); afterChange(); toast(isEdit ? 'Transaksi diperbarui' : 'Transaksi tersimpan');
      };
      if (isEdit) $('#txDelete', sheet).onclick = async () => {
        const ok = await confirmSheet({ title: 'Hapus transaksi?', message: `Transaksi <b>${esc(tx.note || category(tx.categoryId).name)}</b> akan dihapus permanen.` });
        if (ok) { deleteTx(tx.id); closeSheet(); afterChange(); toast('Transaksi dihapus'); }
      };
      setTimeout(() => $('#txAmount', sheet).focus(), 80);
      form.addEventListener('submit', e => { e.preventDefault(); $('#txSave', sheet).click(); });
    },
  });
}

/* ═══════════ budget form ═══════════ */

function openBudgetForm(editId = null) {
  const existing = editId ? budgetOf(state.month).find(b => b.id === editId) : null;
  const selected = existing?.categoryId || categories('expense')[0]?.id || '';
  openSheet({
    title: existing ? 'Edit anggaran' : `Atur anggaran · ${monthLabel(state.month)}`,
    body: `<form id="budgetForm">
      <div class="field"><label for="budgetCat">Kategori</label><select id="budgetCat">${categoryOptions('expense', selected)}</select></div>
      <div class="field amountfield"><label for="budgetAmount">Batas anggaran</label><input id="budgetAmount" inputmode="decimal" placeholder="0" value="${existing ? esc(String(existing.amount)) : ''}" required><div class="sub">Masukkan 0 untuk menghapus anggaran kategori.</div></div>
      <div id="budgetError" class="hint" style="padding:0;color:var(--out);display:none"></div>
    </form>`,
    footer: `${existing ? '<button class="btn btn-danger" id="budgetDelete">Hapus</button>' : ''}<button class="btn" id="budgetSave">Simpan anggaran</button>`,
    onMount(sheet) {
      $('#budgetSave', sheet).onclick = () => {
        const amount = parseAmount($('#budgetAmount', sheet).value);
        const catId = $('#budgetCat', sheet).value;
        if (!catId) { $('#budgetError', sheet).textContent = 'Pilih kategori.'; $('#budgetError', sheet).style.display = 'block'; return; }
        setBudget(state.month, catId, amount);
        closeSheet(); afterChange(); toast(amount ? 'Anggaran disimpan' : 'Anggaran dihapus');
      };
      if (existing) $('#budgetDelete', sheet).onclick = async () => {
        const ok = await confirmSheet({ title: 'Hapus anggaran?', message: `Anggaran ${esc(category(existing.categoryId).name)} bulan ini akan dihapus.` });
        if (ok) { setBudget(state.month, existing.categoryId, 0); closeSheet(); afterChange(); toast('Anggaran dihapus'); }
      };
      $('#budgetForm', sheet).addEventListener('submit', e => { e.preventDefault(); $('#budgetSave', sheet).click(); });
    },
  });
}

$('#addBudgetBtn').addEventListener('click', () => openBudgetForm());
$('#copyBudgetBtn').addEventListener('click', () => {
  const from = shiftMonth(state.month, -1);
  const n = copyBudgetsFrom(from, state.month);
  render();
  toast(n ? `${n} anggaran disalin dari bulan lalu` : 'Bulan lalu belum punya anggaran', !n);
});

/* ═══════════ bills form ═══════════ */

function openBillForm(editId = null) {
  const existing = editId ? data().bills.find(b => b.id === editId) : null;
  const b = existing || { name: '', amount: '', categoryId: 'c_tagihan', dueDay: 1, frequency: 'monthly' };
  openSheet({
    title: existing ? 'Edit tagihan' : 'Tambah tagihan berulang',
    body: `<form id="billForm">
      <div class="field"><label for="billName">Nama tagihan</label><input id="billName" maxlength="60" placeholder="Contoh: Internet rumah" value="${esc(b.name)}" required></div>
      <div class="field amountfield"><label for="billAmount">Jumlah</label><input id="billAmount" inputmode="decimal" placeholder="0" value="${b.amount ? esc(String(b.amount)) : ''}" required></div>
      <div class="field"><label for="billCat">Kategori</label><select id="billCat">${categoryOptions('expense', b.categoryId)}</select></div>
      <div style="display:flex;gap:10px">
        <div class="field" style="flex:1"><label for="billDay">Tanggal jatuh tempo</label><input id="billDay" type="number" min="1" max="28" value="${esc(String(b.dueDay || 1))}" required></div>
        <div class="field" style="flex:1"><label for="billFreq">Frekuensi</label><select id="billFreq"><option value="monthly" ${b.frequency === 'monthly' ? 'selected' : ''}>Bulanan</option><option value="weekly" ${b.frequency === 'weekly' ? 'selected' : ''}>Mingguan</option><option value="yearly" ${b.frequency === 'yearly' ? 'selected' : ''}>Tahunan</option></select></div>
      </div>
      <div id="billError" class="hint" style="padding:0;color:var(--out);display:none"></div>
    </form>`,
    footer: `${existing ? '<button class="btn btn-danger" id="billDelete">Hapus</button>' : ''}<button class="btn" id="billSave">Simpan tagihan</button>`,
    onMount(sheet) {
      $('#billSave', sheet).onclick = () => {
        const name = $('#billName', sheet).value.trim();
        const amount = parseAmount($('#billAmount', sheet).value);
        const dueDay = Number($('#billDay', sheet).value);
        if (!name || !amount || dueDay < 1 || dueDay > 28) { $('#billError', sheet).textContent = 'Isi nama, jumlah, dan tanggal (1–28) dengan benar.'; $('#billError', sheet).style.display = 'block'; return; }
        const payload = { name, amount, categoryId: $('#billCat', sheet).value, dueDay, frequency: $('#billFreq', sheet).value };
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

/* ═══════════ categories form ═══════════ */

function openCategoryForm(editId = null) {
  const existing = editId ? data().categories.find(c => c.id === editId) : null;
  const c = existing || { name: '', emoji: '📦', color: '#94a3b8', type: 'expense' };
  openSheet({
    title: existing ? 'Edit kategori' : 'Tambah kategori',
    body: `<form id="catForm">
      <div class="field"><label for="catName">Nama kategori</label><input id="catName" maxlength="40" placeholder="Contoh: Kopi" value="${esc(c.name)}" required></div>
      <div class="field"><label for="catEmoji">Emoji</label><input id="catEmoji" maxlength="4" value="${esc(c.emoji || '📦')}" placeholder="📦"></div>
      <div class="field"><label>Jenis</label><div class="segmented" id="catType"><button type="button" data-type="expense" class="${c.type === 'expense' ? 'is-active out' : ''}">− Pengeluaran</button><button type="button" data-type="income" class="${c.type === 'income' ? 'is-active in' : ''}">+ Pemasukan</button></div></div>
      <div class="field"><label for="catColor">Warna</label><input id="catColor" type="color" value="${esc(c.color || '#94a3b8')}" style="height:44px;padding:5px"></div>
      <div id="catError" class="hint" style="padding:0;color:var(--out);display:none"></div>
    </form>`,
    footer: `${existing ? '<button class="btn btn-danger" id="catDelete">Hapus</button>' : ''}<button class="btn" id="catSave">Simpan kategori</button>`,
    onMount(sheet) {
      let type = c.type;
      $('#catType', sheet).addEventListener('click', e => {
        const btn = e.target.closest('[data-type]'); if (!btn) return;
        type = btn.dataset.type;
        $$('#catType button', sheet).forEach(x => x.className = x.dataset.type === type ? `is-active ${type === 'income' ? 'in' : 'out'}` : '');
      });
      $('#catSave', sheet).onclick = () => {
        const name = $('#catName', sheet).value.trim();
        if (!name) { $('#catError', sheet).textContent = 'Nama kategori wajib diisi.'; $('#catError', sheet).style.display = 'block'; return; }
        const payload = { name, emoji: $('#catEmoji', sheet).value.trim() || '📦', color: $('#catColor', sheet).value, type };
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

/* ═══════════ Sheets connection ═══════════ */

function openConnection() {
  const s = data().settings;
  openSheet({
    title: 'Koneksi Google Sheets',
    body: `<div class="hint" style="padding:0 0 14px">Cara gratis: buat spreadsheet kosong → Extensions → Apps Script → tempel kode di bawah → Deploy sebagai Web app, akses <b>Anyone</b> → salin URL hasil deploy ke sini.</div>
      <form id="connForm">
        <div class="field"><label for="sheetsUrl">URL Web App Apps Script</label><input id="sheetsUrl" type="url" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(s.sheetsUrl || '')}"></div>
        <div class="field"><label for="sheetLink">URL Spreadsheet (opsional)</label><input id="sheetLink" type="url" placeholder="https://docs.google.com/spreadsheets/d/…" value="${esc(s.sheetsId || '')}"><div class="sub">Dipakai untuk tombol "Buka Google Sheets".</div></div>
        <div class="field"><label>Script Apps Script</label><textarea id="scriptCode" readonly rows="7" style="font-family:ui-monospace,monospace;font-size:10px;line-height:1.35">${esc(APPS_SCRIPT)}</textarea><button type="button" class="btn btn-ghost full" id="copyScript" style="margin-top:7px">Salin kode Apps Script</button></div>
        <div class="field" style="display:flex;align-items:center;gap:9px"><input id="autoSync" type="checkbox" style="width:18px;height:18px;accent-color:var(--accent)" ${s.autoSync !== false ? 'checked' : ''}><label for="autoSync" style="margin:0">Sinkron otomatis tiap 5 menit</label></div>
        <div id="connError" class="hint" style="padding:0;color:var(--out);display:none"></div>
      </form>`,
    footer: `<button class="btn btn-ghost" id="testConn">Tes koneksi</button><button class="btn" id="saveConn">Simpan</button>`,
    onMount(sheet) {
      $('#copyScript', sheet).onclick = async () => {
        try { await navigator.clipboard.writeText(APPS_SCRIPT); toast('Kode Apps Script disalin'); }
        catch { $('#scriptCode', sheet).select(); toast('Pilih lalu salin kode di atas'); }
      };
      $('#saveConn', sheet).onclick = () => {
        const url = $('#sheetsUrl', sheet).value.trim();
        if (url && !/^https:\/\/script\.google\.com\/macros\/s\//.test(url) && !/^https:\/\/script\.googleusercontent\.com\//.test(url)) {
          $('#connError', sheet).textContent = 'URL tidak terlihat seperti URL Web App Apps Script.'; $('#connError', sheet).style.display = 'block'; return;
        }
        data().settings.sheetsUrl = url;
        data().settings.autoSync = $('#autoSync', sheet).checked;
        data().settings.sheetsId = $('#sheetLink', sheet).value.trim();
        save(true); scheduleAutoSync(); closeSheet(); render(); toast(url ? 'Koneksi disimpan' : 'Koneksi dihapus');
      };
      $('#testConn', sheet).onclick = async () => {
        const url = $('#sheetsUrl', sheet).value.trim();
        if (!url) { toast('Isi URL Web App dulu', true); return; }
        data().settings.sheetsUrl = url;
        renderSyncState('busy');
        $('#testConn', sheet).disabled = true;
        try {
          const result = await pullAll();
          save(true); render(); toast(`Koneksi OK · ${result.transactions} transaksi diambil`);
        } catch (err) { renderSyncState('err'); toast('Tes gagal: ' + err.message, true); }
        finally { $('#testConn', sheet).disabled = false; }
      };
    },
  });
}

$('#openConnBtn').addEventListener('click', openConnection);
$('#syncBtn').addEventListener('click', async () => {
  if (!isConnected()) { openConnection(); return; }
  renderSyncState('busy');
  const ok = await syncNow();
  renderSyncState(ok ? 'ok' : 'err');
  render();
});
$('#exportCsvBtn').addEventListener('click', () => {
  const n = exportCsv();
  toast(`${n} transaksi diekspor ke CSV`);
});
$('#openSheetsBtn').addEventListener('click', () => {
  const url = data().settings.sheetsUrl;
  if (url) window.open(url.replace(/\/exec.*$/, ''), '_blank', 'noopener');
});

/* ═══════════ keyboard / lifecycle ═══════════ */

document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
window.addEventListener('online', () => { if (isConnected()) syncNow({ silent: true }); });
window.addEventListener('storage', () => { load(); render(); });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
