const puppeteer = require('puppeteer-core');
(async () => {
  const token = process.argv[2];
  const outPrefix = process.argv[3] || '/downloads/live547';
  const base = 'https://duck-mui1.github.io/yeonmot-munpa/index.html';
  const cb = 'cb=' + Date.now();
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.goto(base + '?' + cb, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.evaluate(async (tok) => {
    const regs = await navigator.serviceWorker.getRegistrations();
    for (const r of regs) await r.unregister();
    const ks = await caches.keys();
    for (const k of ks) await caches.delete(k);
    localStorage.setItem('ym.live.session', JSON.stringify({ token: tok }));
    return 'ok';
  }, token);
  await page.goto(base + '?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await new Promise(r => setTimeout(r, 1500));
  await page.click('[data-tab="codex"]');
  await new Promise(r => setTimeout(r, 1500));
  const ver = await page.evaluate(() => (document.body.innerText.match(/v\d{3}/) || [''])[0]);
  console.log('VER', ver);
  await page.screenshot({ path: outPrefix + '-home.png' });
  await page.click('[data-codex="gear"]');
  await new Promise(r => setTimeout(r, 1800));
  await page.screenshot({ path: outPrefix + '-gear.png' });
  const gearState = await page.evaluate(() => ({
    kindTabs: Array.from(document.querySelectorAll('.codex-kind')).map(b => b.innerText.trim()),
    tabs: Array.from(document.querySelectorAll('.codex-tabs button')).map(b => b.innerText.trim()),
    rows: document.querySelectorAll('#codex-body .codex-card').length
  }));
  console.log('GEAR', JSON.stringify(gearState));
  await page.click('[data-codex-back]');
  await new Promise(r => setTimeout(r, 900));
  await page.click('[data-codex="monster"]');
  await new Promise(r => setTimeout(r, 2000));
  await page.screenshot({ path: outPrefix + '-mon.png' });
  const monState = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('#codex-body .codex-mon'));
    return { count: rows.length, sample: rows.slice(0, 3).map(r => r.innerText.replace(/\n/g, ' | ')) };
  });
  console.log('MON', JSON.stringify(monState));
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
