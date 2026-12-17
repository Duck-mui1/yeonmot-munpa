const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const token = process.argv[2];
  const base = 'https://duck-mui1.github.io/yeonmot-munpa/index.html';
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.goto(base + '?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
  await page.evaluate(async (tok) => {
    const regs = await navigator.serviceWorker.getRegistrations();
    for (const r of regs) await r.unregister();
    const ks = await caches.keys();
    for (const k of ks) await caches.delete(k);
    localStorage.setItem('ym.live.session', JSON.stringify({ token: tok }));
  }, token);
  await page.goto(base + '?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(1500);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(1200);
  console.log('VER', await page.evaluate(() => (document.body.innerText.match(/v\d{3}/) || [''])[0]));
  await page.evaluate(() => document.querySelector('[data-codex="dosul"]').click());
  await sleep(1600);
  await page.evaluate(() => { const b = Array.from(document.querySelectorAll('.codex-tab')).find(x => x.innerText.indexOf('강화') >= 0); if (b) b.click(); });
  await sleep(1500);
  await page.screenshot({ path: '/downloads/l560-dosul-enh.png' });
  const info = await page.evaluate(() => {
    const head = Array.from(document.querySelectorAll('#codex-body thead th')).map(t => t.innerText);
    const rows = Array.from(document.querySelectorAll('#codex-body tbody tr')).slice(0, 11).map(r => r.innerText.replace(/\t/g, '|').replace(/\n/g, ' '));
    const w = document.querySelector('.codex-table-wrap');
    const b = document.querySelector('#codex-body');
    return { head, rows, tblSW: w ? w.scrollWidth : null, tblCW: w ? w.clientWidth : null, bodySW: b.scrollWidth, bodyCW: b.clientWidth };
  });
  console.log('ENH', JSON.stringify(info));
  await page.evaluate(() => document.querySelector('[data-codex-back]').click());
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-codex="gear"]').click());
  await sleep(1400);
  await page.evaluate(() => { const b = document.querySelectorAll('.codex-tabs button'); if (b[1]) b[1].click(); });
  await sleep(1200);
  await page.evaluate(() => { const c = Array.from(document.querySelectorAll('.codex-chips .codex-chip')).find(x => x.innerText.indexOf('51') >= 0); if (c) c.click(); });
  await sleep(1200);
  await page.screenshot({ path: '/downloads/l560-gear-orb.png' });
  const g = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('#codex-body tbody tr')).slice(0, 2).map(r => r.innerText.replace(/\t/g, '|').replace(/\n/g, ' '));
    const cr = document.querySelector('.codex-credit');
    return { rows, credit: cr ? cr.innerText.replace(/\n/g, ' / ') : null };
  });
  console.log('GEAR', JSON.stringify(g));
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
