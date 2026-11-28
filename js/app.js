/* ═══════════════════════════════════════════════════════════════
   app.js — application wiring and interaction layer
   ═══════════════════════════════════════════════════════════════ */

import {
  $, $$, rp, parseAmount, todayISO, thisMonth, shiftMonth,
  monthLabel, esc, debounce, haptic, toast,
  openSheet, closeSheet, confirmSheet,
} from './ui.js';
import {
  load, save, data, addTx, updateTx, deleteTx, getTx, categories,
  addCategory, updateCategory, deleteCategory, setBudget, budgetOf,
  copyBudgetsFrom, addBill, updateBill, deleteBill, payBill, nextDue, category,
  exportJSON, replaceAll,
} from './store.js';
import {
  renderHome, renderTx, renderBudget, renderBills, renderMore,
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

const PAGES = {
  home: ['Ringkasan', 'Pemasukan, pengeluaran, dan selisih bulanan.'],
  tx: ['Transaksi', 'Telusuri dan perbarui catatan keuangan.'],
  budget: ['Anggaran', 'Batas pengeluaran untuk setiap kategori.'],
  bills: ['Tagihan', 'Jadwal pembayaran dan langganan berulang.'],
  more: ['Pengaturan', 'Kelola kategori, koneksi, dan cadangan data.'],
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
  if (e.target.closest('#fabAdd')) { openTxForm(); return; }

  const tx = e.target.closest('[data-tx]');
  if (tx) { openTxForm(getTx(tx.dataset.tx)); return; }

  const budget = e.target.closest('[data-budget]');
  if (budget) { openBudgetForm(budget.dataset.budget); return; }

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

  const bill = e.target.closest('[data-bill]');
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
  $$('#txFilters button').forEach(x => x.classList.toggle('is-active', x === btn));
  renderTx(state.month, { filter: state.txFilter, query: state.txQuery });
});

/* ═══════════ transaction form ═══════════ */

function categoryOptions(type, selected = '') {
  return categories(type).map(c =>
    `<option value="${esc(c.id)}" ${c.id === selected ? 'selected' : ''}>${esc(c.name)}</option>`
  ).join('');
}

