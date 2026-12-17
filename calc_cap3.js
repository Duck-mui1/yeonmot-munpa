const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto('http://127.0.0.1:8911/index.html?cb=t3', { waitUntil: 'domcontentloaded', timeout: 40000 });
  await sleep(1500);
  const probe = await p.evaluate(() => {
    const out = [];
    document.querySelectorAll('body > *, main > *, #app > *').forEach(e => {
      out.push({ tag: e.tagName, id: e.id, cls: e.className && String(e.className).slice(0,60),
                 hasLogin: !!e.querySelector('input[type=password], .login, [data-login]'),
                 hasDs: !!e.querySelector('.ds-enh') });
    });
    return out.slice(0, 25);
  });
  console.log('PROBE', JSON.stringify(probe, null, 1));
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
