const puppeteer = require('puppeteer-core');

(async () => {
  const token = process.argv[2];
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
  await page.goto('http://127.0.0.1:8899/index.html?cb=ovf', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await page.click('[data-tab="codex"]');
  await new Promise(r => setTimeout(r, 800));
  await page.click('[data-codex="gear"]');
  await new Promise(r => setTimeout(r, 1200));
  const out = await page.evaluate(() => {
    const wide = [];
    document.querySelectorAll('*').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 395 && r.height > 0) {
        wide.push({ tag: el.tagName, cls: el.className && el.className.toString().slice(0, 40), w: Math.round(r.width), x: Math.round(r.x) });
      }
    });
    return { docScroll: document.documentElement.scrollWidth, inner: window.innerWidth,
      bodyScroll: document.body.scrollWidth, wide: wide.slice(0, 12) };
  });
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
