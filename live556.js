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
  const W = async (label) => {
    const m = await page.evaluate(() => {
      const b = document.querySelector('#codex-body');
      const w = document.querySelector('.codex-table-wrap');
      return { bodySW: b.scrollWidth, bodyCW: b.clientWidth, docSW: document.documentElement.scrollWidth, docCW: document.documentElement.clientWidth, tblSW: w ? w.scrollWidth : null, tblCW: w ? w.clientWidth : null };
    });
    console.log(label, JSON.stringify(m));
  };
  console.log('VER', await page.evaluate(() => (document.body.innerText.match(/v\d{3}/) || [''])[0]));
  await W('HOME');
  await page.evaluate(() => document.querySelector('[data-codex="gear"]').click());
  await sleep(1600);
  await page.evaluate(() => { const b = document.querySelectorAll('.codex-tabs button'); if (b[1]) b[1].click(); });
  await sleep(1400);
  await W('GEAR_ENH');
  await page.screenshot({ path: '/downloads/l556-gear.png' });
  const head = await page.evaluate(() => Array.from(document.querySelectorAll('#codex-body thead th')).map(t => t.innerText));
  const open = await page.evaluate(() => Array.from(document.querySelectorAll('#codex-body tr[data-gear-goto]')).slice(0, 2).map(r => r.innerText.replace(/\t/g, ' / ').replace(/\n/g, ' ')));
  console.log('HEAD', JSON.stringify(head), 'OPEN', JSON.stringify(open));
  await page.evaluate(() => document.querySelector('[data-codex-back]').click());
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-codex="dosul"]').click());
  await sleep(1800);
  await W('DOSUL');
  await page.screenshot({ path: '/downloads/l556-dosul.png' });
  await page.evaluate(() => document.querySelector('[data-codex-back]').click());
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-codex="monster"]').click());
  await sleep(2000);
  await W('MONSTER');
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
