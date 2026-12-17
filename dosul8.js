const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://127.0.0.1:8911/index.html?cb=f574a', { waitUntil: 'domcontentloaded', timeout: 40000 });
  await p.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(600);
  await p.evaluate(() => document.querySelector('[data-tab="codex"]').click()); await sleep(500);
  await p.evaluate(() => document.querySelector('[data-codex="dosul"]').click()); await sleep(700);
  console.log('skill tiles', await p.evaluate(() => document.querySelectorAll('[data-skill-id]').length));
  await p.evaluate(() => document.querySelector('[data-skill-id="1070051"]').click()); await sleep(800);
  const info = await p.evaluate(() => {
    const card = document.querySelector('.codex-modal__card');
    const tbls = document.querySelectorAll('.codex-modal table');
    const rows = tbls[1] ? tbls[1].querySelectorAll('tbody tr').length : 0;
    return { cardW: card ? [card.clientWidth, card.scrollWidth] : null,
             bodyW: [document.body.scrollWidth, document.body.clientWidth],
             tables: tbls.length, lvRows: rows,
             head: tbls[1] ? Array.from(tbls[1].querySelectorAll('th')).map(t=>t.innerText) : null,
             r1: tbls[1] ? tbls[1].querySelectorAll('tbody tr')[0].innerText.replace(/\n/g,'|') : null,
             r100: tbls[1] ? tbls[1].querySelectorAll('tbody tr')[99].innerText.replace(/\n/g,'|') : null };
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
