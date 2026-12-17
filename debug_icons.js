const puppeteer = require('puppeteer-core');
(async () => {
  const token = process.argv[2];
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.evaluateOnNewDocument((tok) => localStorage.setItem('ym.live.session', JSON.stringify({ token: tok })), token);
  await page.goto('http://127.0.0.1:8899/index.html?cb=dbg', { waitUntil: 'networkidle2', timeout: 45000 });
  const info = await page.evaluate(() => {
    const I = window.YM_DOSUL_ICONS;
    const D = window.YM_DOSUL_DATA;
    if (!I) return { err: 'no icons' };
    const sk = (D && D.skills && D.skills[0]) || { id: 1010020, n: '삼단 찌르기' };
    let htmlOut = '';
    try { htmlOut = I.html(sk, { size: 40, lazy: true, label: sk.n }); } catch (e) { htmlOut = 'ERR ' + e.message; }
    return {
      hasFn: typeof I.has, htmlFn: typeof I.html,
      hasFirst: I.has(sk.id),
      srcFirst: I.src(sk.id),
      skSample: { id: sk.id, n: sk.n },
      htmlOut: String(htmlOut).slice(0, 200)
    };
  });
  console.log(JSON.stringify(info, null, 1));
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
