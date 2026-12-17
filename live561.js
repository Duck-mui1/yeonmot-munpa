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
  await page.evaluate(() => { const c = document.querySelector('[data-skill-id]'); if (c) c.click(); });
  await sleep(1300);
  const info = await page.evaluate(() => {
    const m = document.querySelector('.codex-modal__card');
    if (!m) return { modal: false };
    return { modal: true, title: (m.querySelector('.codex-modal__title')||{}).innerText,
      meta: (m.querySelector('.codex-modal__meta')||{}).innerText,
      rowCount: m.querySelectorAll('tbody tr').length,
      last: Array.from(m.querySelectorAll('tbody tr')).slice(-1).map(r => r.innerText.replace(/\t/g,'|')) };
  });
  console.log('MODAL', JSON.stringify(info));
  await page.screenshot({ path: '/downloads/l561-dosul-detail.png' });
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
