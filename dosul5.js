const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://127.0.0.1:8899/index.html?cb=f567', { waitUntil: 'networkidle2', timeout: 45000 });
  await p.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(800);
  await p.evaluate(() => document.querySelector('[data-tab="codex"]').click()); await sleep(700);
  await p.evaluate(() => document.querySelector('[data-codex="dosul"]').click()); await sleep(900);
  await p.evaluate(() => document.querySelector('[data-dosul-tab="enh"]').click()); await sleep(900);
  const info = await p.evaluate(() => {
    const img = document.querySelector('.mat-inline__ic');
    const tbl = document.querySelector('.gear-table') || document.querySelector('table');
    return { iconSrc: img ? img.getAttribute('src') : null,
      iconBox: img ? [img.clientWidth, img.clientHeight, img.naturalWidth] : null,
      rows: Array.from(document.querySelectorAll('tr')).slice(0,4).map(r=>r.innerText.replace(/\n/g,' | ')),
      w: tbl ? [tbl.scrollWidth, tbl.clientWidth] : null,
      body: [document.body.scrollWidth, document.body.clientWidth] };
  });
  console.log('INFO', JSON.stringify(info));
  const card = await p.evaluate(() => { const c=document.querySelector('.menu-card'); if(c) c.scrollIntoView(); return !!c; });
  await sleep(400);
  await p.screenshot({ path: '/downloads/g567-dosul-enh.png' });
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
