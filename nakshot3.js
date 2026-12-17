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
  await page.goto('http://127.0.0.1:8899/index.html?cb=nak' + Date.now(), { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(1200);
  await page.evaluate(() => document.querySelector('[data-tab="codex"]').click());
  await sleep(900);
  await page.evaluate(() => document.querySelector('[data-codex="field"]').click());
  await sleep(1400);
  await page.evaluate(() => document.querySelector('[data-field-cat="nakwha"]').click());
  await sleep(1200);
  await page.screenshot({ path: '/downloads/nak_list_v595.png' });
  const rows = await page.evaluate(() => Array.from(document.querySelectorAll('.codex-mon')).map(r => r.innerText.replace(/\n/g,' | ')));
  console.log('LIST', JSON.stringify(rows));
  for (const [i, name] of [[0,'jeonjang'],[1,'simcheo']]) {
    await page.evaluate((k) => { const el = document.querySelectorAll('.codex-mon')[k]; if (el) el.click(); }, i);
    await sleep(1200);
    const info = await page.evaluate(() => {
      const c = document.querySelector('.codex-modal__card');
      if (!c) return null;
      return { title: (c.querySelector('.codex-modal__title')||{}).innerText,
               rows: Array.from(c.querySelectorAll('.zone-row')).map(r => r.innerText.replace(/\n/g,' | ')) };
    });
    console.log(name, JSON.stringify(info));
    await page.screenshot({ path: '/downloads/nak_modal_' + name + '.png' });
    await page.evaluate(() => { const x = document.querySelector('.codex-modal__x'); if (x) x.click(); });
    await sleep(700);
  }
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
