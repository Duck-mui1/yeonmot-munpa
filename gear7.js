const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.evaluateOnNewDocument((t) => { if (t) localStorage.setItem('ym.live.session', JSON.stringify({ token: t })); }, process.argv[2] || '');
  await page.goto('http://127.0.0.1:8899/index.html?cb=g559', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(700);
  await page.evaluate(() => document.querySelector('[data-codex="gear"]').click());
  await sleep(1200);
  await page.evaluate(() => { const b = document.querySelectorAll('.codex-tabs button'); if (b[1]) b[1].click(); });
  await sleep(1200);
  await page.evaluate(() => { const c = Array.from(document.querySelectorAll('.codex-chips .codex-chip')).find(x => x.innerText.indexOf('51') >= 0); if (c) c.click(); });
  await sleep(1300);
  const info = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('#codex-body tbody tr')).slice(0, 3).map(r => r.innerText.replace(/\t/g, '|'));
    const imgs = Array.from(document.querySelectorAll('#codex-body tbody img')).slice(0, 6).map(i => ({ src: i.getAttribute('src'), w: i.naturalWidth, h: i.naturalHeight, cw: Math.round(i.getBoundingClientRect().width) }));
    const cr = document.querySelector('.codex-credit');
    return { rows, imgs, credit: cr ? cr.innerText.replace(/\n/g, ' / ') : null };
  });
  console.log('INFO', JSON.stringify(info));
  await page.screenshot({ path: '/downloads/g559-orb.png' });
  await page.evaluate(() => { const c = document.querySelector('.codex-credit'); if (c) c.scrollIntoView({ block: 'center' }); });
  await sleep(400);
  await page.screenshot({ path: '/downloads/g559-credit.png' });
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
