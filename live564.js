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
  await page.evaluate(() => document.querySelector('[data-codex="field"]').click());
  await sleep(1500);
  await page.screenshot({ path: '/downloads/l564-field.png' });
  const f = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('#codex-body .codex-mon')).slice(0, 6).map(r => r.innerText.replace(/\n/g, ' '));
    const b = document.querySelector('#codex-body');
    return { rows, count: document.querySelectorAll('#codex-body .codex-mon').length, sw: b.scrollWidth, cw: b.clientWidth };
  });
  console.log('FIELD', JSON.stringify(f));
  await page.evaluate(() => document.querySelector('[data-codex-back]').click());
  await sleep(800);
  await page.evaluate(() => document.querySelector('[data-codex="dosul"]').click());
  await sleep(1400);
  await page.evaluate(() => { const b = Array.from(document.querySelectorAll('.codex-tab')).find(x => x.innerText.indexOf('강화') >= 0); if (b) b.click(); });
  await sleep(1400);
  await page.screenshot({ path: '/downloads/l564-dosul-enh.png' });
  const d = await page.evaluate(() => Array.from(document.querySelectorAll('#codex-body tbody tr')).slice(9, 11).map(r => r.innerText.replace(/\t/g, '|').replace(/\n/g, ' ')));
  console.log('DOSULENH', JSON.stringify(d));
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
