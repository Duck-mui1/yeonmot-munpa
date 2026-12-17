const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true });
  await page.goto('http://127.0.0.1:8899/index.html?cb=g556', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(700);
  await page.evaluate(() => document.querySelector('[data-codex="gear"]').click());
  await sleep(1100);
  await page.evaluate(() => { const b = document.querySelectorAll('.codex-tabs button'); if (b[1]) b[1].click(); });
  await sleep(1300);
  const t = await page.evaluate(() => {
    const w = document.querySelector('.codex-table-wrap');
    const tb = document.querySelector('.codex-table');
    return {
      head: Array.from(document.querySelectorAll('#codex-body thead th')).map(x => x.innerText),
      rows: Array.from(document.querySelectorAll('#codex-body tbody tr')).slice(0, 2).map(r => r.innerText.replace(/\t/g, '|')),
      open: Array.from(document.querySelectorAll('#codex-body tr[data-gear-goto]')).slice(0, 2).map(r => r.innerText.replace(/\t/g, '|')),
      wrapSW: w ? w.scrollWidth : null, wrapCW: w ? w.clientWidth : null, tableW: tb ? Math.round(tb.getBoundingClientRect().width) : null
    };
  });
  console.log('T', JSON.stringify(t));
  await page.screenshot({ path: '/downloads/p556-gear.png' });
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
