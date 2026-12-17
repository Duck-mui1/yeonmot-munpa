const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await page.evaluateOnNewDocument((t) => { if (t) localStorage.setItem('ym.live.session', JSON.stringify({ token: t })); }, process.argv[2] || '');
  await page.goto('http://127.0.0.1:8899/index.html?cb=p549', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(1000);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(1200);
  const t = await page.evaluate(() => (document.querySelector('.codex-lead') || {}).innerText || 'NONE');
  console.log('LEAD', t);
  await page.screenshot({ path: '/downloads/p549-home.png' });
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
