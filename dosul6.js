const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 900, deviceScaleFactor: 2, isMobile: true });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://127.0.0.1:8899/index.html?cb=f567b', { waitUntil: 'networkidle2', timeout: 45000 });
  await p.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await sleep(600);
  await p.evaluate(() => document.querySelector('[data-tab="codex"]').click()); await sleep(600);
  await p.evaluate(() => document.querySelector('[data-codex="dosul"]').click()); await sleep(800);
  await p.evaluate(() => document.querySelector('[data-dosul-tab="enh"]').click()); await sleep(1200);
  const info = await p.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('img.mat-inline__ic'));
    const target = imgs.find(i => i.getAttribute('src').includes('dosul_scroll'));
    if (target) { try { await target.decode(); } catch (e) {} target.scrollIntoView({ block: 'center' }); }
    await new Promise(r => setTimeout(r, 500));
    const t = document.querySelector('table');
    return { found: !!target, box: target ? [target.clientWidth, target.clientHeight, target.naturalWidth] : null,
      rows: Array.from(document.querySelectorAll('tr')).slice(0,3).map(r=>r.innerText.replace(/\n/g,' | ')),
      tblW: t ? [t.scrollWidth, t.clientWidth] : null, bodyW: [document.body.scrollWidth, document.body.clientWidth],
      topScreen: (document.querySelector('.screen__title')||{}).innerText };
  });
  console.log('INFO', JSON.stringify(info));
  await p.screenshot({ path: '/downloads/g567-dosul-enh.png' });
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
