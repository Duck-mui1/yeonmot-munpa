const puppeteer = require('puppeteer-core');
const fs = require('fs');

(async () => {
  const token = process.argv[2];
  const outPrefix = process.argv[3] || '/downloads/preview';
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
  await page.goto('http://127.0.0.1:8899/index.html?cb=preview', { waitUntil: 'networkidle2', timeout: 45000 });
  await page.waitForSelector('[data-tab="codex"]', { timeout: 30000 });
  await page.click('[data-tab="codex"]');
  await new Promise(r => setTimeout(r, 1200));
  await page.screenshot({ path: outPrefix + '-codex-home.png' });

  // 도감 카드 상태 확인
  const cards = await page.evaluate(() => Array.from(document.querySelectorAll('[data-codex]')).map(c => ({
    key: c.getAttribute('data-codex'),
    ready: c.classList.contains('is-ready'),
    text: c.innerText.replace(/\n/g, ' | ')
  })));
  console.log('CARDS', JSON.stringify(cards));

  // 도술 칸
  const dosul = await page.$('[data-codex="dosul"]');
  if (dosul) {
    await dosul.click();
    await new Promise(r => setTimeout(r, 1500));
    await page.screenshot({ path: outPrefix + '-dosul.png' });
    const imgInfo = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('#codex-body img'));
      return {
        count: imgs.length,
        loaded: imgs.filter(i => i.complete && i.naturalWidth > 0).length,
        broken: imgs.filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src')).slice(0, 5),
        sample: imgs.slice(0, 3).map(i => ({ src: i.getAttribute('src'), w: i.naturalWidth }))
      };
    });
    console.log('DOSUL_IMGS', JSON.stringify(imgInfo));
  }
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
