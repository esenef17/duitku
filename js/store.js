/* ═══════════════════════════════════════════════════════════════
   store.js — local persistence (localStorage) + derived selectors
   Everything the UI shows comes from here. Sheets is only a mirror.
   ═══════════════════════════════════════════════════════════════ */

import { uid, todayISO, monthKeyOf, thisMonth, shiftMonth, isoOf, parseISO } from './ui.js';
import { guessIcon } from './icons.js';

const KEY = 'duitku.v1';
const SCHEMA = 2;

export const DEFAULT_CATEGORIES = [
  { id: 'c_makan',    name: 'Makan & Minum',  icon: 'utensils',  color: '#c2693f', type: 'expense' },
  { id: 'c_trans',    name: 'Transport',      icon: 'car',       color: '#4a7c8c', type: 'expense' },
  { id: 'c_belanja',  name: 'Belanja',        icon: 'bag',       color: '#7c6a9c', type: 'expense' },
  { id: 'c_tagihan',  name: 'Tagihan',        icon: 'receipt',   color: '#b4472f', type: 'expense' },
  { id: 'c_rumah',    name: 'Rumah',          icon: 'home',      color: '#4f7a63', type: 'expense' },
  { id: 'c_sehat',    name: 'Kesehatan',      icon: 'heart',     color: '#a8547a', type: 'expense' },
  { id: 'c_hiburan',  name: 'Hiburan',        icon: 'film',      color: '#6b7a9c', type: 'expense' },
  { id: 'c_produksi', name: 'Produksi',       icon: 'video',     color: '#8a6114', type: 'expense' },
  { id: 'c_lain',     name: 'Lain-lain',      icon: 'box',       color: '#7d837e', type: 'expense' },
  { id: 'c_gaji',     name: 'Gaji',           icon: 'briefcase', color: '#17795e', type: 'income' },
  { id: 'c_klien',    name: 'Klien',          icon: 'handshake', color: '#2b6b6b', type: 'income' },
  { id: 'c_jual',     name: 'Penjualan',      icon: 'tag',       color: '#4f7a63', type: 'income' },
  { id: 'c_masuk',    name: 'Pemasukan lain', icon: 'wallet',    color: '#6b7a9c', type: 'income' },
];

function blank() {
  return {
    schema: SCHEMA,
    transactions: [],
    categories: DEFAULT_CATEGORIES.map(c => ({ ...c })),
    budgets: [],          // {id, month:'YYYY-MM', categoryId, amount}
    bills: [],            // {id, name, amount, categoryId, dueDay, frequency, lastPaid, active}
    settings: {
      currency: 'IDR',
      sheetsUrl: '',
      sheetsId: '',
      lastSync: null,
      autoSync: true,
      startBalance: 0,
    },
  };
}

let db = blank();

/* ───────── load / save ───────── */

/** v1 → v2: emoji categories become icon-keyed, muted palette. */
function migrate(state) {
  if (!state) return state;
  if ((state.schema || 1) < 2) {
    for (const c of state.categories || []) {
      if (!c.icon) c.icon = guessIcon(c.name);
      const legacyColors = ['#f97316','#38bdf8','#a78bfa','#f43f5e','#22d3ee','#4ade80','#e879f9','#facc15','#94a3b8','#34d399','#2dd4bf','#86efac','#5eead4'];
      const original = DEFAULT_CATEGORIES.find(x => x.id === c.id);
      if (original && legacyColors.includes(c.color)) c.color = original.color;
      if (/^#[0-9a-f]{6}$/i.test(c.color || '') === false) c.color = '#7d837e';
    }
    state.schema = SCHEMA;
  }
  return state;
}

export function load() {
  try {
    clearTimeout(saveTimer);
    const raw = localStorage.getItem(KEY);
    db = blank();
    if (raw) {
      const parsed = migrate(validateSnapshot(JSON.parse(raw)));
      db = { ...blank(), ...parsed };
      db.settings = { ...blank().settings, ...(parsed.settings || {}) };
      db.transactions ||= [];
      db.categories ||= DEFAULT_CATEGORIES.map(c => ({ ...c }));
      db.budgets ||= [];
      db.bills ||= [];
      // guarantee every category has an icon key
      for (const c of db.categories) {
        if (!c.icon) c.icon = guessIcon(c.name);
        if (!/^#[0-9a-f]{6}$/i.test(c.color || '')) c.color = '#7d837e';
      }
    }
  } catch (e) {
    console.warn('load failed, starting fresh', e);
    db = blank();
  }
  return db;
}

let saveTimer;
export function save(immediate = false) {
  const write = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
    } catch (e) {
      console.error('save failed', e);
    }
  };
  if (immediate) { clearTimeout(saveTimer); write(); return; }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(write, 160);
}

export const data = () => db;
export const settings = () => db.settings;

export function setSetting(k, v) {
  db.settings[k] = v;
  save();
}

/* ───────── transactions ───────── */

