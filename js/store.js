/* ═══════════════════════════════════════════════════════════════
   store.js — local persistence (localStorage) + derived selectors
   Everything the UI shows comes from here. Sheets is only a mirror.
   ═══════════════════════════════════════════════════════════════ */

import { uid, todayISO, monthKeyOf, thisMonth, shiftMonth } from './ui.js';

const KEY = 'duitku.v1';
const SCHEMA = 1;

export const DEFAULT_CATEGORIES = [
  { id: 'c_makan',   name: 'Makan & Minum', emoji: '🍜', color: '#f97316', type: 'expense' },
  { id: 'c_trans',   name: 'Transport',     emoji: '🛵', color: '#38bdf8', type: 'expense' },
  { id: 'c_belanja', name: 'Belanja',       emoji: '🛍️', color: '#a78bfa', type: 'expense' },
  { id: 'c_tagihan', name: 'Tagihan',       emoji: '🧾', color: '#f43f5e', type: 'expense' },
  { id: 'c_rumah',   name: 'Rumah',         emoji: '🏠', color: '#22d3ee', type: 'expense' },
  { id: 'c_sehat',   name: 'Kesehatan',     emoji: '💊', color: '#4ade80', type: 'expense' },
  { id: 'c_hiburan', name: 'Hiburan',       emoji: '🎬', color: '#e879f9', type: 'expense' },
  { id: 'c_produksi',name: 'Produksi',      emoji: '🎥', color: '#facc15', type: 'expense' },
  { id: 'c_lain',    name: 'Lain-lain',     emoji: '📦', color: '#94a3b8', type: 'expense' },
  { id: 'c_gaji',    name: 'Gaji',          emoji: '💼', color: '#34d399', type: 'income' },
  { id: 'c_klien',   name: 'Klien',         emoji: '🤝', color: '#2dd4bf', type: 'income' },
  { id: 'c_jual',    name: 'Penjualan',     emoji: '🏷️', color: '#86efac', type: 'income' },
  { id: 'c_masuk',   name: 'Pemasukan lain',emoji: '➕', color: '#5eead4', type: 'income' },
];

function blank() {
  return {
    schema: SCHEMA,
    transactions: [],
    categories: DEFAULT_CATEGORIES.map(c => ({ ...c })),
    budgets: [],          // {id, month:'YYYY-MM', categoryId, amount}
    bills: [],            // {id, name, amount, categoryId, dueDay, dayOfMonth, frequency, lastPaid, active}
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

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      db = { ...blank(), ...parsed };
      db.settings = { ...blank().settings, ...(parsed.settings || {}) };
      db.transactions ||= [];
      db.categories ||= DEFAULT_CATEGORIES.map(c => ({ ...c }));
      db.budgets ||= [];
      db.bills ||= [];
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
    { id: id || 'c_lain', name: 'Tanpa kategori', emoji: '📦', color: '#94a3b8', type: 'expense' };
}

export function categories(type) {
  return type ? db.categories.filter(c => c.type === type) : db.categories.slice();
}

export function addCategory({ name, emoji = '📦', color = '#94a3b8', type = 'expense' }) {
  const c = { id: uid('c_'), name: String(name).slice(0, 40), emoji, color, type };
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

export function addBill({ name, amount, categoryId = 'c_tagihan', dueDay = 1, frequency = 'monthly' }) {
  const b = {
    id: uid('r_'),
    name: String(name).slice(0, 60),
    amount: Math.abs(Math.round(Number(amount) || 0)),
    categoryId,
    dueDay: Math.min(28, Math.max(1, Math.round(Number(dueDay) || 1))),
    frequency: ['monthly', 'weekly', 'yearly'].includes(frequency) ? frequency : 'monthly',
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
  const [y, m, d] = fromISO.split('-').map(Number);
  if (bill.frequency === 'monthly') {
    let due = new Date(y, m - 1, Math.min(bill.dueDay, 28));
    if (due < new Date(y, m - 1, d)) due = new Date(y, m, Math.min(bill.dueDay, 28));
    return `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`;
  }
  if (bill.frequency === 'weekly') {
    const base = new Date(y, m - 1, d);
    const target = new Date(y, m - 1, Math.min(bill.dueDay, 28));
    while (target < base) target.setDate(target.getDate() + 7);
    return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
  }
  // yearly
  const due = new Date(y, m - 1, Math.min(bill.dueDay, 28));
  if (due < new Date(y, m - 1, d)) due.setFullYear(y + 1);
  return `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`;
}

/** mark a bill paid → creates the transaction, returns it */
export function payBill(id, dateISO = todayISO()) {
  const b = db.bills.find(x => x.id === id);
  if (!b) return null;
  const tx = addTx({
    type: 'expense',
    amount: b.amount,
    categoryId: b.categoryId,
    note: b.name,
    date: dateISO,
  });
  b.lastPaid = dateISO;
  save();
  return tx;
}

/* ───────── import / export ───────── */

export function exportJSON() {
  return JSON.stringify(db, null, 2);
}

export function replaceAll(next) {
  db = { ...blank(), ...next };
  db.settings = { ...blank().settings, ...(next.settings || {}) };
  save(true);
}

export function wipe() {
  db = blank();
  save(true);
}
