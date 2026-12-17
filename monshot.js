const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true });
  await page.evaluateOnNewDocument((t) => { if (t) localStorage.setItem('ym.live.session', JSON.stringify({ token: t })); }, process.argv[2] || '');
  await page.goto('http://127.0.0.1:8899/index.html?cb=mon550', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(900);
  await page.screenshot({ path: '/downloads/p550-home.png' });
  await page.evaluate(() => document.querySelector('[data-codex="monster"]').click());
  await sleep(1800);
  await page.screenshot({ path: '/downloads/p550-mon.png' });
  const info = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('#codex-body .codex-mon')).slice(0, 6);
    return rows.map(r => {
      const ic = r.querySelector('img');
      const rect = ic ? ic.getBoundingClientRect() : null;
      return { text: r.innerText.replace(/\n/g, ' '), w: rect ? Math.round(rect.width) : null, h: rect ? Math.round(rect.height) : null, fit: ic ? getComputedStyle(ic).objectFit : null };
    });
  });
  console.log('ROWS', JSON.stringify(info));
  await page.screenshot({ path: '/downloads/p550-mon-zoom.png', clip: { x: 0, y: 300, width: 390, height: 330 } });
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
