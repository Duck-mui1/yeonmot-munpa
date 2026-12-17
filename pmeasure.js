const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await page.evaluateOnNewDocument((t) => { if (t) localStorage.setItem('ym.live.session', JSON.stringify({ token: t })); }, process.argv[2] || '');
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.goto('http://127.0.0.1:8899/index.html?cb=p548', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(1000);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-codex="gear"]').click());
  await sleep(1400);
  const m = await page.evaluate(() => {
    const b = document.querySelector('#codex-body');
    return { sw: b.scrollWidth, cw: b.clientWidth, ver: (document.body.innerText.match(/v\d{3}/)||[''])[0] };
  });
  console.log('GEARCALC', JSON.stringify(m));
  await page.screenshot({ path: '/downloads/p548-gearcalc.png' });
  await page.evaluate(() => { const b = document.querySelectorAll('.codex-tabs button'); if (b[1]) b[1].click(); });
  await sleep(1400);
  const m2 = await page.evaluate(() => {
    const b = document.querySelector('#codex-body');
    const t = document.querySelector('#codex-body table');
    return { sw: b.scrollWidth, cw: b.clientWidth, tableW: t ? Math.round(t.getBoundingClientRect().width) : null };
  });
  console.log('ENHTAB', JSON.stringify(m2));
  await page.screenshot({ path: '/downloads/p548-enh.png' });
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
