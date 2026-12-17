const puppeteer = require('puppeteer-core');
(async () => {
  const url = process.argv[2];
  const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--disable-dev-shm-usage']});
  const page = await browser.newPage();
  await page.setViewport({width:390, height:900, deviceScaleFactor:2});
  await page.goto(url, {waitUntil:'networkidle2', timeout:60000});
  await new Promise(r=>setTimeout(r,2500));
  const h = await page.evaluate(()=>document.body.scrollHeight);
  console.log('height', h);
  const n = Math.min(6, Math.ceil(h/1600));
  for (let i=0;i<n;i++){
    await page.evaluate(y=>window.scrollTo(0,y), i*1600);
    await new Promise(r=>setTimeout(r,600));
    await page.screenshot({path:`/downloads/rrfix_${i}.png`});
  }
  const txt = await page.evaluate(()=>document.body.innerText.slice(0,300));
  console.log(txt);
  await browser.close();
})();
