import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

// Isolated sample records for screenshots only; never added to production data.
const out = new URL('../artifacts/', import.meta.url);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, timezoneId: 'Asia/Jakarta', locale: 'id-ID', serviceWorkers: 'block' });
  const p = await ctx.newPage();
  await p.clock.install({ time: new Date('2026-11-28T10:00:00+07:00') });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto('http://127.0.0.1:4173/');
  await p.evaluate(async () => {
    const s = await import('./js/store.js');
    const samples = [
      ['income',9800000,'c_gaji','Gaji November','2026-11-25'],
      ['income',2500000,'c_klien','Proyek video','2026-11-20'],
      ['expense',185000,'c_belanja','Belanja mingguan','2026-11-28'],
      ['expense',42000,'c_makan','Makan siang','2026-11-28'],
      ['expense',350000,'c_tagihan','Internet rumah','2026-11-27'],
      ['expense',125000,'c_trans','Bensin','2026-11-26'],
      ['expense',2500000,'c_rumah','Sewa bulanan','2026-11-25'],
      ['expense',680000,'c_makan','Makan & minum','2026-11-18'],
      ['expense',165000,'c_hiburan','Langganan hiburan','2026-11-15'],
      ['expense',450000,'c_belanja','Kebutuhan rumah','2026-11-14'],
      ['expense',325000,'c_trans','Transport harian','2026-11-12'],
    ];
    for (const [type,amount,categoryId,note,date] of samples) s.addTx({type,amount,categoryId,note,date});
    for (let m = 6; m <= 10; m++) {
      const key = `2026-${String(m).padStart(2,'0')}`;
      s.addTx({type:'income',amount:8000000+(m%3)*1200000,categoryId:'c_gaji',note:'Pemasukan contoh',date:`${key}-25`});
      s.addTx({type:'expense',amount:4200000+(m%3)*450000,categoryId:'c_lain',note:'Pengeluaran contoh',date:`${key}-20`});
    }
    s.setBudget('2026-11','c_makan',1500000);
    s.setBudget('2026-11','c_trans',750000);
    s.setBudget('2026-11','c_belanja',1000000);
    s.setBudget('2026-11','c_rumah',2500000);
    s.setBudget('2026-11','c_tagihan',750000);
    s.setBudget('2026-11','c_hiburan',300000);
    s.addBill({name:'Internet rumah',amount:350000,categoryId:'c_tagihan',dueDate:'2026-12-05',frequency:'monthly'});
    s.save(true);
  });
  await p.reload();
  await p.evaluate(() => { document.querySelector('#pageDescription').textContent='Data contoh — bukan catatan keuangan pengguna.'; });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: new URL('duitku-desktop-demo.png', out).pathname, fullPage: true });
  const layout = [];
  for (const width of [320,390,768,1024,1440]) {
    await p.setViewportSize({ width, height: 900 });
    const row = await p.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, cards: [...document.querySelectorAll('[data-view="home"]>.block,.statement,.metrics')].map(e => { const r=e.getBoundingClientRect();return { cls:e.className,x:r.x,y:r.y,w:r.width,h:r.height }; }) }));
    assert.ok(row.scrollWidth <= width, `Overflow at ${width}`);
    assert.ok(row.cards.every(r => r.x >= 0 && r.x+r.w <= width+1), `Card outside viewport at ${width}`);
    layout.push(row);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: new URL('duitku-mobile-demo.png', out).pathname, fullPage: true });
  await p.locator('#themeBtn').click();
  await p.screenshot({ path: new URL('duitku-mobile-dark-demo.png', out).pathname, fullPage: true });
  assert.deepEqual(errors, []);
  await writeFile(new URL('layout-measurements.json', out), JSON.stringify(layout,null,2));
  console.log(JSON.stringify({ screenshots: ['duitku-desktop-demo.png','duitku-mobile-demo.png','duitku-mobile-dark-demo.png'], viewports: layout.map(x=>x.width), errors },null,2));
  await ctx.close();
} finally { await browser.close(); }
