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
