/* ═══════════════════════════════════════════════════════════════
   sheets.js — Google Sheets sync via a personal Apps Script Web App.
   No OAuth, no server, no cost. The script lives in the user's own
   Google account; the app just POSTs JSON to it.

   Wire format (both directions): { ok:true, data: {...} }
   ═══════════════════════════════════════════════════════════════ */

import { data, settings, setSetting, save, replaceAll } from './store.js';
import { toast } from './ui.js';
import { guessIcon, has } from './icons.js';

/* The exact script the user pastes into script.google.com.
   Kept in one place so the setup sheet and the docs never drift. */
export const APPS_SCRIPT = `// Duitku v2. Deploy from a bound spreadsheet as a Web app.
// Keep the /exec URL private: anyone with it can read/write this backup.
function doGet() {
  return json({ ok: true, version: 2 });
}

function doPost(e) {
  var lock;
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.action === 'push') {
      lock = LockService.getScriptLock();
      lock.waitLock(10000);
      writeAll(body.data);
      return json({ ok: true, rows: body.data.transactions.length });
    }
    if (body.action === 'pull') return json({ ok: true, data: readAll() });
    return json({ ok: false, error: 'unknown action' });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    if (lock) lock.releaseLock();
  }
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function writeAll(d) {
  var tables = {
    transactions: ['id','date','type','amount','category','note','createdAt','categoryId'],
    budgets: ['id','month','category','amount','categoryId'],
    bills: ['id','name','amount','category','dueDay','frequency','lastPaid','active','nextDueDate','categoryId'],
    categories: ['id','name','icon','color','type']
  };
  Object.keys(tables).forEach(function(name) {
    if (!Array.isArray(d[name])) throw new Error('Invalid table: ' + name);
  });
  var ss = SpreadsheetApp.getActive();
  Object.keys(tables).forEach(function(name) {
    var headers = tables[name];
    var rows = d[name].map(function(row) {
      return headers.map(function(key) {
        var value = key === 'category' ? (row.categoryName || row.categoryId) : row[key];
        if (value == null) return '';
        // Prevent text notes or category names from becoming formulas.
        if (typeof value === 'string' && /^[=+@-]/.test(value)) return "'" + value;
        return value;
      });
    });
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.clearContents();
    var range = sh.getRange(1, 1, rows.length + 1, headers.length);
    range.setNumberFormat('@');
    range.setValues([headers].concat(rows));
    sh.setFrozenRows(1);
  });
}

function readAll() {
  var ss = SpreadsheetApp.getActive();
  function rows(name) {
    var sh = ss.getSheetByName(name);
    if (!sh) return [];
    var values = sh.getDataRange().getValues();
    if (values.length < 2) return [];
    var headers = values.shift();
    return values.filter(function(row) { return row[0] !== ''; }).map(function(row) {
      var out = {};
      headers.forEach(function(key, i) { out[key] = row[i]; });
      return out;
    });
  }
  return {
    transactions: rows('transactions'),
    budgets: rows('budgets'),
    bills: rows('bills'),
    categories: rows('categories'),
    pulledAt: new Date().toISOString()
  };
}`;

/* ───────── transport ───────── */

function endpoint(target = settings().sheetsUrl) {
  const url = String(target || '').trim();
  if (!url) throw new Error('URL Google Sheets belum diatur.');
  if (!/^https:\/\/script\.google\.com\/macros\/s\//.test(url) &&
      !/^https:\/\/script\.googleusercontent\.com\//.test(url)) {
    throw new Error('URL harus dari script.google.com (Web App).');
  }
  return url;
}

