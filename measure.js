const puppeteer = require('puppeteer-core');
(async () => {
  const token = process.argv[2];
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await page.evaluateOnNewDocument((t) => { localStorage.setItem('ym.live.session', JSON.stringify({ token: t })); }, token);
  await page.goto('https://duck-mui1.github.io/yeonmot-munpa/index.html?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await new Promise(r => setTimeout(r, 1200));
  await page.click('[data-tab="codex"]');
  await new Promise(r => setTimeout(r, 1000));
  await page.click('[data-codex="gear"]');
  await new Promise(r => setTimeout(r, 1500));
  const info = await page.evaluate(() => {
    const out = [];
    const pick = (el, label) => {
      if (!el) { out.push(label + ': none'); return; }
      const r = el.getBoundingClientRect();
      out.push(label + ': x=' + Math.round(r.x) + ' w=' + Math.round(r.width) + ' sw=' + el.scrollWidth + ' cw=' + el.clientWidth + ' cs=' + getComputedStyle(el).marginLeft + '/' + getComputedStyle(el).paddingLeft);
    };
    pick(document.querySelector('.screen--codex') || document.querySelector('[data-screen]'), 'screen?');
    const body = document.querySelector('#codex-body');
    pick(body, '#codex-body');
    pick(document.querySelector('.menu-card'), '.menu-card');
    pick(document.querySelector('.menu-card > .screen__sub'), '.screen__sub');
    pick(document.querySelector('.codex-calc'), '.codex-calc');
    pick(document.querySelector('.codex-calc__field select'), 'select');
    pick(document.querySelector('.codex-sum'), '.codex-sum');
    pick(document.querySelector('.codex-calc__out'), '.codex-calc__out');
    out.push('scrollLeft body=' + body.scrollLeft + ' doc=' + document.scrollingElement.scrollLeft);
    const br = body.getBoundingClientRect();
    const bad = [];
    body.querySelectorAll('*').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.right > br.right + 1 || r.left < br.left - 1) bad.push(el.tagName + '.' + (el.className || '') + ' L=' + Math.round(r.left) + ' R=' + Math.round(r.right));
    });
    out.push('BAD: ' + bad.slice(0, 12).join(' ;; '));
    return out;
  });
  console.log(info.join('\n'));
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
