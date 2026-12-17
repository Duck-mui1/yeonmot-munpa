const puppeteer = require('puppeteer-core');
const fs = require('fs');

(async () => {
  const token = process.argv[2];
  const out = process.argv[3];
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await page.evaluateOnNewDocument((tok) => localStorage.setItem('ym.live.session', JSON.stringify({ token: tok })), token);
  await page.goto('http://127.0.0.1:8899/index.html?cb=card', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await page.click('[data-tab="codex"]');
  await new Promise(r => setTimeout(r, 1000));
  const el = await page.$('[data-codex="monster"]');
  await el.screenshot({ path: out });
  await browser.close();
  console.log('saved', out);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