export function addTx({ type, amount, categoryId, note = '', date = todayISO() }) {
  const tx = {
    id: uid('t_'),
    type: type === 'income' ? 'income' : 'expense',
    amount: Math.abs(Math.round(Number(amount) || 0)),
    categoryId: categoryId || 'c_lain',
    note: String(note || '').slice(0, 200),
    date,
    createdAt: new Date().toISOString(),
  };
  db.transactions.push(tx);
  save();
  return tx;
}

export function updateTx(id, patch) {
  const tx = db.transactions.find(t => t.id === id);
  if (!tx) return null;
  Object.assign(tx, patch);
  if (patch.amount != null) tx.amount = Math.abs(Math.round(Number(patch.amount) || 0));
  save();
  return tx;
}

export function deleteTx(id) {
  const i = db.transactions.findIndex(t => t.id === id);
  if (i < 0) return false;
  db.transactions.splice(i, 1);
  save();
  return true;
}

export function getTx(id) { return db.transactions.find(t => t.id === id) || null; }

export function txOfMonth(month = thisMonth()) {
  return db.transactions
    .filter(t => monthKeyOf(t.date) === month)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || '').localeCompare(a.createdAt || '')));
}

export function totals(list) {
  let income = 0, expense = 0;
  for (const t of list) {
    if (t.type === 'income') income += t.amount;
    else expense += t.amount;
  }
  return { income, expense, net: income - expense };
}

export function byCategory(list, type = 'expense') {
  const m = new Map();
  for (const t of list) {
    if (t.type !== type) continue;
    m.set(t.categoryId, (m.get(t.categoryId) || 0) + t.amount);
  }
  return [...m.entries()]
    .map(([categoryId, amount]) => ({ categoryId, amount, category: category(categoryId) }))
    .sort((a, b) => b.amount - a.amount);
}

export function last6Months(endMonth = thisMonth()) {
  return Array.from({ length: 6 }, (_, i) => shiftMonth(endMonth, i - 5));
}

/* ───────── categories ───────── */

export function category(id) {
  return db.categories.find(c => c.id === id) ||
    { id: id || 'c_lain', name: 'Tanpa kategori', icon: 'box', color: '#7d837e', type: 'expense' };
}

export function categories(type) {
  return type ? db.categories.filter(c => c.type === type) : db.categories.slice();
}

export function addCategory({ name, icon = 'box', color = '#7d837e', type = 'expense' }) {
  const c = {
    id: uid('c_'),
    name: String(name).slice(0, 40),
    icon,
    color,
    type,
  };
  db.categories.push(c);
  save();
  return c;
}

export function updateCategory(id, patch) {
  const c = db.categories.find(x => x.id === id);
  if (!c) return null;
  Object.assign(c, patch);
  save();
  return c;
}

export function deleteCategory(id) {
  const used = db.transactions.some(t => t.categoryId === id);
  if (used) return { ok: false, reason: 'Kategori masih dipakai transaksi.' };
  db.categories = db.categories.filter(c => c.id !== id);
  db.budgets = db.budgets.filter(b => b.categoryId !== id);
  db.bills = db.bills.filter(b => b.categoryId !== id);
  save();
  return { ok: true };
}

/* ───────── budgets ───────── */

export function budgetOf(month = thisMonth()) {
  return db.budgets.filter(b => b.month === month);
}

export function setBudget(month, categoryId, amount) {
  const amt = Math.max(0, Math.round(Number(amount) || 0));
  let b = db.budgets.find(x => x.month === month && x.categoryId === categoryId);
  if (!b) {
    b = { id: uid('b_'), month, categoryId, amount: amt };
    db.budgets.push(b);
  } else {
    b.amount = amt;
  }
  if (amt === 0) db.budgets = db.budgets.filter(x => x.id !== b.id);
  save();
  return b;
}

export function removeBudget(id) {
  db.budgets = db.budgets.filter(b => b.id !== id);
  save();
}

export function copyBudgetsFrom(fromMonth, toMonth) {
  const src = db.budgets.filter(b => b.month === fromMonth);
  if (!src.length) return 0;
  db.budgets = db.budgets.filter(b => b.month !== toMonth);
  for (const b of src) {
    db.budgets.push({ id: uid('b_'), month: toMonth, categoryId: b.categoryId, amount: b.amount });
  }
  save();
  return src.length;
}

/* ───────── bills ───────── */

export function addBill({ name, amount, categoryId = 'c_tagihan', dueDay = 1, dueDate = '', frequency = 'monthly' }) {
  const b = {
    id: uid('r_'),
    name: String(name).slice(0, 60),
    amount: Math.abs(Math.round(Number(amount) || 0)),
    categoryId,
    dueDay: dueDate ? parseISO(dueDate).getDate() : Math.min(31, Math.max(1, Math.round(Number(dueDay) || 1))),
    frequency: ['monthly', 'weekly', 'yearly'].includes(frequency) ? frequency : 'monthly',
    nextDueDate: dueDate || '',
    lastPaid: null,
    active: true,
  };
  db.bills.push(b);
  save();
  return b;
}

export function updateBill(id, patch) {
  const b = db.bills.find(x => x.id === id);
  if (!b) return null;
  Object.assign(b, patch);
  save();
  return b;
}

