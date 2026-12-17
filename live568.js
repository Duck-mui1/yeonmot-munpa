const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TOK = require('fs').readFileSync('/tmp/tok.txt','utf8').trim();
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 900, deviceScaleFactor: 2, isMobile: true });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.evaluateOnNewDocument((tok) => {
    localStorage.setItem('ym.live.session', JSON.stringify({ token: tok, member: { nickname: 'AI오리1' } }));
  }, TOK);
  await p.goto('https://duck-mui1.github.io/yeonmot-munpa/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 45000 });
  await p.waitForSelector('[data-tab="codex"]', { timeout: 45000 });
  await sleep(1800);
  console.log('VER', await p.evaluate(() => (document.body.innerText.match(/v\d{3}/) || [null])[0]));
  console.log('LOGGED', JSON.stringify(await p.evaluate(() => ({ loginVisible: (() => { const e=document.querySelector('#login-nick'); if(!e) return false; const r=e.getBoundingClientRect(); return r.width>0 && r.height>0; })(), trial: /체험/.test(document.body.innerText) }))));
  await p.evaluate(() => document.querySelector('[data-tab="codex"]').click()); await sleep(700);
  await p.evaluate(() => document.querySelector('[data-codex="field"]').click()); await sleep(1200);
  await p.evaluate(() => { const r = Array.from(document.querySelectorAll('[data-zone-mon]')).find(x => x.innerText.includes('비명 동굴')); if (r) r.click(); }); await sleep(1200);
  const info = await p.evaluate(async () => {
    const m = document.querySelector('.codex-modal__card');
    if (!m) return { modal:false };
    const imgs = Array.from(m.querySelectorAll('img.codex-mon__ic'));
    await Promise.all(imgs.map(i => i.decode().catch(()=>{})));
    return { modal:true, title:(m.querySelector('.codex-modal__title')||{}).innerText, meta:(m.querySelector('.codex-modal__meta')||{}).innerText,
      icons: imgs.filter(i=>i.naturalWidth>0).length + '/' + imgs.length, cardW:[m.scrollWidth,m.clientWidth], bodyW:[document.body.scrollWidth,document.body.clientWidth] };
  });
  console.log('MODAL', JSON.stringify(info));
  await p.screenshot({ path: '/downloads/live568-zone-modal.png' });
  await p.evaluate(() => { const x = document.querySelector('.codex-modal__x'); if (x) x.click(); }); await sleep(500);
  await p.evaluate(() => { const b2 = document.querySelector('[data-codex-back]'); if (b2) b2.click(); }); await sleep(600);
  await p.evaluate(() => document.querySelector('[data-codex="dosul"]').click()); await sleep(900);
  await p.evaluate(() => document.querySelector('[data-dosul-tab="enh"]').click()); await sleep(1000);
  const d = await p.evaluate(async () => {
    const t = Array.from(document.querySelectorAll('img.mat-inline__ic')).find(i => (i.getAttribute('src')||'').includes('tmp_dosul_manual'));
    if (t) { try { await t.decode(); } catch(e){} }
    return { found: !!t, box: t ? [t.clientWidth, t.clientHeight, t.naturalWidth] : null };
  });
  console.log('DOSUL', JSON.stringify(d));
  await p.screenshot({ path: '/downloads/live568-dosul-enh.png' });
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
