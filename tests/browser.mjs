import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const base = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const only = process.argv.find(a => a.startsWith('--case='))?.slice(7);
const out = new URL('../artifacts/', import.meta.url);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined), headless: true, args: ['--no-sandbox'] });
const results = [];
const contexts = [];
async function fresh(viewport = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport, timezoneId: 'Asia/Jakarta', locale: 'id-ID', serviceWorkers: 'block', acceptDownloads: true });
  contexts.push(ctx);
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date('2026-11-28T10:00:00+07:00') });
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await page.goto(base);
  await page.locator('#heroBalance').waitFor();
  return page;
}
async function run(name, fn) {
  if (only && name !== only) return;
  try { await fn(); results.push({ name, status: 'pass' }); console.log(`PASS ${name}`); }
  catch (e) { results.push({ name, status: 'fail', error: e.message }); console.error(`FAIL ${name}: ${e.message}`); }
}
async function clickTab(p, view) {
  const tab = p.locator(`.tab[data-goto="${view}"]`);
  if (await tab.count()) { await tab.click(); return; }
  // Views without a bottom tab (bills) are reached from the settings list.
  await p.locator('.tab[data-goto="more"]').click();
  await p.locator(`[data-goto="${view}"]:visible`).first().click();
}
async function addTx(p, { type = 'expense', amount = '25000', note = 'Makan siang', date = '2026-11-28' } = {}) {
  await p.locator('#fabAdd').click();
  await p.locator(`#txType [data-type="${type}"]`).click();
  await p.locator('#txAmount').fill(amount);
  await p.locator('#txNote').fill(note);
  await p.locator('#txDate').fill(date);
  await p.locator('#txSave').click();
  await p.locator('.modal-bg').waitFor({ state: 'detached' });
}

await run('largest-expense-shows-value-and-category', async () => {
  const p = await fresh();
  await addTx(p, { type: 'expense', amount: '185000', note: 'Belanja bulanan' });
  assert.equal(await p.locator('#mTop').innerText(), '185 rb');
  assert.equal(await p.locator('#mTopCat').innerText(), 'Makan & Minum');
});

await run('account-create-and-transfer', async () => {
  const p = await fresh();
  await clickTab(p, 'more');
  await p.locator('#addAccountBtn2').click();
  await p.locator('#acctName').fill('BCA');
  await p.locator('#acctKind').selectOption('bank');
  await p.locator('#acctOpening').fill('1000000');
  await p.locator('#acctSave').click();
  await p.locator('.modal-bg').waitFor({ state: 'detached' });
  await clickTab(p, 'home');
  const ids = await p.evaluate(() => JSON.parse(localStorage.getItem('duitku.v1')).accounts.map(a => ({ id: a.id, name: a.name })));
  const bcaId = ids.find(a => a.name === 'BCA').id;
  const homeId = ids.find(a => a.name === 'Utama').id;
  await p.locator('#transferBtn').click();
  await p.locator('#trFrom').selectOption(bcaId);
  await p.locator('#trTo').selectOption(homeId);
  await p.locator('#trAmount').fill('200000');
  await p.locator('#trSave').click();
  await p.locator('.modal-bg').waitFor({ state: 'detached' });
  assert.equal(await p.locator('#accountList [data-account]').count(), 2);
  assert.equal(await p.locator(`#accountList [data-account="${homeId}"] .acct-bal`).innerText(), 'Rp 200.000');
  assert.equal(await p.locator(`#accountList [data-account="${bcaId}"] .acct-bal`).innerText(), 'Rp 800.000');
  assert.equal(await p.locator('#heroBalance').innerText(), 'Rp 1.000.000');
  const db = await p.evaluate(() => JSON.parse(localStorage.getItem('duitku.v1')));
  assert.equal(db.transactions[0].type, 'transfer');
  assert.deepEqual(p.errors, []);
});

await run('debt-payment-records-cash-movement', async () => {
  const p = await fresh();
  await clickTab(p, 'debts');
  await p.locator('#addDebtBtn').click();
  await p.locator('#debtKind [data-kind="receivable"]').click();
  await p.locator('#debtName').fill('Rian');
  await p.locator('#debtAmount').fill('800000');
  await p.locator('#debtSave').click();
  await p.locator('.modal-bg').waitFor({ state: 'detached' });
  await p.locator('#debtList [data-debt]').click();
  await p.locator('#debtPay').click();
  await p.locator('#payAmount').fill('300000');
  await p.locator('#paySave').click();
  await p.locator('.modal-bg').waitFor({ state: 'detached' });
  assert.equal(await p.locator('#receivableTotal').innerText(), 'Rp 500.000');
  assert.equal(await p.locator('#heroBalance').innerText(), 'Rp 300.000');
  const db = await p.evaluate(() => JSON.parse(localStorage.getItem('duitku.v1')));
  assert.equal(db.transactions.length, 1);
  assert.equal(db.transactions[0].type, 'income');
  assert.equal(db.transactions[0].amount, 300000);
  assert.deepEqual(p.errors, []);
});

