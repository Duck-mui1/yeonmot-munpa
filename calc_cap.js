const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TOK = process.env.TOK;
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://127.0.0.1:8911/index.html?cb=c1', { waitUntil: 'domcontentloaded', timeout: 40000 });
  await p.evaluate((t) => { localStorage.setItem('ym.live.session', JSON.stringify({ token: t, member: { nickname: 'AI오리1' } })); }, TOK);
  await p.goto('http://127.0.0.1:8911/index.html?cb=c2', { waitUntil: 'domcontentloaded', timeout: 40000 });
  await p.waitForSelector('[data-tab="dosul"]', { timeout: 30000 });
  await sleep(800);
  await p.evaluate(() => document.querySelector('[data-tab="dosul"]').click());
  await sleep(2500);
  const meta = await p.evaluate(() => {
    const r = document.querySelector('.ds-enh input[type=range]');
    return { hasRange: !!r, max: r ? r.max : null, min: r ? r.min : null, val: r ? r.value : null,
             dis: r ? r.disabled : null,
             chips: [...document.querySelectorAll('.ds-enh__chips')].slice(0,1).map(c => c.innerText.replace(/\n/g,' ')),
             valText: [...document.querySelectorAll('[data-enh-val]')].slice(0,3).map(e => e.innerText.replace(/\n/g,' ')),
             bodyW: [document.body.scrollWidth, document.body.clientWidth] };
  });
  console.log('META', JSON.stringify(meta));
  // set the first slider to 100
  const set = await p.evaluate(() => {
    const r = document.querySelector('.ds-enh input[type=range]');
    if (!r) return null;
    const key = r.getAttribute('data-enh');
    r.value = '100';
    r.dispatchEvent(new Event('input', { bubbles: true }));
    r.dispatchEvent(new Event('change', { bubbles: true }));
    return { key, now: r.value };
  });
  await sleep(900);
  const after = await p.evaluate(() => {
    const r = document.querySelector('.ds-enh input[type=range]');
    return { now: r ? r.value : null,
             valText: [...document.querySelectorAll('[data-enh-val]')].slice(0,3).map(e => e.innerText.replace(/\n/g,' ')),
             bodyW: [document.body.scrollWidth, document.body.clientWidth] };
  });
  console.log('SET', JSON.stringify(set), 'AFTER', JSON.stringify(after));
  await p.evaluate(() => { const e = document.querySelector('.ds-enh'); if (e) e.scrollIntoView({block:'center'}); });
  await sleep(500);
  await p.screenshot({ path: '/downloads/v574-calc-100.png' });
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
