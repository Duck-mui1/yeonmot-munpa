const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 420, deviceScaleFactor: 3, isMobile: true });
  await p.goto('http://127.0.0.1:8904/harness.html', { waitUntil: 'load', timeout: 20000 });
  await new Promise(r => setTimeout(r, 600));
  const info = await p.evaluate(() => { const i = document.querySelector('img.mat-inline__ic'); return [i.clientWidth, i.clientHeight, i.naturalWidth, i.naturalHeight, document.body.scrollWidth, document.body.clientWidth]; });
  console.log('INFO', JSON.stringify(info));
  await p.screenshot({ path: '/downloads/g567-harness.png' });
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
