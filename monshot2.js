const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.evaluateOnNewDocument((t) => { if (t) localStorage.setItem('ym.live.session', JSON.stringify({ token: t })); }, process.argv[2] || '');
  await page.goto('http://127.0.0.1:8899/index.html?cb=mon550b', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(800);
  await page.screenshot({ path: '/downloads/p550-home.png' });
  await page.evaluate(() => document.querySelector('[data-codex="monster"]').click());
  await sleep(2000);
  await page.screenshot({ path: '/downloads/p550-mon.png' });
  const info = await page.evaluate(() => {
    const b = document.querySelector('#codex-body');
    const bands = Array.from(document.querySelectorAll('.codex-band__title')).map(x => x.innerText.replace(/\n/g, ' '));
    const rows = Array.from(document.querySelectorAll('#codex-body .codex-mon')).slice(0, 5);
    const imgs = Array.from(document.querySelectorAll('#codex-body .codex-mon img')).slice(0, 5);
    return {
      sw: b.scrollWidth, cw: b.clientWidth, bands,
      total: document.querySelectorAll('#codex-body .codex-mon').length,
      sample: rows.map(r => r.innerText.replace(/\n/g, ' ')),
      imgSizes: imgs.map(i => { const r = i.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), i.naturalWidth]; })
    };
  });
  console.log('INFO', JSON.stringify(info));
  await page.screenshot({ path: '/downloads/p550-mon-zoom.png', clip: { x: 0, y: 240, width: 390, height: 400 } });
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
