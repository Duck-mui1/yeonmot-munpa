const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TOK = process.env.TOK;
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://127.0.0.1:8911/index.html?cb=f574b', { waitUntil: 'domcontentloaded', timeout: 40000 });
  await p.evaluate((t) => { localStorage.setItem('ym.live.session', JSON.stringify({ token: t, member: { nickname: 'AI오리1' } })); }, TOK);
  await p.goto('http://127.0.0.1:8911/index.html?cb=f574c', { waitUntil: 'domcontentloaded', timeout: 40000 });
  await p.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(1200);
  await p.evaluate(() => document.querySelector('[data-tab="codex"]').click()); await sleep(500);
  await p.evaluate(() => document.querySelector('[data-codex="dosul"]').click()); await sleep(700);
  await p.evaluate(() => document.querySelector('[data-skill-id="1070051"]').click()); await sleep(800);
  const info = await p.evaluate(() => {
    const card = document.querySelector('.codex-modal__card');
    return { cardW: card ? [card.clientWidth, card.scrollWidth, card.scrollHeight] : null,
             bodyW: [document.body.scrollWidth, document.body.clientWidth] };
  });
  console.log('INFO', JSON.stringify(info));
  await p.screenshot({ path: '/downloads/v574-dosul-top.png' });
  await p.evaluate(() => { const t = document.querySelectorAll('.codex-modal table')[1]; if (t) t.scrollIntoView({block:'start'}); });
  await sleep(400);
  await p.screenshot({ path: '/downloads/v574-dosul-lv.png' });
  await p.evaluate(() => { const c = document.querySelector('.codex-modal__card'); if (c) c.scrollTop = c.scrollHeight; });
  await sleep(400);
  await p.screenshot({ path: '/downloads/v574-dosul-bottom.png' });
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
