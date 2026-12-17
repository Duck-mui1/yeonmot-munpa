const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto('http://127.0.0.1:8911/index.html?cb=p2', { waitUntil: 'domcontentloaded', timeout: 40000 });
  await sleep(1500);
  const r = await p.evaluate(() => {
    const shell = document.querySelector('.shell');
    const kids = [...shell.children].map(e => ({tag:e.tagName,id:e.id,cls:String(e.className).slice(0,50),login:!!e.querySelector('input[type=password]'),ds:!!e.querySelector('.ds-enh'),vis:getComputedStyle(e).display}));
    return { shellCls: shell.className, kids };
  });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