await run('mobile-action-clearance', async () => {
  const p = await fresh({ width: 390, height: 844 });
  assert.equal(await p.locator('.head-r #fabAdd').count(), 1, 'Mobile record action belongs in the app header, not over ledger rows');
  assert.notEqual(await p.locator('#fabAdd').evaluate(el => getComputedStyle(el).position), 'fixed', 'The mobile record action must not float over balances');
  assert.equal(await p.locator('#fabAdd').getAttribute('aria-label'), 'Catat transaksi');
});

await run('design', async () => {
  const p = await fresh({ width: 1440, height: 1000 });
  assert.ok(await p.locator('.shell').evaluate(el => el.getBoundingClientRect().width > 1000), 'Desktop must use a real workspace, not a stretched mobile screen');
  for (const width of [320, 390, 768, 1440]) {
    await p.setViewportSize({ width, height: 900 });
    for (const view of ['home', 'tx', 'budget', 'debts', 'bills', 'more']) {
      await clickTab(p, view);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${view}: horizontal overflow at ${width}`);
    }
  }
  assert.deepEqual(p.errors, []);
});

await run('bills', async () => {
  const p = await fresh();
  await clickTab(p, 'bills');
  await p.locator('#addBillBtn').click();
  assert.equal(await p.locator('#billDate').count(), 1, 'Full due-date field is required for weekly/yearly recurrence');
  await p.locator('#billName').fill('Internet rumah');
  await p.locator('#billAmount').fill('350000');
  await p.locator('#billDate').fill('2026-11-28');
  await p.locator('#billSave').click();
  await p.locator('.modal-bg').waitFor({ state: 'detached' });
  await p.locator('[data-pay]').click();
  await p.locator('[data-act="yes"]').click();
  await p.locator('.modal-bg').waitFor({ state: 'detached' });
  assert.ok(await p.locator('[data-pay]').isDisabled(), 'Payment must be disabled after this period is paid');
  assert.match(await p.locator('#billList').innerText(), /28 Des/);
  const db = await p.evaluate(() => JSON.parse(localStorage.getItem('duitku.v1')));
  assert.equal(db.transactions.length, 1);
  assert.equal(db.transactions[0].amount, 350000);
  assert.deepEqual(p.errors, []);
});

await run('modal', async () => {
  const p = await fresh();
  await p.locator('#fabAdd').click();
  assert.ok(await p.locator('.shell').evaluate(el => el.inert), 'Background must be inert during a modal');
  await p.keyboard.press('Escape');
  await p.locator('.modal-bg').waitFor({ state: 'detached' });
  assert.equal(await p.evaluate(() => document.activeElement.id), 'fabAdd');
  assert.ok(!(await p.locator('.shell').evaluate(el => el.inert)));
});

await run('transactions', async () => {
  const p = await fresh();
  await addTx(p);
  await addTx(p, { type: 'income', amount: '5jt', note: 'Gaji November' });
  assert.equal(await p.locator('#heroBalance').innerText(), 'Rp 4.975.000');
  await clickTab(p, 'tx');
  await p.locator('[data-filter="income"]').click();
  assert.equal(await p.locator('#txList [data-tx]').count(), 1);
  await p.locator('[data-filter="all"]').click();
  await p.locator('#txSearch').fill('Makan');
  await p.waitForTimeout(250);
  assert.equal(await p.locator('#txList [data-tx]').count(), 1);
  await p.locator('#txList [data-tx]').click();
  await p.locator('#txAmount').fill('40000');
  await p.locator('#txSave').click();
  await p.locator('.modal-bg').waitFor({ state: 'detached' });
  await p.reload();
  assert.equal(await p.locator('#heroBalance').innerText(), 'Rp 4.960.000');
  assert.deepEqual(p.errors, []);
});

await run('accessibility', async () => {
  const p = await fresh();
  for (const view of ['home', 'tx', 'budget', 'debts', 'bills', 'more']) {
    await clickTab(p, view);
    const scan = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(scan.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) })), [], view);
  }
  await p.locator('#fabAdd').click();
  const scan = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(scan.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) })), []);
});

await run('sheets-test', async () => {
  const p = await fresh();
  await addTx(p);
  const before = await p.evaluate(() => localStorage.getItem('duitku.v1'));
  await p.route('https://script.google.com/macros/s/QA_FIXTURE/exec', route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { transactions: [], budgets: [], bills: [], categories: [] } }),
  }));
  await p.locator('#syncTopBtn').click();
  await p.locator('#sheetsUrl').fill('https://script.google.com/macros/s/QA_FIXTURE/exec');
  await p.locator('#testConn').click();
  await p.waitForFunction(() => document.querySelector('#toast').textContent.includes('Koneksi OK'));
  assert.equal(await p.evaluate(() => localStorage.getItem('duitku.v1')), before, 'Testing a connection must never replace local data or save an unconfirmed URL');
});

await run('budget-validation', async () => {
  const p = await fresh();
  await clickTab(p, 'budget');
  await p.locator('#addBudgetBtn').click();
  await p.locator('#budgetAmount').fill('1000000');
  await p.locator('#budgetSave').click();
  await p.locator('[data-budget]').click();
  await p.locator('#budgetAmount').fill('');
  await p.locator('#budgetSave').click();
  assert.ok(await p.locator('#budgetError').isVisible(), 'An empty amount must not silently delete a budget');
});

await run('navigation-titles', async () => {
  const p = await fresh();
  for (const [view, title] of Object.entries({ home: 'Ringkasan', tx: 'Mutasi', budget: 'Anggaran', debts: 'Utang & piutang', bills: 'Tagihan', more: 'Pengaturan' })) {
    await clickTab(p, view);
    assert.equal(await p.locator('#pageTitle').innerText(), title);
  }
});

await run('backup-restore', async () => {
  const p = await fresh();
  await addTx(p, { note: '=1+1' });
  await clickTab(p, 'more');
  const downloadEvent = p.waitForEvent('download');
  await p.locator('#backupBtn').click();
  const download = await downloadEvent;
  const path = await download.path();
  const snapshot = JSON.parse(await (await import('node:fs/promises')).readFile(path, 'utf8'));
  assert.equal(snapshot.transactions.length, 1);
  await addTx(p, { note: 'Sementara' });
  const chooserEvent = p.waitForEvent('filechooser');
  await p.locator('#restoreBtn').click();
  const chooser = await chooserEvent;
  await chooser.setFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(snapshot)) });
  await p.locator('[data-act="yes"]').click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('duitku.v1')).transactions.length === 1);
  const csvEvent = p.waitForEvent('download');
  await p.locator('#exportCsvBtn').click();
  const csv = await csvEvent;
  const contents = await (await import('node:fs/promises')).readFile(await csv.path(), 'utf8');
  assert.ok(contents.includes("'=1+1"), 'CSV formula-like notes must be exported as text');
  assert.deepEqual(p.errors, []);
});

await run('sheets-recovery', async () => {
  const p = await fresh();
  await clickTab(p, 'more');
  await p.locator('#openConnBtn').click();
  await p.locator('#sheetsUrl').fill('https://script.google.com/macros/s/QA_FIXTURE/exec');
  await p.locator('#sheetLink').fill('https://docs.google.com/spreadsheets/d/QA_FIXTURE/edit');
  await p.locator('#saveConn').click();
  assert.equal(await p.locator('#openSheetsBtn').count(), 1, 'Configured spreadsheet needs an open action');
  assert.equal(await p.locator('#pullSheetsBtn').count(), 1, 'Restoring a Sheets backup needs an explicit separate action');
  await p.route('https://script.google.com/macros/s/QA_FIXTURE/exec', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { transactions: [], categories: [], budgets: [], bills: [] } }) }));
  await p.locator('#pullSheetsBtn').click();
  assert.ok(await p.locator('[data-act="yes"]').isVisible());
  await p.locator('[data-act="no"]').click();
  assert.deepEqual(p.errors, []);
});

await run('offline', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' });
  contexts.push(ctx);
  const p = await ctx.newPage();
  await p.goto(base);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const fontCached = await p.evaluate(async () => Boolean(await caches.match(new URL('fonts/public-sans-latin.woff2', location.href))));
  assert.ok(fontCached, 'The self-hosted font must be available offline');
  await ctx.setOffline(true);
  await p.reload();
  await p.locator('#fabAdd').click();
  await p.locator('#txAmount').fill('12000');
  await p.locator('#txSave').click();
  assert.equal(await p.locator('#heroOut').innerText(), 'Rp 12.000');
  await p.reload();
  assert.equal(await p.locator('#heroOut').innerText(), 'Rp 12.000');
  await ctx.setOffline(false);
});

await run('untrusted-import', async () => {
  const p = await fresh();
  await p.evaluate(async () => {
    const store = await import('./js/store.js');
    const snapshot = JSON.parse(store.exportJSON());
    snapshot.transactions = [{ id: 't_"><img src=x onerror=window.__xss=true>', type: 'expense', amount: 10000, categoryId: 'c_makan', date: '2026-11-28', note: '<script>not code</script>' }];
    store.replaceAll(snapshot);
  });
  await p.reload();
  assert.equal(await p.locator('img[onerror]').count(), 0, 'Imported IDs must not become HTML');
  assert.ok(!(await p.evaluate(() => window.__xss)));
  assert.match(await p.locator('#recentList').innerText(), /<script>not code<\/script>/);
});

await run('categories-theme', async () => {
  const p = await fresh();
  await clickTab(p, 'more');
  await p.locator('#addCatBtn').click();
  await p.locator('#catName').fill('Kopi & kerja');
  await p.locator('[data-icon="coffee"]').click();
  const scan = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(scan.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) })), []);
  await p.locator('#catSave').click();
  const cat = await p.evaluate(() => JSON.parse(localStorage.getItem('duitku.v1')).categories.find(c => c.name === 'Kopi & kerja'));
  assert.equal(cat.icon, 'coffee');
  await p.locator('#themeBtn').click();
  await p.reload();
  assert.equal(await p.locator('html').getAttribute('data-theme'), 'dark');
  for (const view of ['home', 'tx', 'budget', 'debts', 'bills', 'more']) {
    await clickTab(p, view);
    const darkScan = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(darkScan.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) })), [], `dark ${view}`);
  }
  assert.deepEqual(p.errors, []);
});

await run('keyboard-transactions', async () => {
  const p = await fresh();
  await addTx(p);
  const entry = p.locator('#recentList [data-tx]').first();
  assert.equal(await entry.evaluate(el => el.tagName), 'BUTTON', 'Transaction rows must be keyboard-operable buttons');
  await entry.focus();
  await p.keyboard.press('Enter');
  assert.ok(await p.locator('#txAmount').isVisible());
});

await run('selected-month', async () => {
  const p = await fresh();
  await p.locator('#prevMonth').click();
  await p.locator('#fabAdd').click();
  assert.equal((await p.locator('#txDate').inputValue()).slice(0, 7), '2026-10', 'New transactions should default to the selected month');
});

await run('manual-backup-setting', async () => {
  const p = await fresh();
  let pushes = 0;
  await p.route('https://script.google.com/macros/s/QA_FIXTURE/exec', route => {
    if (JSON.parse(route.request().postData()).action === 'push') pushes++;
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"rows":1}' });
  });
  await p.locator('#syncTopBtn').click();
  await p.locator('#sheetsUrl').fill('https://script.google.com/macros/s/QA_FIXTURE/exec');
  await p.locator('#autoSync').uncheck();
  await p.locator('#saveConn').click();
  await addTx(p);
  await p.waitForTimeout(2800);
  assert.equal(pushes, 0, 'Automatic pushes must respect the auto-backup toggle');
});

await run('budget-copy', async () => {
  const p = await fresh();
  await p.locator('#prevMonth').click();
  await clickTab(p, 'budget');
  await p.locator('#addBudgetBtn').click();
  await p.locator('#budgetAmount').fill('1000000');
  await p.locator('#budgetSave').click();
  await p.locator('#nextMonth').click();
  await p.locator('#addBudgetBtn').click();
  await p.locator('#budgetAmount').fill('2000000');
  await p.locator('#budgetSave').click();
  await p.locator('#copyBudgetBtn').click();
  assert.ok(await p.locator('[data-act="yes"]').isVisible(), 'Copying over existing budgets needs explicit confirmation');
  await p.locator('[data-act="no"]').click();
  assert.match(await p.locator('#budgetOf').innerText(), /2\.000\.000/);
});

await writeFile(new URL('browser-results.json', out), JSON.stringify(results, null, 2));
await Promise.all(contexts.map(ctx => ctx.close()));
await browser.close();
if (results.some(r => r.status === 'fail')) process.exitCode = 1;
