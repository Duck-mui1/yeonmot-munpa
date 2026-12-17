const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const p = await b.newPage();
  const TOK = require('fs').readFileSync('/tmp/tok.txt','utf8').trim();
  await p.evaluateOnNewDocument((tok) => { localStorage.setItem('ym.live.session', JSON.stringify({ token: tok, member: { nickname: 'AI오리1' } })); }, TOK);
  await p.setViewport({ width: 390, height: 900, deviceScaleFactor: 2, isMobile: true });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://127.0.0.1:8908/index.html?cb=z572', { waitUntil: 'domcontentloaded', timeout: 40000 });
  await p.waitForSelector('[data-tab="codex"]', { timeout: 40000 });
  await sleep(700);
  await p.evaluate(() => document.querySelector('[data-tab="codex"]').click()); await sleep(500);
  await p.evaluate(() => document.querySelector('[data-codex="field"]').click()); await sleep(900);
  await p.evaluate(() => { const r = Array.from(document.querySelectorAll('[data-zone-mon]')).find(x => x.innerText.includes('비명 동굴')); if (r) r.click(); }); await sleep(900);
  const info = await p.evaluate(() => {
    const m = document.querySelector('.codex-modal__card');
    if (!m) return { modal:false };
    const icons = Array.from(m.querySelectorAll('.zone-icon img'));
    return { modal:true, title:(m.querySelector('.codex-modal__title')||{}).innerText.replace(/\n/g,' '),
      lines: Array.from(m.querySelectorAll('.zone-set__line')).map(x=>x.innerText.replace(/\n/g,' ')),
      iconCount: icons.length, cols: getComputedStyle(m.querySelector('.zone-icons')).gridTemplateColumns.split(' ').length,
      cardW:[m.scrollWidth,m.clientWidth], bodyW:[document.body.scrollWidth,document.body.clientWidth] };
  });
  console.log('INFO', JSON.stringify(info));
  await p.screenshot({ path: '/downloads/g569-zone-set.png' });
  await p.evaluate(() => { const i = document.querySelector('.zone-icon'); if (i) i.click(); }); await sleep(600);
  console.log('NAME', await p.evaluate(() => { const n = document.querySelector('.zone-set__name'); return n ? n.innerText : null; }));
  await p.screenshot({ path: '/downloads/g569-zone-name.png' });
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
