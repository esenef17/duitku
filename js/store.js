/* ═══════════════════════════════════════════════════════════════
   store.js — local persistence (localStorage) + derived selectors
   Everything the UI shows comes from here. Sheets is only a mirror.
   ═══════════════════════════════════════════════════════════════ */

import { uid, todayISO, monthKeyOf, thisMonth, shiftMonth, isoOf, parseISO } from './ui.js';
import { guessIcon } from './icons.js';

const KEY = 'duitku.v1';
const SCHEMA = 3;

export const DEFAULT_CATEGORIES = [
  { id: 'c_makan',    name: 'Makan & Minum',  icon: 'utensils',  color: '#c2693f', type: 'expense' },
  { id: 'c_trans',    name: 'Transport',      icon: 'car',       color: '#4a7c8c', type: 'expense' },
  { id: 'c_belanja',  name: 'Belanja',        icon: 'bag',       color: '#7c6a9c', type: 'expense' },
  { id: 'c_tagihan',  name: 'Tagihan',        icon: 'receipt',   color: '#b4472f', type: 'expense' },
  { id: 'c_rumah',    name: 'Rumah',          icon: 'home',      color: '#4f7a63', type: 'expense' },
  { id: 'c_sehat',    name: 'Kesehatan',      icon: 'heart',     color: '#a8547a', type: 'expense' },
  { id: 'c_hiburan',  name: 'Hiburan',        icon: 'film',      color: '#6b7a9c', type: 'expense' },
  { id: 'c_produksi', name: 'Produksi',       icon: 'video',     color: '#8a6114', type: 'expense' },
  { id: 'c_utang',    name: 'Utang & cicilan', icon: 'card',     color: '#8a6114', type: 'expense' },
  { id: 'c_lain',     name: 'Lain-lain',      icon: 'box',       color: '#7d837e', type: 'expense' },
  { id: 'c_gaji',     name: 'Gaji',           icon: 'briefcase', color: '#17795e', type: 'income' },
  { id: 'c_klien',    name: 'Klien',          icon: 'handshake', color: '#2b6b6b', type: 'income' },
  { id: 'c_jual',     name: 'Penjualan',      icon: 'tag',       color: '#4f7a63', type: 'income' },
  { id: 'c_masuk',    name: 'Pemasukan lain', icon: 'wallet',    color: '#6b7a9c', type: 'income' },
];

export const ACCOUNT_KINDS = ['cash', 'bank', 'ewallet', 'credit', 'other'];
export const ACCOUNT_KIND_LABEL = {
  cash: 'Tunai', bank: 'Bank', ewallet: 'E-wallet', credit: 'Kartu kredit', other: 'Lainnya',
};
export const ACCOUNT_KIND_ICON = {
  cash: 'wallet', bank: 'landmark', ewallet: 'phone', credit: 'card', other: 'box',
};

const DEFAULT_ACCOUNT = {
  id: 'a_utama', name: 'Utama', kind: 'bank', openingBalance: 0, color: '#4a7c8c', archived: false,
};

function blank() {
  return {
    schema: SCHEMA,
    accounts: [{ ...DEFAULT_ACCOUNT }],
    transactions: [],     // {id, type:'income'|'expense'|'transfer', amount, accountId, toAccountId, categoryId, note, date, createdAt}
    categories: DEFAULT_CATEGORIES.map(c => ({ ...c })),
    budgets: [],          // {id, month:'YYYY-MM', categoryId, amount}
    bills: [],            // {id, name, amount, categoryId, accountId, dueDay, frequency, type, auto, lastPaid, nextDueDate, active}
    debts: [],            // {id, kind:'debt'|'receivable', name, amount, paid, dueDate, note, createdAt, settledAt}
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

/** v1 → v2: emoji categories become icon-keyed, muted palette.
    v2 → v3: single default account, bills gain type/auto/account. */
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
    state.schema = 2;
  }
  if ((state.schema || 1) < 3) {
    if (!Array.isArray(state.accounts) || !state.accounts.length) {
      state.accounts = [{
        ...DEFAULT_ACCOUNT,
        openingBalance: Math.round(Number(state.settings?.startBalance) || 0),
      }];
    }
    const home = state.accounts[0].id;
    for (const t of state.transactions || []) {
      if (!t.accountId) t.accountId = home;
      if (t.type === 'transfer' && !t.toAccountId) t.toAccountId = home;
    }
    for (const b of state.bills || []) {
      if (!b.accountId) b.accountId = home;
      if (!b.type) b.type = 'expense';
      if (b.auto == null) b.auto = false;
    }
    state.debts ||= [];
    if (!(state.categories || []).some(c => c.id === 'c_utang')) {
      state.categories.push({ ...DEFAULT_CATEGORIES.find(c => c.id === 'c_utang') });
    }
    state.schema = 3;
  }
  return state;
}

