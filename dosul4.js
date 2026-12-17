const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.evaluateOnNewDocument((t) => { if (t) localStorage.setItem('ym.live.session', JSON.stringify({ token: t })); }, process.argv[2] || '');
  await page.goto('http://127.0.0.1:8899/index.html?cb=d562', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(700);
  await page.evaluate(() => document.querySelector('[data-codex="dosul"]').click());
  await sleep(1500);
  const chips = await page.evaluate(() => {
    const box = document.querySelector('.codex-chips--scroll');
    const items = Array.from(box.querySelectorAll('.codex-chip'));
    const tops = Array.from(new Set(items.map(c => Math.round(c.getBoundingClientRect().top))));
    return { count: items.length, rows: tops.length, sw: box.scrollWidth, cw: box.clientWidth };
  });
  console.log('CHIPS', JSON.stringify(chips));
  await page.screenshot({ path: '/downloads/g562-dosul-chips.png' });
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
