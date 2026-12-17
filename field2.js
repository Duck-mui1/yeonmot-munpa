const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.evaluateOnNewDocument((t) => { if (t) localStorage.setItem('ym.live.session', JSON.stringify({ token: t })); }, process.argv[2] || '');
  await page.goto('http://127.0.0.1:8899/index.html?cb=f566', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(800);
  await page.evaluate(() => document.querySelector('[data-codex="field"]').click());
  await sleep(1400);
  const withMon = await page.evaluate(() => document.querySelectorAll('[data-zone-mon]').length);
  console.log('ZONES_WITH_MON', withMon);
  await page.evaluate(() => { const el = document.querySelector('[data-zone-mon]'); if (el) el.click(); });
  await sleep(1200);
  const info = await page.evaluate(() => {
    const m = document.querySelector('.codex-modal__card');
    if (!m) return { modal: false };
    return { modal: true, title: (m.querySelector('.codex-modal__title')||{}).innerText,
      meta: (m.querySelector('.codex-modal__meta')||{}).innerText,
      rows: Array.from(m.querySelectorAll('.codex-mon')).slice(0, 4).map(r => r.innerText.replace(/\n/g, ' ')),
      count: m.querySelectorAll('.codex-mon').length };
  });
  console.log('MODAL', JSON.stringify(info));
  await page.screenshot({ path: '/downloads/g566-zone-mon.png' });
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