/** Fill defaults and repair soft fields after migration. */
function normalize(state) {
  const next = { ...blank(), ...state };
  next.settings = { ...blank().settings, ...(state.settings || {}) };
  next.accounts = (next.accounts || []).map(a => ({
    id: String(a.id),
    name: String(a.name || 'Dompet').slice(0, 40),
    kind: ACCOUNT_KINDS.includes(a.kind) ? a.kind : 'other',
    openingBalance: Math.round(Number(a.openingBalance) || 0),
    color: /^#[0-9a-f]{6}$/i.test(a.color || '') ? a.color : '#4a7c8c',
    archived: Boolean(a.archived),
  }));
  if (!next.accounts.length) next.accounts = [{ ...DEFAULT_ACCOUNT }];
  const home = next.accounts[0].id;
  next.transactions = (next.transactions || []).map(t => {
    const type = ['income', 'expense', 'transfer'].includes(t.type) ? t.type : 'expense';
    return {
      ...t,
      type,
      accountId: t.accountId || home,
      ...(type === 'transfer' ? { toAccountId: t.toAccountId || home, categoryId: null } : {}),
    };
  });
  next.categories = next.categories || DEFAULT_CATEGORIES.map(c => ({ ...c }));
  for (const c of next.categories) {
    if (!c.icon) c.icon = guessIcon(c.name);
    if (!/^#[0-9a-f]{6}$/i.test(c.color || '')) c.color = '#7d837e';
  }
  next.budgets = next.budgets || [];
  next.bills = (next.bills || []).map(b => ({
    ...b,
    accountId: b.accountId || home,
    type: b.type === 'income' ? 'income' : 'expense',
    auto: Boolean(b.auto),
  }));
  next.debts = next.debts || [];
  return next;
}

export function load() {
  try {
    clearTimeout(saveTimer);
    const raw = localStorage.getItem(KEY);
    db = blank();
    if (raw) {
      db = normalize(migrate(validateSnapshot(JSON.parse(raw))));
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

/* ───────── accounts ───────── */

export function accounts(includeArchived = false) {
  return db.accounts.filter(a => includeArchived || !a.archived);
}

export function account(id) {
  return db.accounts.find(a => a.id === id) ||
    { id: id || 'a_utama', name: 'Tanpa dompet', kind: 'other', openingBalance: 0, color: '#7d837e' };
}

export function addAccount({ name, kind = 'bank', openingBalance = 0, color = '#4a7c8c' }) {
  const a = {
    id: uid('a_'),
    name: String(name || '').trim().slice(0, 40) || 'Dompet',
    kind: ACCOUNT_KINDS.includes(kind) ? kind : 'other',
    openingBalance: Math.round(Number(openingBalance) || 0),
    color: /^#[0-9a-f]{6}$/i.test(color) ? color : '#4a7c8c',
    archived: false,
  };
  db.accounts.push(a);
  save();
  return a;
}

export function updateAccount(id, patch) {
  const a = db.accounts.find(x => x.id === id);
  if (!a) return null;
  if (patch.name != null) a.name = String(patch.name).trim().slice(0, 40) || a.name;
  if (patch.kind != null && ACCOUNT_KINDS.includes(patch.kind)) a.kind = patch.kind;
  if (patch.openingBalance != null) a.openingBalance = Math.round(Number(patch.openingBalance) || 0);
  if (patch.color != null && /^#[0-9a-f]{6}$/i.test(patch.color)) a.color = patch.color;
  if (patch.archived != null) a.archived = Boolean(patch.archived);
  save();
  return a;
}

export function deleteAccount(id) {
  if (db.accounts.length <= 1) return { ok: false, reason: 'Sisakan minimal satu dompet.' };
  const used = db.transactions.some(t => t.accountId === id || t.toAccountId === id);
  if (used) return { ok: false, reason: 'Dompet masih punya transaksi. Pindahkan atau hapus dulu.' };
  db.accounts = db.accounts.filter(a => a.id !== id);
  db.bills = db.bills.map(b => (b.accountId === id ? { ...b, accountId: db.accounts[0].id } : b));
  save();
  return { ok: true };
}

/** Balance = opening + every movement that touches this account. */
export function balanceOf(id) {
  const a = account(id);
  let bal = a.openingBalance;
  for (const t of db.transactions) {
    if (t.accountId === id) bal += t.type === 'income' ? t.amount : -t.amount;
    else if (t.type === 'transfer' && t.toAccountId === id) bal += t.amount;
  }
  return bal;
}

export function totalBalance() {
  return db.accounts.filter(a => !a.archived).reduce((s, a) => s + balanceOf(a.id), 0);
}

export function accountActivity(id, month) {
  return db.transactions.filter(t =>
    (t.accountId === id || (t.type === 'transfer' && t.toAccountId === id)) &&
    (!month || monthKeyOf(t.date) === month)
  ).length;
}

/* ───────── transactions ───────── */

export function addTx({ type, amount, categoryId, note = '', date = todayISO(), accountId, toAccountId = null }) {
  const tx = {
    id: uid('t_'),
    type: ['income', 'expense', 'transfer'].includes(type) ? type : 'expense',
    amount: Math.abs(Math.round(Number(amount) || 0)),
    categoryId: type === 'transfer' ? null : (categoryId || 'c_lain'),
    note: String(note || '').slice(0, 200),
    date,
    accountId: accountId || db.accounts[0].id,
    createdAt: new Date().toISOString(),
  };
  if (tx.type === 'transfer') tx.toAccountId = toAccountId || db.accounts[1]?.id || tx.accountId;
  db.transactions.push(tx);
  save();
  return tx;
}

export function transfer({ amount, fromId, toId, date = todayISO(), note = '' }) {
  const amt = Math.abs(Math.round(Number(amount) || 0));
  if (!amt) return null;
  if (!fromId || !toId || fromId === toId) return null;
  return addTx({ type: 'transfer', amount: amt, accountId: fromId, toAccountId: toId, date, note });
}

export function updateTx(id, patch) {
  const tx = db.transactions.find(t => t.id === id);
  if (!tx) return null;
  Object.assign(tx, patch);
  if (patch.amount != null) tx.amount = Math.abs(Math.round(Number(patch.amount) || 0));
  if (tx.type === 'transfer') tx.categoryId = null;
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
    .sort(byDateDesc);
}

function byDateDesc(a, b) {
  return a.date < b.date ? 1 : a.date > b.date ? -1
    : (b.createdAt || '').localeCompare(a.createdAt || '');
}

function byDateAsc(a, b) { return -byDateDesc(a, b); }

export function totals(list) {
  let income = 0, expense = 0;
  for (const t of list) {
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') expense += t.amount;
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

/* ───────── statement (mutasi) ───────── */

function touches(t, accountId) {
  return t.accountId === accountId || (t.type === 'transfer' && t.toAccountId === accountId);
}

function deltaOf(t, accountId) {
  if (t.type === 'income') return t.amount;
  if (t.type === 'expense') return -t.amount;
  return t.accountId === accountId ? -t.amount : t.amount;
}

/**
 * Bank-style statement for one account in one month.
 * opening/closing include everything before/inside the month,
 * regardless of the date the row was entered.
 */
export function statement(accountId, month) {
  const a = account(accountId);
  const start = `${month}-01`;
  const end = `${month}-${String(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()).padStart(2, '0')}`;
  let opening = a.openingBalance;
  const rows = [];

  for (const t of db.transactions.filter(t => touches(t, accountId)).sort(byDateAsc)) {
    const delta = deltaOf(t, accountId);
    if (t.date < start) { opening += delta; continue; }
    if (t.date > end) continue;
    rows.push({ tx: t, delta, balance: 0 });
  }

  let running = opening;
  for (const r of rows) { running += r.delta; r.balance = running; }
  const income = rows.filter(r => r.delta > 0).reduce((s, r) => s + r.delta, 0);
  const expense = rows.filter(r => r.delta < 0).reduce((s, r) => s - r.delta, 0);
  return { account: a, opening, closing: running, income, expense, rows };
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

/* ───────── bills & scheduled entries ───────── */

export function addBill({ name, amount, categoryId = 'c_tagihan', dueDay = 1, dueDate = '', frequency = 'monthly', type = 'expense', auto = false, accountId }) {
  const b = {
    id: uid('r_'),
    name: String(name).slice(0, 60),
    amount: Math.abs(Math.round(Number(amount) || 0)),
    categoryId,
    accountId: accountId || db.accounts[0].id,
    dueDay: dueDate ? parseISO(dueDate).getDate() : Math.min(31, Math.max(1, Math.round(Number(dueDay) || 1))),
    frequency: ['monthly', 'weekly', 'yearly'].includes(frequency) ? frequency : 'monthly',
    type: type === 'income' ? 'income' : 'expense',
    auto: Boolean(auto),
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

function advanceDue(b, dueISO) {
  const start = parseISO(dueISO);
  const year = start.getFullYear();
  if (b.frequency === 'weekly') {
    start.setDate(start.getDate() + 7);
    b.nextDueDate = isoOf(start);
    return;
  }
  const month = b.frequency === 'yearly' ? start.getMonth() : start.getMonth() + 1;
  const nextYear = b.frequency === 'yearly' ? year + 1 : year;
  const lastDay = new Date(nextYear, month + 1, 0).getDate();
  b.nextDueDate = isoOf(new Date(nextYear, month, Math.min(b.dueDay, lastDay)));
}

function billTx(b, dateISO) {
  return addTx({
    type: b.type === 'income' ? 'income' : 'expense',
    amount: b.amount,
    categoryId: b.categoryId,
    note: b.name,
    date: dateISO,
    accountId: b.accountId,
  });
}

/** mark a bill paid → creates the transaction, returns it */
export function payBill(id, dateISO = todayISO()) {
  const b = db.bills.find(x => x.id === id);
  if (!b || !b.active) return null;
  const due = nextDue(b, dateISO);
  if (b.lastPaid && due > dateISO) return null;
  const tx = billTx(b, dateISO);
  advanceDue(b, due);
  b.lastPaid = dateISO;
  save();
  return tx;
}

/** Post every automatic entry whose due date has passed. */
export function runDueBills(today = todayISO()) {
  let n = 0;
  for (const b of db.bills) {
    if (!b.active || !b.auto) continue;
    let guard = 0;
    while (guard++ < 24) {
      const due = b.nextDueDate || nextDue(b, today);
      if (!due || due > today) break;
      billTx(b, due);
      advanceDue(b, due);
      b.lastPaid = due;
      n++;
      if (!b.nextDueDate) break;
    }
  }
  if (n) save();
  return n;
}

/* ───────── debts ───────── */

export function debts(includeSettled = false) {
  return db.debts
    .filter(d => includeSettled || !d.settledAt)
    .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
}

export const remainingOf = d => Math.max(0, (d.amount || 0) - (d.paid || 0));

export function addDebt({ kind = 'debt', name, amount, dueDate = '', note = '', paid = 0 }) {
  const d = {
    id: uid('d_'),
    kind: kind === 'receivable' ? 'receivable' : 'debt',
    name: String(name || '').trim().slice(0, 60) || 'Tanpa nama',
    amount: Math.abs(Math.round(Number(amount) || 0)),
    paid: Math.abs(Math.round(Number(paid) || 0)),
    dueDate: dueDate || '',
    note: String(note || '').slice(0, 200),
    createdAt: new Date().toISOString(),
    settledAt: null,
  };
  if (d.paid >= d.amount && d.amount > 0) d.settledAt = todayISO();
  db.debts.push(d);
  save();
  return d;
}

export function updateDebt(id, patch) {
  const d = db.debts.find(x => x.id === id);
  if (!d) return null;
  Object.assign(d, patch);
  if (d.paid >= d.amount && d.amount > 0 && !d.settledAt) d.settledAt = todayISO();
  if (d.paid < d.amount) d.settledAt = null;
  save();
  return d;
}

export function deleteDebt(id) {
  db.debts = db.debts.filter(d => d.id !== id);
  save();
}

/** Record a repayment/collection against a debt and log the cash movement. */
export function payDebt(id, { amount, accountId, date = todayISO() } = {}) {
  const d = db.debts.find(x => x.id === id);
  if (!d) return null;
  const rem = remainingOf(d);
  const amt = Math.min(rem, Math.abs(Math.round(Number(amount) || 0)));
  if (!amt) return null;
  const isDebt = d.kind === 'debt';
  const tx = addTx({
    type: isDebt ? 'expense' : 'income',
    amount: amt,
    categoryId: isDebt ? 'c_utang' : 'c_masuk',
    note: `${isDebt ? 'Bayar utang' : 'Terima piutang'} · ${d.name}`,
    date,
    accountId: accountId || db.accounts[0].id,
  });
  d.paid = Math.min(d.amount, d.paid + amt);
  if (d.paid >= d.amount) d.settledAt = date;
  save();
  return tx;
}

export function debtSummary() {
  let debt = 0, receivable = 0;
  for (const d of db.debts) {
    if (d.settledAt) continue;
    if (d.kind === 'debt') debt += remainingOf(d);
    else receivable += remainingOf(d);
  }
  return { debt, receivable };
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
  for (const key of ['transactions', 'categories', 'budgets', 'bills', 'accounts', 'debts']) {
    if (next[key] === undefined && key !== 'transactions') continue;
    if (!Array.isArray(next[key])) fail();
    const ids = new Set();
    for (const row of next[key]) {
      if (!row || typeof row !== 'object' || typeof row.id !== 'string' || !row.id || row.id.length > 100 || ids.has(row.id)) fail();
      ids.add(row.id);
      if (key !== 'categories' && key !== 'accounts' && !amount(row.amount)) fail();
      if (key === 'transactions') {
        if (!['income', 'expense', 'transfer'].includes(row.type) || !validDate(row.date)) fail();
        if (row.note != null && typeof row.note !== 'string') fail();
        if (row.createdAt != null && typeof row.createdAt !== 'string') fail();
        if (row.type === 'transfer' && row.toAccountId != null && typeof row.toAccountId !== 'string') fail();
      }
      if (key === 'categories' && (typeof row.name !== 'string' || !['income', 'expense'].includes(row.type))) fail();
      if (key === 'budgets' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(row.month)) fail();
      if (key === 'bills' && (typeof row.name !== 'string' || !['monthly', 'weekly', 'yearly'].includes(row.frequency) || !Number.isInteger(row.dueDay) || row.dueDay < 1 || row.dueDay > 31 || (row.nextDueDate && !validDate(row.nextDueDate)))) fail();
      if (key === 'accounts' && (typeof row.name !== 'string' || (row.openingBalance != null && !Number.isSafeInteger(row.openingBalance)))) fail();
      if (key === 'debts' && (typeof row.name !== 'string' || !['debt', 'receivable'].includes(row.kind) || (row.paid != null && !amount(row.paid)) || (row.dueDate && !validDate(row.dueDate)))) fail();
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
  db = normalize(migrate(copy));
  save(true);
}

export function wipe() {
  db = blank();
  save(true);
}
