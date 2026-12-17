const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TOK = process.env.YMTOK;
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 900, deviceScaleFactor: 2, isMobile: true });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.evaluateOnNewDocument((tok) => {
    localStorage.setItem('ym.live.session', JSON.stringify({ token: tok, member: { nickname: 'AI오리1' } }));
  }, TOK);
  await p.goto('http://127.0.0.1:8903/index.html?cb=live567', { waitUntil: 'domcontentloaded', timeout: 40000 });
  await p.waitForSelector('[data-tab="codex"]', { timeout: 40000 });
  await sleep(1500);
  console.log('LOGGED', JSON.stringify(await p.evaluate(() => ({ sess: (localStorage.getItem('ym.live.session')||'').slice(0,40), loginVisible: (() => { const e=document.querySelector('#login-nick'); if(!e) return false; const r=e.getBoundingClientRect(); return r.width>0 && r.height>0; })(), trialBadge: /체험/.test(document.body.innerText), home: !!document.querySelector('[data-tab="mypage"]') }))));
  await p.evaluate(() => document.querySelector('[data-tab="codex"]').click()); await sleep(600);
  await p.evaluate(() => document.querySelector('[data-codex="field"]').click()); await sleep(1200);
  const zc = await p.evaluate(() => document.querySelectorAll('[data-zone-mon]').length);
  console.log('ZONE_ROWS_WITH_MON', zc);
  const clicked = await p.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('[data-zone-mon]'));
    const r = rows.find(x => x.innerText.includes('비명 동굴'));
    if (r) { r.click(); return r.innerText.replace(/\n/g,' '); }
    if (rows[0]) { rows[0].click(); return 'first:' + rows[0].innerText.replace(/\n/g,' '); }
    return null;
  });
  await sleep(1200);
  console.log('CLICKED', clicked);
  const info = await p.evaluate(async () => {
    const m = document.querySelector('.codex-modal__card');
    if (!m) return { modal: false };
    const imgs = Array.from(m.querySelectorAll('img.codex-mon__ic'));
    await Promise.all(imgs.map(i => i.decode().catch(()=>{})));
    return { modal: true, title: (m.querySelector('.codex-modal__title')||{}).innerText,
      meta: (m.querySelector('.codex-modal__meta')||{}).innerText,
      count: m.querySelectorAll('.codex-mon').length,
      firstRow: (m.querySelector('.codex-mon')||{}).innerText,
      iconOk: imgs.filter(i => i.naturalWidth > 0).length + '/' + imgs.length,
      cardW: [m.scrollWidth, m.clientWidth], bodyW: [document.body.scrollWidth, document.body.clientWidth] };
  });
  console.log('MODAL', JSON.stringify(info));
  await p.screenshot({ path: '/downloads/g568-zone-modal.png' });
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
