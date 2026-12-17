const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://127.0.0.1:8911/index.html?cb=t6', { waitUntil: 'domcontentloaded', timeout: 40000 });
  await sleep(1500);
  const info = await p.evaluate(() => {
    const a = document.querySelector('#auth-view'); if (a) a.style.display = 'none';
    const m = document.querySelector('#main-view');
    m.style.display = 'block'; m.style.visibility = 'visible'; m.style.opacity = '1';
    const sec = document.querySelector('#screen-dosul');
    sec.classList.add('is-active');
    sec.style.display = 'block'; sec.style.visibility = 'visible'; sec.style.opacity = '1';
    const cs = getComputedStyle(sec);
    const r = sec.getBoundingClientRect();
    return { cls: sec.className, display: cs.display, vis: cs.visibility, h: r.height, w: r.width,
             mainDisp: getComputedStyle(m).display, mainH: m.getBoundingClientRect().height,
             secHTML: sec.innerHTML.length };
  });
  console.log('INFO', JSON.stringify(info));
  await sleep(1500);
  const set = await p.evaluate(() => {
    const r = document.querySelector('.ds-enh input[type=range]');
    if (!r) return {err:'no range'};
    r.value = '100';
    r.dispatchEvent(new Event('input', { bubbles: true }));
    r.dispatchEvent(new Event('change', { bubbles: true }));
    return { now: r.value, val: (document.querySelector('[data-enh-val]')||{}).innerText };
  });
  console.log('SET', JSON.stringify(set));
  await sleep(800);
  await p.evaluate(() => { const e = document.querySelector('.ds-enh'); if (e) e.scrollIntoView({block:'center'}); });
  await sleep(500);
  await p.screenshot({ path: '/downloads/v574-calc-100.png' });
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
