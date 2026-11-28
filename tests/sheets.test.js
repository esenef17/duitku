import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import * as store from '../js/store.js';
import { pullAll, APPS_SCRIPT } from '../js/sheets.js';

const storage = new Map();
globalThis.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)) };
beforeEach(() => {
  store.replaceAll({ schema: 2, transactions: [], categories: store.DEFAULT_CATEGORIES, budgets: [], bills: [], settings: { sheetsUrl: 'https://script.google.com/macros/s/QA_FIXTURE/exec' } });
});

test('Sheets import preserves remote custom categories and recurring due dates', async () => {
  // A transport fixture, not a call to a Google account.
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, data: {
    categories: [{ id: 'c_remote', name: 'Kopi', icon: 'coffee', color: '#c2693f', type: 'expense' }],
    transactions: [{ id: 't_remote', date: '2026-11-28', type: 'expense', amount: 25000, category: 'Kopi', note: 'Kopi pagi' }],
    budgets: [],
    bills: [{ id: 'b_remote', name: 'Langganan', amount: 50000, category: 'Kopi', dueDay: 29, frequency: 'yearly', lastPaid: '', active: true, nextDueDate: '2027-12-29' }],
  } }));
  await pullAll();
  assert.equal(store.data().transactions[0].categoryId, 'c_remote');
  assert.equal(store.data().categories.find(c => c.id === 'c_remote').icon, 'coffee');
  assert.equal(store.data().bills[0].nextDueDate, '2027-12-29');
});

test('Apps Script round trip keeps category IDs, icons and next due dates', () => {
  const sheets = new Map();
  const ss = {
    getSheetByName: name => sheets.get(name),
    insertSheet(name) {
      const sheet = {
        rows: [],
        appendRow(row) { this.rows.push([...row]); },
        clear() { this.rows = []; },
        clearContents() { this.rows = []; },
        setFrozenRows() {},
        getRange() { return { setNumberFormat() {}, setValues: values => { sheet.rows = values.map(r => [...r]); } }; },
        getDataRange() { return { getValues: () => sheet.rows.map(r => [...r]) }; },
      };
      sheets.set(name, sheet);
      return sheet;
    },
  };
  const ctx = vm.createContext({ SpreadsheetApp: { getActive: () => ss } });
  vm.runInContext(APPS_SCRIPT, ctx);
  ctx.writeAll({
    categories: [{ id: 'coffee', name: 'Kopi', icon: 'coffee', color: '#c2693f', type: 'expense' }],
    accounts: [{ id: 'acc_bca', name: 'BCA', kind: 'bank', openingBalance: 1500000, color: '#4a7c8c' }],
    transactions: [
      { id: 't1', date: '2026-11-28', type: 'expense', amount: 20000, categoryId: 'coffee', categoryName: 'Kopi', note: 'Catatan', createdAt: '2026-11-28T00:00:00Z', accountId: 'acc_bca' },
      { id: 't2', date: '2026-11-29', type: 'transfer', amount: 300000, accountId: 'acc_bca', toAccountId: 'acc_gopay', note: 'Isi saldo' },
    ],
    bills: [{ id: 'b1', name: 'Langganan', amount: 20000, categoryId: 'coffee', categoryName: 'Kopi', dueDay: 29, frequency: 'yearly', nextDueDate: '2027-12-29', active: true, accountId: 'acc_bca', type: 'expense', auto: false }],
    debts: [{ id: 'd1', kind: 'debt', name: 'Budi', amount: 500000, paid: 200000, dueDate: '2026-12-10', note: 'Pinjam', createdAt: '2026-11-01T00:00:00Z' }],
    budgets: [],
  });
  const result = ctx.readAll();
  assert.equal(result.categories[0].icon, 'coffee');
  assert.equal(result.transactions[0].categoryId, 'coffee');
  assert.equal(result.transactions[0].accountId, 'acc_bca');
  assert.equal(result.transactions[1].toAccountId, 'acc_gopay');
  assert.equal(Number(result.accounts[0].openingBalance), 1500000);
  assert.equal(result.bills[0].nextDueDate, '2027-12-29');
  assert.equal(result.debts[0].name, 'Budi');
});

test('setup code and downloadable Apps Script stay identical', async () => {
  const file = await readFile(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
  assert.equal(APPS_SCRIPT.trim(), file.trim());
});
