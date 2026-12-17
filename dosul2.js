const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.evaluateOnNewDocument((t) => { if (t) localStorage.setItem('ym.live.session', JSON.stringify({ token: t })); }, process.argv[2] || '');
  await page.goto('http://127.0.0.1:8899/index.html?cb=d560', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(700);
  await page.evaluate(() => document.querySelector('[data-codex="dosul"]').click());
  await sleep(1500);
  const tabs = await page.evaluate(() => Array.from(document.querySelectorAll('.codex-tabs .codex-tab')).map(b => b.innerText));
  console.log('TABS', JSON.stringify(tabs));
  await page.evaluate(() => { const b = Array.from(document.querySelectorAll('.codex-tab')).find(x => x.innerText.indexOf('강화') >= 0); if (b) b.click(); });
  await sleep(1400);
  const info = await page.evaluate(() => {
    const head = Array.from(document.querySelectorAll('#codex-body thead th')).map(t => t.innerText);
    const rows = Array.from(document.querySelectorAll('#codex-body tbody tr')).slice(0, 12).map(r => r.innerText.replace(/\t/g, '|'));
    const w = document.querySelector('.codex-table-wrap');
    return { head, rows, sw: w ? w.scrollWidth : null, cw: w ? w.clientWidth : null };
  });
  console.log('ENH', JSON.stringify(info));
  await page.screenshot({ path: '/downloads/g560-dosul-enh.png' });
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
