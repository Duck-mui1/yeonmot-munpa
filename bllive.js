const puppeteer = require('puppeteer-core');
const fs = require('fs');
(async () => {
  const tok = fs.readFileSync('/tmp/stokB','utf8').trim();
  const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--disable-dev-shm-usage']});
  const page = await browser.newPage();
  await page.setViewport({width:390, height:844, deviceScaleFactor:2});
  const errs=[]; page.on('pageerror', e=>errs.push(e.message));
  await page.evaluateOnNewDocument((t)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:t})); }catch(e){} }, tok);
  await page.goto('https://duck-mui1.github.io/yeonmot-munpa/', {waitUntil:'networkidle2', timeout:90000});
  await new Promise(r=>setTimeout(r,4000));
  console.log('ver:', (await page.evaluate(()=>document.body.innerText)).slice(0,40).replace(/\n/g,' '));
  await page.evaluate(()=>{ const t=document.querySelector('.tab[data-tab=codex]'); if(t) t.click(); });
  await new Promise(r=>setTimeout(r,1000));
  await page.evaluate(()=>{ const c=document.querySelector('[data-codex="blessing"]'); if(c) c.click(); });
  await new Promise(r=>setTimeout(r,1000));
  await page.screenshot({path:'/downloads/bless_live_list.png'});
  await page.evaluate(()=>{ const c=document.querySelector('[data-bless="1봉황N"]'); if(c) c.click(); });
  await new Promise(r=>setTimeout(r,900));
  for (let i=0;i<5;i++){ await page.evaluate(()=>{ const b=document.querySelector('[data-bless-lv="1"]'); if(b) b.click(); }); await new Promise(r=>setTimeout(r,140)); }
  await new Promise(r=>setTimeout(r,400));
  console.log('detail:', (await page.evaluate(()=>{const d=document.querySelector('.dsd__card'); return d? d.innerText.slice(0,260).replace(/\n/g,' | '):'(none)';})));
  await page.screenshot({path:'/downloads/bless_live_detail.png'});
  console.log('errors:', errs.slice(0,3).join(' ; ')||'(none)');
  await browser.close();
})();
