import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../js/store.js';
import { parseAmount, rp, shiftMonth } from '../js/ui.js';

const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key),
  clear: () => storage.clear(),
};

beforeEach(() => {
  localStorage.clear();
  store.replaceAll({ schema: 2, transactions: [], categories: store.DEFAULT_CATEGORIES.map(c => ({ ...c })), budgets: [], bills: [], settings: {} });
});

test('legacy unpaid monthly bills remain overdue instead of silently moving to next month', () => {
  const bill = { dueDay: 10, frequency: 'monthly', lastPaid: null };
  assert.equal(store.nextDue(bill, '2026-11-28'), '2026-11-10');
});

test('paying a dated monthly bill advances its due date and prevents duplicate payment', () => {
  const bill = store.addBill({ name: 'Internet', amount: 350000, dueDate: '2027-01-31', frequency: 'monthly' });
  assert.equal(store.nextDue(bill, '2027-01-15'), '2027-01-31');
  assert.ok(store.payBill(bill.id, '2027-01-31'));
  assert.equal(store.nextDue(bill, '2027-01-31'), '2027-02-28');
  assert.equal(store.payBill(bill.id, '2027-01-31'), null);
  assert.equal(store.data().transactions.length, 1);
  assert.ok(store.payBill(bill.id, '2027-02-28'));
  assert.equal(store.nextDue(bill, '2027-02-28'), '2027-03-31');
});

for (const [frequency, dueDate, expected] of [
  ['weekly', '2026-12-29', '2027-01-05'],
  ['yearly', '2026-12-29', '2027-12-29'],
]) {
  test(`${frequency} bill advances from its anchored calendar date`, () => {
    const bill = store.addBill({ name: 'Langganan', amount: 10000, dueDate, frequency });
    store.payBill(bill.id, dueDate);
    assert.equal(store.nextDue(bill, dueDate), expected);
  });
}

test('malformed backup is rejected without replacing existing transactions', () => {
  store.addTx({ type: 'expense', amount: 25000, categoryId: 'c_makan', date: '2026-11-28' });
  const before = store.exportJSON();
  for (const invalid of [
    { transactions: 'invalid' },
    { transactions: [], categories: {} },
    { transactions: [], categories: null },
    { transactions: [], settings: { sheetsUrl: 42 } },
    { transactions: [{ id: 'bad_note', type: 'expense', amount: 5, date: '2026-11-28', note: {} }] },
    { transactions: [{ id: 't_bad', type: 'expense', amount: -5, date: '2026-11-28' }] },
    { transactions: [{ id: 't_bad', type: 'income', amount: 5, date: '2026-02-31' }] },
  ]) {
    assert.throws(() => store.replaceAll(invalid), /valid/i);
    assert.equal(store.exportJSON(), before);
  }
});

test('v1 data migrates in place while preserving transactions and custom names', () => {
  localStorage.setItem('duitku.v1', JSON.stringify({ schema: 1,
    transactions: [{ id: 'old_tx', type: 'expense', amount: 12000, categoryId: 'c_makan', note: 'Catatan lama', date: '2026-11-10' }],
    categories: [{ id: 'c_makan', name: 'Makan & Minum', emoji: 'old', color: '#f97316', type: 'expense' }], budgets: [], bills: [], settings: {},
  }));
  store.load();
  assert.equal(store.data().transactions[0].note, 'Catatan lama');
  assert.equal(store.data().categories[0].icon, 'utensils');
  assert.equal(store.data().categories[0].color, '#c2693f');
});

test('cleared browser storage does not keep stale in-memory transactions', () => {
  store.addTx({ type: 'expense', amount: 100, date: '2026-11-28' });
  store.save(true);
  localStorage.clear();
  store.load();
  assert.equal(store.data().transactions.length, 0);
});

test('amount parser rejects partial garbage and malformed separators', () => {
  for (const value of ['abc100', '1,2,3', '1-2', '1e3', '100.000garbage']) assert.equal(parseAmount(value), 0, value);
  for (const [value, amount] of [['1.500.000',1500000],['1,5jt',1500000],['25rb',25000],['Rp 150.000',150000],['1.234,50',1235]]) assert.equal(parseAmount(value), amount, value);
});

/* ───────── v3: accounts, transfers, statement, debts ───────── */

const fresh = () => {
  localStorage.clear();
  store.wipe();
  return store.accounts()[0].id;
};

test('opening balance plus movements produce the account balance', () => {
  const home = fresh();
  store.updateAccount(home, { openingBalance: 1000000 });
  store.addTx({ type: 'income', amount: 500000, accountId: home, categoryId: 'c_gaji', date: '2026-11-01' });
  store.addTx({ type: 'expense', amount: 125000, accountId: home, categoryId: 'c_makan', date: '2026-11-02' });
  assert.equal(store.balanceOf(home), 1375000);
  assert.equal(store.totalBalance(), 1375000);
});

