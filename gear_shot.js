const puppeteer = require('puppeteer-core');

(async () => {
  const token = process.argv[2];
  const outPrefix = process.argv[3] || '/downloads/gear';
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 1600, deviceScaleFactor: 2, isMobile: true });
  await page.evaluateOnNewDocument((tok) => {
    localStorage.setItem('ym.live.session', JSON.stringify({ token: tok }));
  }, token);
  await page.goto('http://127.0.0.1:8899/index.html?cb=mat2', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await page.click('[data-tab="codex"]');
  await new Promise(r => setTimeout(r, 800));
  await page.click('[data-codex="gear"]');
  await new Promise(r => setTimeout(r, 1500));

  await page.evaluate(() => {
    document.querySelectorAll('*').forEach((el) => {
      if (el.scrollHeight > el.clientHeight + 40) {
        const st = getComputedStyle(el);
        if (st.overflowY === 'auto' || st.overflowY === 'scroll') {
          el.style.overflow = 'visible';
          el.style.height = 'auto';
          el.style.maxHeight = 'none';
        }
      }
    });
  });
  await page.evaluate(() => {
    document.querySelectorAll('img').forEach((i) => { i.loading = 'eager'; });
    const nav = document.querySelector('.tabbar, .bottom-nav, nav');
    if (nav) { nav.style.display = 'none'; }
    document.querySelectorAll('.app-header, header').forEach((h) => { h.style.position = 'static'; });
  });
  await new Promise(r => setTimeout(r, 2500));

  const el = await page.$('#codex-body');
  const box = await el.boundingBox();
  console.log('BOX', JSON.stringify(box));
  await el.screenshot({ path: outPrefix + '-gear-full.png' });
  const info = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('#codex-body img'));
    return { total: imgs.length, loaded: imgs.filter(i => i.complete && i.naturalWidth > 0).length,
      broken: imgs.filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src')).slice(0, 6) };
  });
  console.log('GEAR', JSON.stringify(info));
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
