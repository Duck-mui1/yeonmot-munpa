const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const out = process.argv[2];
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.goto('http://127.0.0.1:8899/index.html?cb=nak' + Date.now(), { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(800);
  await page.evaluate(() => document.querySelector('[data-codex="field"]').click());
  await sleep(1200);
  await page.evaluate(() => document.querySelector('[data-field-cat="nakwha"]').click());
  await sleep(1000);
  await page.evaluate(() => { const el = document.querySelector('.codex-mon'); if (el) el.scrollIntoView({block:'center'}); });
  await sleep(600);
  const rows = await page.evaluate(() => Array.from(document.querySelectorAll('.codex-mon')).map(r => r.innerText.replace(/\n/g,' | ')));
  console.log(JSON.stringify(rows));
  const box = await page.$('.codex-mons');
  if (box) { await box.screenshot({ path: out }); } else { await page.screenshot({ path: out }); }
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
