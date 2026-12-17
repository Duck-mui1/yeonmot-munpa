const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.evaluateOnNewDocument((t) => { if (t) localStorage.setItem('ym.live.session', JSON.stringify({ token: t })); }, process.argv[2] || '');
  await page.goto('http://127.0.0.1:8899/index.html?cb=g554', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(700);
  await page.evaluate(() => document.querySelector('[data-codex="gear"]').click());
  await sleep(1200);
  await page.evaluate(() => { const b = document.querySelectorAll('.codex-tabs button'); if (b[1]) b[1].click(); });
  await sleep(1300);
  const t1 = await page.evaluate(() => ({
    head: Array.from(document.querySelectorAll('#codex-body thead th')).map(t => t.innerText),
    rows: Array.from(document.querySelectorAll('#codex-body tbody tr')).slice(0, 2).map(r => r.innerText.replace(/\t/g, ' / ').replace(/\n/g, ' ')),
    open: Array.from(document.querySelectorAll('#codex-body tr[data-gear-goto]')).slice(0, 2).map(r => r.innerText.replace(/\t/g, ' / ').replace(/\n/g, ' '))
  }));
  console.log('LEGENDARY', JSON.stringify(t1));
  await page.evaluate(() => { const c = Array.from(document.querySelectorAll('.codex-chips .codex-chip')).find(x => x.innerText.indexOf('51') >= 0); if (c) c.click(); });
  await sleep(1200);
  const t2 = await page.evaluate(() => Array.from(document.querySelectorAll('#codex-body tbody tr')).slice(0, 2).map(r => r.innerText.replace(/\t/g, ' / ').replace(/\n/g, ' ')));
  console.log('HIGH', JSON.stringify(t2));
  await page.evaluate(() => { const g = document.querySelector('[data-gear-grade="Normal"]'); if (g) g.click(); });
  await sleep(1200);
  await page.evaluate(() => { const b = document.querySelectorAll('.codex-tabs button'); if (b[1]) b[1].click(); });
  await sleep(1200);
  const t3 = await page.evaluate(() => ({
    head: Array.from(document.querySelectorAll('#codex-body thead th')).map(t => t.innerText),
    open: Array.from(document.querySelectorAll('#codex-body tr[data-gear-goto]')).slice(0, 1).map(r => r.innerText.replace(/\t/g, ' / ').replace(/\n/g, ' '))
  }));
  console.log('NORMAL', JSON.stringify(t3));
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
