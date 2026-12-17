const puppeteer = require('puppeteer-core');

(async () => {
  const token = process.argv[2];
  const outPrefix = process.argv[3] || '/downloads/gs';
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await page.evaluateOnNewDocument((tok) => {
    localStorage.setItem('ym.live.session', JSON.stringify({ token: tok }));
  }, token);
  await page.goto('http://127.0.0.1:8899/index.html?cb=gs', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await page.click('[data-tab="codex"]');
  await new Promise(r => setTimeout(r, 800));
  await page.click('[data-codex="'+ (process.env.CODEX_CARD||'gear') +'"]');
  await new Promise(r => setTimeout(r, 1200));

  const scroller = await page.evaluate(() => {
    let best = null;
    document.querySelectorAll('*').forEach((el) => {
      if (el.scrollHeight > el.clientHeight + 100) {
        const st = getComputedStyle(el);
        if (st.overflowY === 'auto' || st.overflowY === 'scroll') {
          if (!best || el.scrollHeight > best.sh) best = { sh: el.scrollHeight, ch: el.clientHeight, cls: el.className.toString().slice(0, 30) };
        }
      }
    });
    return best;
  });
  console.log('SCROLLER', JSON.stringify(scroller));

  const targets = JSON.parse(process.argv[4] || '[0,700,1400,2100,2800,3500,4200,4900,5600]');
  for (const t of targets) {
    await page.evaluate((y) => {
      let best = null;
      document.querySelectorAll('*').forEach((el) => {
        if (el.scrollHeight > el.clientHeight + 100) {
          const st = getComputedStyle(el);
          if (st.overflowY === 'auto' || st.overflowY === 'scroll') {
            if (!best || el.scrollHeight > best.scrollHeight) best = el;
          }
        }
      });
      if (best) best.scrollTop = y; else window.scrollTo(0, y);
    }, t);
    await new Promise(r => setTimeout(r, 700));
    await page.screenshot({ path: outPrefix + '-' + t + '.png' });
  }
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
