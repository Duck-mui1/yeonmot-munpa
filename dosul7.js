const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://127.0.0.1:8901/index.html?cb=f567c', { waitUntil: 'domcontentloaded', timeout: 40000 });
  await p.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(500);
  await p.evaluate(() => document.querySelector('[data-tab="codex"]').click()); await sleep(500);
  await p.evaluate(() => document.querySelector('[data-codex="dosul"]').click()); await sleep(700);
  await p.evaluate(() => document.querySelector('[data-dosul-tab="enh"]').click()); await sleep(1000);
  const info = await p.evaluate(async () => {
    const t = Array.from(document.querySelectorAll('img.mat-inline__ic')).find(i => (i.getAttribute('src')||'').includes('tmp_dosul_manual'));
    if (t) { try { await t.decode(); } catch(e){} }
    const tbl = document.querySelector('table');
    return { found: !!t, box: t ? [t.clientWidth, t.clientHeight, t.naturalWidth] : null,
      row: (document.querySelectorAll('tr')[1]||{}).innerText,
      tblW: tbl ? [tbl.scrollWidth, tbl.clientWidth] : null, bodyW: [document.body.scrollWidth, document.body.clientWidth] };
  });
  console.log('INFO', JSON.stringify(info));
  await p.evaluate(() => { const c = document.querySelector('.menu-card'); if (c) c.scrollIntoView({block:'start'}); });
  await sleep(400);
  await p.screenshot({ path: '/downloads/g567-dosul-enh.png' });
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
