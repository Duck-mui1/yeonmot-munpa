const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://127.0.0.1:8911/index.html?cb=t1', { waitUntil: 'domcontentloaded', timeout: 40000 });
  await sleep(1200);
  const trial = await p.evaluate(() => {
    const btns = [...document.querySelectorAll('button')];
    const t = btns.find(b => /체험/.test(b.innerText));
    if (t) { t.click(); return t.innerText.trim(); }
    return null;
  });
  console.log('TRIAL', JSON.stringify(trial));
  await sleep(2000);
  await p.evaluate(() => { const t = document.querySelector('[data-tab="dosul"]'); if (t) t.click(); });
  await sleep(2500);
  const set = await p.evaluate(() => {
    const r = document.querySelector('.ds-enh input[type=range]');
    if (!r) return {err:'no range'};
    r.value = '100';
    r.dispatchEvent(new Event('input', { bubbles: true }));
    r.dispatchEvent(new Event('change', { bubbles: true }));
    return { key: r.getAttribute('data-enh'), max: r.max, now: r.value };
  });
  await sleep(1200);
  const after = await p.evaluate(() => {
    const r = document.querySelector('.ds-enh input[type=range]');
    return { now: r ? r.value : null,
      valText: [...document.querySelectorAll('[data-enh-val]')].map(e => e.innerText.replace(/\n/g,' ')).slice(0,4),
      chipsOn: [...document.querySelectorAll('.ds-enh__chip.is-on')].map(e=>e.innerText),
      bodyW: [document.body.scrollWidth, document.body.clientWidth] };
  });
  console.log('SET', JSON.stringify(set), 'AFTER', JSON.stringify(after));
  await p.evaluate(() => { const e = document.querySelector('.ds-enh'); if (e) e.scrollIntoView({block:'center'}); });
  await sleep(600);
  await p.screenshot({ path: '/downloads/v574-calc-100.png' });
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