async function post(body, timeoutMs = 20000, target) {
  const url = endpoint(target);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      // text/plain avoids a CORS preflight against Apps Script
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const txt = await res.text();
    let parsed;
    try { parsed = JSON.parse(txt); }
    catch { throw new Error('Balasan bukan JSON — pastikan Web App di-deploy "Anyone".'); }
    if (!parsed.ok) throw new Error(parsed.error || 'Gagal dari Apps Script.');
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

/* ───────── payload shaping ───────── */

function denormalize() {
  const d = data();
  const catName = id => (d.categories.find(c => c.id === id) || {}).name || id;
  return {
    transactions: d.transactions.map(t => ({ ...t, categoryName: catName(t.categoryId) })),
    budgets: d.budgets.map(b => ({ ...b, categoryName: catName(b.categoryId) })),
    bills: d.bills.map(b => ({ ...b, categoryName: catName(b.categoryId) })),
    categories: d.categories,
    pushedAt: new Date().toISOString(),
  };
}

/* ───────── public API ───────── */

export function isConnected() {
  return !!(settings().sheetsUrl || '').trim();
}

export async function testConnection(url) {
  const res = await post({ action: 'pull' }, 20000, url);
  return { transactions: (res.data?.transactions || []).length };
}

export async function pushAll() {
  const res = await post({ action: 'push', data: denormalize() });
  setSetting('lastSync', new Date().toISOString());
  return res;
}

export async function pullAll() {
  const res = await post({ action: 'pull' });
  const remote = res.data || {};
  if (!remote.transactions && !remote.categories) {
    throw new Error('Sheet kosong — jalankan "Kirim ke Sheets" dulu.');
  }
  const d = data();
  const combinedCats = [...d.categories, ...(remote.categories || [])];
  const catByName = new Map(combinedCats.map(c => [String(c.name), String(c.id)]));
  const catById = new Map(combinedCats.map(c => [String(c.id), String(c.id)]));

  const mapCat = (v, fallback = 'c_lain') => {
    if (!v) return fallback;
    return catById.get(v) || catByName.get(v) || fallback;
  };

  const next = {
    ...d,
    transactions: (remote.transactions || []).map(r => ({
      id: String(r.id),
      type: String(r.type) === 'income' ? 'income' : 'expense',
      amount: Math.abs(Math.round(Number(r.amount) || 0)),
      categoryId: mapCat(r.categoryId || r.category),
      note: String(r.note || ''),
      date: String(r.date).slice(0, 10),
      createdAt: r.createdAt ? String(r.createdAt) : new Date().toISOString(),
    })),
    budgets: (remote.budgets || []).map(r => ({
      id: String(r.id),
      month: String(r.month).slice(0, 7),
      categoryId: mapCat(r.categoryId || r.category),
      amount: Math.abs(Math.round(Number(r.amount) || 0)),
    })),
    bills: (remote.bills || []).map(r => ({
      id: String(r.id),
      name: String(r.name || ''),
      amount: Math.abs(Math.round(Number(r.amount) || 0)),
      categoryId: mapCat(r.categoryId || r.category),
      dueDay: Number(r.dueDay) || 1,
      nextDueDate: r.nextDueDate ? String(r.nextDueDate).slice(0, 10) : '',
      frequency: ['monthly', 'weekly', 'yearly'].includes(String(r.frequency)) ? String(r.frequency) : 'monthly',
      lastPaid: r.lastPaid ? String(r.lastPaid).slice(0, 10) : null,
      active: r.active !== false && String(r.active) !== 'false',
    })),
  };

  // keep local-only categories the sheet doesn't know about
  const remoteCatIds = new Set((remote.categories || []).map(c => String(c.id)));
  const localOnly = d.categories.filter(c => !remoteCatIds.has(c.id) && remoteCatIds.size > 0);
  const remoteCats = (remote.categories || []).map(c => ({
    id: String(c.id),
    name: String(c.name || ''),
    icon: has(c.icon) ? c.icon : guessIcon(c.name),
    color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : '#7d837e',
    type: String(c.type) === 'income' ? 'income' : 'expense',
  }));
  next.categories = remoteCats.length ? [...remoteCats, ...localOnly] : d.categories;

  replaceAll(next);
  setSetting('lastSync', new Date().toISOString());
  return {
    transactions: next.transactions.length,
    budgets: next.budgets.length,
    bills: next.bills.length,
  };
}

/** Push, and on failure surface a toast but never block the UI. */
export async function syncNow({ silent = false } = {}) {
  if (!isConnected()) {
    if (!silent) toast('Belum tersambung ke Google Sheets', true);
    return false;
  }
  try {
    await pushAll();
    if (!silent) toast('Tersinkron ke Google Sheets');
    return true;
  } catch (e) {
    if (!silent) toast('Sinkron gagal: ' + e.message, true);
    return false;
  }
}

/* ───────── CSV export ───────── */

export function exportCsv() {
  const d = data();
  const catName = id => (d.categories.find(c => c.id === id) || {}).name || id;
  const head = ['Tanggal', 'Jenis', 'Kategori', 'Catatan', 'Jumlah', 'ID'];
  const rows = d.transactions
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map(t => [
      t.date,
      t.type === 'income' ? 'Masuk' : 'Keluar',
      catName(t.categoryId),
      t.note,
      t.amount,
      t.id,
    ]);

  const csv = [head, ...rows].map(r =>
    r.map(v => {
      let s = String(v ?? '');
      if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
      return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',')
  ).join('\r\n');

  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `duitku-${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return rows.length;
}

/* ───────── auto-sync scheduling ───────── */

let autoTimer = null;
export function scheduleAutoSync() {
  clearInterval(autoTimer);
  if (!settings().autoSync || !isConnected()) return;
  autoTimer = setInterval(() => {
    if (document.visibilityState === 'visible') syncNow({ silent: true });
  }, 5 * 60 * 1000);
}

export function debouncedPush() {
  clearTimeout(debouncedPush._t);
  if (!settings().autoSync || !isConnected()) return;
  debouncedPush._t = setTimeout(() => {
    if (settings().autoSync && isConnected()) syncNow({ silent: true });
  }, 2500);
}

export { save };