test('a transfer moves money without changing total assets', () => {
  const home = fresh();
  store.updateAccount(home, { openingBalance: 1000000 });
  const wallet = store.addAccount({ name: 'GoPay', kind: 'ewallet', openingBalance: 0 });
  const before = store.totalBalance();
  store.transfer({ amount: 250000, fromId: home, toId: wallet.id, date: '2026-11-05', note: 'Isi saldo' });
  assert.equal(store.balanceOf(home), 750000);
  assert.equal(store.balanceOf(wallet.id), 250000);
  assert.equal(store.totalBalance(), before);
  assert.equal(store.totals('2026-11').expense, 0, 'transfers must not count as spending');
  assert.equal(store.totals('2026-11').income, 0, 'transfers must not count as income');
});

test('transfer rejects zero amounts and same-account moves', () => {
  const home = fresh();
  const wallet = store.addAccount({ name: 'GoPay', kind: 'ewallet' });
  assert.equal(store.transfer({ amount: 0, fromId: home, toId: wallet.id }), null);
  assert.equal(store.transfer({ amount: 50000, fromId: home, toId: home }), null);
  assert.equal(store.data().transactions.length, 0);
});

test('statement reports opening, running balance, and closing for the month', () => {
  const home = fresh();
  store.updateAccount(home, { openingBalance: 500000 });
  const wallet = store.addAccount({ name: 'GoPay', kind: 'ewallet', openingBalance: 100000 });
  store.addTx({ type: 'income', amount: 2000000, accountId: home, categoryId: 'c_gaji', date: '2026-10-25' });
  store.addTx({ type: 'expense', amount: 300000, accountId: home, categoryId: 'c_belanja', date: '2026-11-03' });
  store.transfer({ amount: 400000, fromId: home, toId: wallet.id, date: '2026-11-10' });
  store.addTx({ type: 'expense', amount: 50000, accountId: home, categoryId: 'c_makan', date: '2026-12-02' });

  const st = store.statement(home, '2026-11');
  assert.equal(st.opening, 2500000, 'October income belongs to the opening balance');
  assert.equal(st.closing, 1800000, 'December spending is excluded from the November statement');
  assert.equal(st.expense, 700000, 'transfer out counts as an outflow for this account');
  assert.equal(st.rows.length, 2);
  assert.deepEqual(st.rows.map(r => r.balance), [2200000, 1800000]);

  const walletSt = store.statement(wallet.id, '2026-11');
  assert.equal(walletSt.opening, 100000);
  assert.equal(walletSt.closing, 500000);
  assert.equal(walletSt.income, 400000, 'transfer in counts as an inflow for the destination');
});

test('deleting a wallet in use is refused, and the last wallet cannot be removed', () => {
  const home = fresh();
  const wallet = store.addAccount({ name: 'GoPay', kind: 'ewallet' });
  store.addTx({ type: 'expense', amount: 10000, accountId: wallet.id, categoryId: 'c_makan', date: '2026-11-04' });
  assert.equal(store.deleteAccount(wallet.id).ok, false);
  store.deleteTx(store.data().transactions[0].id);
  assert.equal(store.deleteAccount(wallet.id).ok, true);
  assert.equal(store.deleteAccount(home).ok, false);
});

test('paying a debt logs cash movement and settles the balance', () => {
  const home = fresh();
  store.updateAccount(home, { openingBalance: 2000000 });
  const d = store.addDebt({ kind: 'debt', name: 'Budi', amount: 500000, dueDate: '2026-11-20' });
  assert.equal(store.remainingOf(d), 500000);
  store.payDebt(d.id, { amount: 200000, accountId: home, date: '2026-11-15' });
  assert.equal(store.remainingOf(d), 300000);
  assert.equal(store.balanceOf(home), 1800000);
  store.payDebt(d.id, { amount: 400000, accountId: home, date: '2026-11-20' });
  assert.equal(store.remainingOf(d), 0, 'overpayment is clamped to the outstanding amount');
  assert.equal(store.balanceOf(home), 1500000);
  assert.ok(d.settledAt);
  assert.deepEqual(store.debtSummary(), { debt: 0, receivable: 0 });
});

test('collecting a receivable adds cash and clears it from the summary', () => {
  const home = fresh();
  const r = store.addDebt({ kind: 'receivable', name: 'Rian', amount: 800000 });
  store.payDebt(r.id, { amount: 800000, accountId: home, date: '2026-11-18' });
  assert.equal(store.balanceOf(home), 800000);
  assert.deepEqual(store.debtSummary(), { debt: 0, receivable: 0 });
  assert.equal(store.data().transactions[0].type, 'income');
});

test('schema 2 data migrates to a single wallet without losing transactions', () => {
  localStorage.clear();
  store.replaceAll({
    schema: 2,
    transactions: [{ id: 't1', type: 'expense', amount: 25000, categoryId: 'c_makan', note: 'Kopi', date: '2026-11-06', createdAt: '2026-11-06T00:00:00.000Z' }],
    categories: store.DEFAULT_CATEGORIES.map(c => ({ ...c })),
    budgets: [], bills: [],
    settings: { startBalance: 750000, currency: 'IDR', sheetsUrl: '', sheetsId: '', lastSync: null, autoSync: true },
  });
  const d = store.data();
  assert.equal(d.schema, 3);
  assert.equal(d.accounts.length, 1);
  assert.equal(d.accounts[0].openingBalance, 750000);
  assert.equal(d.transactions[0].accountId, d.accounts[0].id);
  assert.equal(store.balanceOf(d.accounts[0].id), 725000);
});
