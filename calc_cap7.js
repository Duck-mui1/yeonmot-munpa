const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://127.0.0.1:8911/index.html?cb=t7', { waitUntil: 'domcontentloaded', timeout: 40000 });
  await sleep(1500);
  // trial: click 체험판 button, wait, then hide only the auth gate
  await p.evaluate(() => { const t=[...document.querySelectorAll('button')].find(b=>/체험/.test(b.innerText)); if(t) t.click(); });
  await sleep(2500);
  await p.evaluate(() => { const a = document.querySelector('#auth-view'); if (a) a.style.display = 'none'; });
  await p.evaluate(() => { const t = document.querySelector('[data-tab="dosul"]'); if (t) t.click(); });
  await sleep(2500);
  const st = await p.evaluate(() => {
    const sec = document.querySelector('#screen-dosul');
    const r = sec ? sec.getBoundingClientRect() : null;
    return { cls: sec && sec.className, h: r && r.height, hasRange: !!document.querySelector('.ds-enh input[type=range]'),
             authDisp: getComputedStyle(document.querySelector('#auth-view')).display };
  });
  console.log('STATE', JSON.stringify(st));
  const set = await p.evaluate(() => {
    const r = document.querySelector('.ds-enh input[type=range]');
    if (!r) return {err:'no range'};
    r.value = '100';
    r.dispatchEvent(new Event('input', { bubbles: true }));
    r.dispatchEvent(new Event('change', { bubbles: true }));
    return { now: r.value };
  });
  await sleep(1000);
  const after = await p.evaluate(() => ({
    now: (document.querySelector('.ds-enh input[type=range]')||{}).value,
    valText: [...document.querySelectorAll('[data-enh-val]')].map(e => e.innerText.replace(/\n/g,' ')).slice(0,3),
    bodyW: [document.body.scrollWidth, document.body.clientWidth] }));
  console.log('SET', JSON.stringify(set), 'AFTER', JSON.stringify(after));
  await p.evaluate(() => { const e = document.querySelector('.ds-enh'); if (e) e.scrollIntoView({block:'center'}); });
  await sleep(600);
  await p.screenshot({ path: '/downloads/v574-calc-100.png' });
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
