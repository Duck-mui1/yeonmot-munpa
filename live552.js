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
  await page.screenshot({ path: '/downloads/l552-home.png' });
  await page.evaluate(() => document.querySelector('[data-codex="gear"]').click());
  await sleep(1800);
  await page.screenshot({ path: '/downloads/l552-calc.png' });
  const calcText = await page.evaluate(() => {
    const c = document.querySelector('#codex-body .codex-sum');
    const out = document.querySelector('#codex-body .codex-calc__out');
    return (c ? c.innerText.replace(/\n/g, ' ') : '') + ' || ' + (out ? out.innerText.replace(/\n/g, ' ') : '');
  });
  console.log('CALC', JSON.stringify(calcText));
  await page.evaluate(() => { const b = document.querySelectorAll('.codex-tabs button'); if (b[1]) b[1].click(); });
  await sleep(1500);
  await page.evaluate(() => {
    const tr = document.querySelector('#codex-body tr[data-gear-goto]');
    if (tr) tr.scrollIntoView({ block: 'center' });
  });
  await sleep(600);
  await page.screenshot({ path: '/downloads/l552-enhopen.png' });
  const rowTxt = await page.evaluate(() => {
    const tr = document.querySelector('#codex-body tr[data-gear-goto]');
    return tr ? tr.innerText.replace(/\n/g, ' ') : 'none';
  });
  console.log('OPENROW', JSON.stringify(rowTxt));
  await page.evaluate(() => document.querySelector('[data-codex-back]').click());
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-codex="monster"]').click());
  await sleep(2200);
  await page.screenshot({ path: '/downloads/l552-mon.png' });
  await page.screenshot({ path: '/downloads/l552-mon-zoom.png', clip: { x: 0, y: 250, width: 390, height: 380 } });
  const mon = await page.evaluate(() => ({
    total: document.querySelectorAll('#codex-body .codex-mon').length,
    sw: document.querySelector('#codex-body').scrollWidth,
    cw: document.querySelector('#codex-body').clientWidth,
    sample: Array.from(document.querySelectorAll('#codex-body .codex-mon')).slice(0, 3).map(r => r.innerText.replace(/\n/g, ' '))
  }));
  console.log('MON', JSON.stringify(mon));
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
