const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true });
  await page.evaluateOnNewDocument((t) => { if (t) localStorage.setItem('ym.live.session', JSON.stringify({ token: t })); }, process.argv[2] || '');
  await page.goto('http://127.0.0.1:8899/index.html?cb=g552b', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(700);
  await page.evaluate(() => document.querySelector('[data-codex="gear"]').click());
  await sleep(1200);
  await page.evaluate(() => { const b = document.querySelectorAll('.codex-tabs button'); if (b[1]) b[1].click(); });
  await sleep(1300);
  const y = await page.evaluate(() => {
    const tr = document.querySelector('#codex-body tr[data-gear-goto]');
    if (!tr) return 0;
    tr.scrollIntoView({ block: 'center' });
    return Math.round(tr.getBoundingClientRect().top);
  });
  await sleep(500);
  console.log('ROWTOP', y);
  await page.screenshot({ path: '/downloads/g552-openrow.png' });
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