function openTxForm(existing = null) {
  const tx = existing || { type: 'expense', amount: '', categoryId: categories('expense')[0]?.id || '', note: '', date: state.month === thisMonth() ? todayISO() : `${state.month}-01` };
  const isEdit = !!existing;
  const type = tx.type === 'income' ? 'income' : 'expense';
  const cats = categoryOptions(type, tx.categoryId);

  openSheet({
    title: isEdit ? 'Edit transaksi' : 'Transaksi baru',
    body: `
      <form id="txForm" novalidate>
        <div class="field">
          <label>Jenis</label>
          <div class="segmented" id="txType">
            <button type="button" data-type="expense" class="${type === 'expense' ? 'is-active expense' : ''}">Pengeluaran</button>
            <button type="button" data-type="income" class="${type === 'income' ? 'is-active income' : ''}">Pemasukan</button>
          </div>
        </div>
        <div class="field amountfield">
          <label for="txAmount">Jumlah</label>
          <input id="txAmount" inputmode="decimal" autocomplete="off" placeholder="0" value="${tx.amount ? esc(String(tx.amount)) : ''}" required>
          <div class="sub">Bisa tulis 150000 atau 1,5jt</div>
        </div>
        <div class="field">
          <label for="txCat">Kategori</label>
          <select id="txCat">${cats}</select>
        </div>
        <div class="field">
          <label for="txNote">Catatan</label>
          <input id="txNote" maxlength="200" placeholder="Opsional" value="${esc(tx.note || '')}">
        </div>
        <div class="field">
          <label for="txDate">Tanggal</label>
          <input id="txDate" type="date" value="${esc(tx.date || todayISO())}" required>
        </div>
        <div id="txError" style="font-size:12px;color:var(--neg);display:none"></div>
      </form>`,
    footer: `${isEdit ? '<button class="btn danger" id="txDelete">Hapus</button>' : ''}
             <button class="btn" id="txSave">${isEdit ? 'Simpan' : 'Tambah'}</button>`,
    onMount(sheet) {
      const form = $('#txForm', sheet);
      const typeEl = $('#txType', sheet);
      let currentType = type;

      typeEl.addEventListener('click', e => {
        const btn = e.target.closest('[data-type]');
        if (!btn) return;
        currentType = btn.dataset.type;
        $$('#txType button', sheet).forEach(x => {
          x.className = x.dataset.type === currentType ? `is-active ${currentType}` : '';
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
        if (!Number.isSafeInteger(amount) || amount < 1) { err.textContent = 'Masukkan jumlah yang valid.'; err.style.display = 'block'; return; }
        if (!date) { err.textContent = 'Pilih tanggal transaksi.'; err.style.display = 'block'; return; }
        const payload = {
          type: currentType, amount, categoryId: $('#txCat', sheet).value,
          note: $('#txNote', sheet).value.trim(), date,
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

/* ═══════════ budget form ═══════════ */

function openBudgetForm(editId = null) {
  const existing = editId ? budgetOf(state.month).find(b => b.id === editId) : null;
  const selected = existing?.categoryId || categories('expense')[0]?.id || '';
  openSheet({
    title: existing ? 'Edit anggaran' : `Anggaran ${monthLabel(state.month)}`,
    body: `<form id="budgetForm">
      <div class="field"><label for="budgetCat">Kategori</label><select id="budgetCat">${categoryOptions('expense', selected)}</select></div>
      <div class="field amountfield"><label for="budgetAmount">Batas</label><input id="budgetAmount" inputmode="decimal" placeholder="0" value="${existing ? esc(String(existing.amount)) : ''}" required><div class="sub">Isi 0 untuk menghapus anggaran kategori ini.</div></div>
      <div id="budgetError" style="font-size:12px;color:var(--neg);display:none"></div>
    </form>`,
    footer: `${existing ? '<button class="btn danger" id="budgetDelete">Hapus</button>' : ''}<button class="btn" id="budgetSave">Simpan</button>`,
    onMount(sheet) {
      $('#budgetSave', sheet).onclick = () => {
        const raw = $('#budgetAmount', sheet).value.trim();
        const amount = parseAmount(raw);
        const err = $('#budgetError', sheet);
        if (!raw || !Number.isSafeInteger(amount) || amount < 0 || (amount === 0 && !/^0+(?:[.,]0+)?$/.test(raw))) {
          err.textContent = 'Masukkan batas anggaran yang valid. Isi 0 untuk menghapus.'; err.style.display = 'block'; return;
        }
        const catId = $('#budgetCat', sheet).value;
        if (!catId) { const err = $('#budgetError', sheet); err.textContent = 'Pilih kategori.'; err.style.display = 'block'; return; }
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

/* ═══════════ bills form ═══════════ */

function openBillForm(editId = null) {
  const existing = editId ? data().bills.find(b => b.id === editId) : null;
  const b = existing || { name: '', amount: '', categoryId: 'c_tagihan', dueDay: 1, frequency: 'monthly' };
  const dueDate = existing ? nextDue(existing) : todayISO();
  openSheet({
    title: existing ? 'Edit tagihan' : 'Tagihan berulang',
    body: `<form id="billForm">
      <div class="field"><label for="billName">Nama</label><input id="billName" maxlength="60" placeholder="Internet rumah" value="${esc(b.name)}" required></div>
      <div class="field amountfield"><label for="billAmount">Jumlah</label><input id="billAmount" inputmode="decimal" placeholder="0" value="${b.amount ? esc(String(b.amount)) : ''}" required></div>
      <div class="field"><label for="billCat">Kategori</label><select id="billCat">${categoryOptions('expense', b.categoryId)}</select></div>
      <div style="display:flex;gap:10px">
        <div class="field" style="flex:1;min-width:0"><label for="billDate">Jatuh tempo</label><input id="billDate" type="date" value="${esc(dueDate)}" required></div>
        <div class="field" style="flex:1"><label for="billFreq">Frekuensi</label><select id="billFreq"><option value="monthly" ${b.frequency === 'monthly' ? 'selected' : ''}>Bulanan</option><option value="weekly" ${b.frequency === 'weekly' ? 'selected' : ''}>Mingguan</option><option value="yearly" ${b.frequency === 'yearly' ? 'selected' : ''}>Tahunan</option></select></div>
      </div>
      <div id="billError" style="font-size:12px;color:var(--neg);display:none"></div>
    </form>`,
    footer: `${existing ? '<button class="btn danger" id="billDelete">Hapus</button>' : ''}<button class="btn" id="billSave">Simpan</button>`,
    onMount(sheet) {
      $('#billSave', sheet).onclick = () => {
        const name = $('#billName', sheet).value.trim();
        const amount = parseAmount($('#billAmount', sheet).value);
        const dueDate = $('#billDate', sheet).value;
        const dueDay = Number(dueDate.slice(8, 10));
        const err = $('#billError', sheet);
        if (!name || !Number.isSafeInteger(amount) || amount <= 0 || !dueDate) {
          err.textContent = 'Isi nama, jumlah, dan tanggal jatuh tempo.';
          err.style.display = 'block';
          return;
        }
        const payload = { name, amount, categoryId: $('#billCat', sheet).value, dueDay, dueDate, nextDueDate: dueDate, frequency: $('#billFreq', sheet).value };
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

const ICON_NAMES = { utensils:'Makanan', car:'Transportasi', bag:'Belanja', receipt:'Tagihan', home:'Rumah', heart:'Kesehatan', film:'Hiburan', video:'Produksi', box:'Barang', briefcase:'Pekerjaan', handshake:'Klien', tag:'Penjualan', coffee:'Kopi', book:'Pendidikan', plane:'Perjalanan', gift:'Hadiah', dumbbell:'Olahraga', wifi:'Internet', bolt:'Listrik', shield:'Asuransi', wallet:'Dompet', chart:'Grafik', clock:'Waktu' };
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
          ${ICON_KEYS.map(k => `<button type="button" data-icon="${k}" aria-label="${ICON_NAMES[k]}" title="${ICON_NAMES[k]}" aria-pressed="${k === c.icon}" class="${k === c.icon ? 'is-active' : ''}">${icon(k, 17)}</button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label>Warna</label>
        <div class="swatches" id="catColor">
          ${PALETTE.map((col, i) => `<button type="button" aria-label="${COLOR_NAMES[i]}" title="${COLOR_NAMES[i]}" aria-pressed="${col === c.color}" data-color="${col}" class="${col === c.color ? 'is-active' : ''}" style="background:${col}"></button>`).join('')}
        </div>
      </div>
      <div class="field"><label>Jenis</label><div class="segmented" id="catType"><button type="button" data-type="expense" class="${c.type === 'expense' ? 'is-active expense' : ''}">Pengeluaran</button><button type="button" data-type="income" class="${c.type === 'income' ? 'is-active income' : ''}">Pemasukan</button></div></div>
      <div id="catError" style="font-size:12px;color:var(--neg);display:none"></div>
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
        if (!name) { const err = $('#catError', sheet); err.textContent = 'Nama kategori wajib diisi.'; err.style.display = 'block'; return; }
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

/* ═══════════ Sheets connection ═══════════ */

function openConnection() {
  const s = data().settings;
  openSheet({
    title: 'Google Sheets',
    body: `<p class="conn">Buat spreadsheet kosong → <b>Extensions → Apps Script</b> → tempel kode di bawah → <b>Deploy → New deployment → Web app</b>, akses <b>Anyone</b> → salin URL <code>/exec</code> ke sini.</p>
      <p class="hint" style="margin-bottom:16px">URL Web App bersifat pribadi: siapa pun yang memilikinya bisa membaca atau mengganti cadangan. Pengiriman ke Sheets mengganti isi empat tab cadangan, bukan menggabungkan data perangkat lain.</p>
      <form id="connForm">
        <div class="field"><label for="sheetsUrl">URL Web App</label><input id="sheetsUrl" type="url" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(s.sheetsUrl || '')}"></div>
        <div class="field"><label for="sheetLink">URL Spreadsheet</label><input id="sheetLink" type="url" placeholder="https://docs.google.com/spreadsheets/d/…" value="${esc(s.sheetsId || '')}"><div class="sub">Opsional, untuk tombol buka spreadsheet.</div></div>
        <div class="field">
          <label>Apps Script</label>
          <textarea id="scriptCode" readonly rows="6" style="font-family:ui-monospace,monospace;font-size:10px;line-height:1.4">${esc(APPS_SCRIPT)}</textarea>
          <button type="button" class="btn outline full" id="copyScript" style="margin-top:8px">Salin kode</button>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:9px">
          <input id="autoSync" type="checkbox" style="width:17px;height:17px;accent-color:var(--ink)" ${s.autoSync !== false ? 'checked' : ''}>
          <label for="autoSync" style="margin:0;text-transform:none;letter-spacing:0;font-size:13px;color:var(--ink-2)">Cadangkan otomatis setelah perubahan dan tiap 5 menit</label>
        </div>
        <div id="connError" style="font-size:12px;color:var(--neg);display:none"></div>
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
          err.style.display = 'block';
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

document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
window.addEventListener('online', () => { if (isConnected()) syncNow({ silent: true }); });
window.addEventListener('storage', () => { load(); render(); });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
