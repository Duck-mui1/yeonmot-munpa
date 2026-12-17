const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.evaluateOnNewDocument((t) => { if (t) localStorage.setItem('ym.live.session', JSON.stringify({ token: t })); }, process.argv[2] || '');
  await page.goto('http://127.0.0.1:8899/index.html?cb=g552', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(800);
  await page.evaluate(() => document.querySelector('[data-codex="gear"]').click());
  await sleep(1500);
  await page.screenshot({ path: '/downloads/g552-calc.png' });
  const calc = await page.evaluate(() => (document.querySelector('#codex-body .menu-card') || {}).innerText || '');
  console.log('CALC', JSON.stringify(calc.replace(/\n/g, ' | ')));
  await page.evaluate(() => { const b = document.querySelectorAll('.codex-tabs button'); if (b[1]) b[1].click(); });
  await sleep(1500);
  await page.screenshot({ path: '/downloads/g552-enh.png' });
  const rows = await page.evaluate(() => Array.from(document.querySelectorAll('#codex-body tr')).slice(0, 13).map(r => r.innerText.replace(/\t/g, ' / ').replace(/\n/g, ' ')));
  console.log('ROWS', JSON.stringify(rows));
  const openRow = await page.evaluate(() => {
    const tr = document.querySelector('#codex-body tr[data-gear-goto]');
    if (!tr) return 'none';
    const txt = tr.innerText.replace(/\n/g, ' ');
    tr.click();
    return txt;
  });
  await sleep(1200);
  const tabNow = await page.evaluate(() => { const on = document.querySelector('.codex-tabs .is-active'); return on ? on.innerText : 'none'; });
  console.log('OPENROW', JSON.stringify(openRow), 'TABNOW', JSON.stringify(tabNow));
  await page.screenshot({ path: '/downloads/g552-afterclick.png' });
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
