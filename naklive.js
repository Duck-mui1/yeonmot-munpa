const puppeteer = require('puppeteer-core');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const tok = fs.readFileSync('/tmp/stokB','utf8').trim();
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 1500, deviceScaleFactor: 2, isMobile: true });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.evaluateOnNewDocument((t) => { if (t) localStorage.setItem('ym.live.session', JSON.stringify({ token: t })); }, tok);
  await page.goto('https://duck-mui1.github.io/yeonmot-munpa/index.html?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 40000 });
  await sleep(1500);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(1000);
  await page.evaluate(() => document.querySelector('[data-codex="field"]').click());
  await sleep(1600);
  await page.evaluate(() => document.querySelector('[data-field-cat="nakwha"]').click());
  await sleep(1200);
  const ver = await page.evaluate(() => (document.querySelector('.app-ver')||{}).textContent || document.body.innerText.match(/v\d{3}/)?.[0]);
  console.log('VER', ver);
  await page.evaluate(() => { const el = document.querySelectorAll('.codex-mon')[0]; if (el) el.click(); });
  await sleep(1400);
  const info = await page.evaluate(() => {
    const c = document.querySelector('.codex-modal__card');
    return c ? Array.from(c.querySelectorAll('.zone-row')).map(r => r.innerText.replace(/\n/g,' | ')) : null;
  });
  console.log('LIVE 전장', JSON.stringify(info));
  await page.screenshot({ path: '/downloads/nak_live_jeonjang.png' });
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