export function deleteBill(id) {
  db.bills = db.bills.filter(b => b.id !== id);
  save();
}

/** next due date (ISO) for a bill, relative to a reference date */
export function nextDue(bill, fromISO = todayISO()) {
  if (bill.nextDueDate) return bill.nextDueDate;
  const [y, m, d] = fromISO.split('-').map(Number);
  const pad = n => String(n).padStart(2, '0');
  const fmt = dt => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;

  if (bill.frequency === 'monthly') {
    let due = new Date(y, m - 1, Math.min(bill.dueDay, 28));
    if (bill.lastPaid && monthKeyOf(bill.lastPaid) === monthKeyOf(fromISO)) {
      due = new Date(y, m, Math.min(bill.dueDay, 28));
    }
    return fmt(due);
  }
  if (bill.frequency === 'weekly') {
    const base = new Date(y, m - 1, d);
    const target = new Date(y, m - 1, Math.min(bill.dueDay, 28));
    while (target < base) target.setDate(target.getDate() + 7);
    return fmt(target);
  }
  const due = new Date(y, m - 1, Math.min(bill.dueDay, 28));
  if (due < new Date(y, m - 1, d)) due.setFullYear(y + 1);
  return fmt(due);
}

/** mark a bill paid → creates the transaction, returns it */
export function payBill(id, dateISO = todayISO()) {
  const b = db.bills.find(x => x.id === id);
  if (!b || !b.active) return null;
  const due = nextDue(b, dateISO);
  if (b.lastPaid && due > dateISO) return null;
  const tx = addTx({
    type: 'expense',
    amount: b.amount,
    categoryId: b.categoryId,
    note: b.name,
    date: dateISO,
  });
  const start = parseISO(due);
  const year = start.getFullYear();
  if (b.frequency === 'weekly') {
    start.setDate(start.getDate() + 7);
    b.nextDueDate = isoOf(start);
  } else {
    const month = b.frequency === 'yearly' ? start.getMonth() : start.getMonth() + 1;
    const nextYear = b.frequency === 'yearly' ? year + 1 : year;
    const lastDay = new Date(nextYear, month + 1, 0).getDate();
    b.nextDueDate = isoOf(new Date(nextYear, month, Math.min(b.dueDay, lastDay)));
  }
  b.lastPaid = dateISO;
  save();
  return tx;
}

/* ───────── import / export ───────── */

export function exportJSON() {
  return JSON.stringify(db, null, 2);
}

function validateSnapshot(next) {
  const fail = () => { throw new Error('Berkas cadangan tidak valid.'); };
  const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && isoOf(parseISO(value)) === value;
  const amount = value => Number.isSafeInteger(value) && value >= 0;
  if (!next || typeof next !== 'object' || !Array.isArray(next.transactions)) fail();
  if (next.schema != null && (!Number.isInteger(next.schema) || next.schema > SCHEMA)) fail();
  for (const key of ['transactions', 'categories', 'budgets', 'bills']) {
    if (next[key] === undefined && key !== 'transactions') continue;
    if (!Array.isArray(next[key])) fail();
    const ids = new Set();
    for (const row of next[key]) {
      if (!row || typeof row !== 'object' || typeof row.id !== 'string' || !row.id || row.id.length > 100 || ids.has(row.id)) fail();
      ids.add(row.id);
      if (key !== 'categories' && !amount(row.amount)) fail();
      if (key === 'transactions' && (!['income', 'expense'].includes(row.type) || !validDate(row.date) || (row.note != null && typeof row.note !== 'string') || (row.createdAt != null && typeof row.createdAt !== 'string'))) fail();
      if (key === 'categories' && (typeof row.name !== 'string' || !['income', 'expense'].includes(row.type))) fail();
      if (key === 'budgets' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(row.month)) fail();
      if (key === 'bills' && (typeof row.name !== 'string' || !['monthly', 'weekly', 'yearly'].includes(row.frequency) || !Number.isInteger(row.dueDay) || row.dueDay < 1 || row.dueDay > 31 || (row.nextDueDate && !validDate(row.nextDueDate)))) fail();
    }
  }
  if (next.settings != null && (typeof next.settings !== 'object' || Array.isArray(next.settings))) fail();
  for (const key of ['sheetsUrl', 'sheetsId', 'currency', 'lastSync']) {
    if (next.settings?.[key] != null && typeof next.settings[key] !== 'string') fail();
  }
  if (next.settings?.autoSync != null && typeof next.settings.autoSync !== 'boolean') fail();
  return next;
}

export function replaceAll(next) {
  validateSnapshot(next);
  const copy = JSON.parse(JSON.stringify(next));
  db = migrate({ ...blank(), ...copy });
  db.settings = { ...blank().settings, ...(copy.settings || {}) };
  for (const c of db.categories) {
    if (!c.icon) c.icon = guessIcon(c.name);
    if (!/^#[0-9a-f]{6}$/i.test(c.color || '')) c.color = '#7d837e';
  }
  save(true);
}

export function wipe() {
  db = blank();
  save(true);
}
