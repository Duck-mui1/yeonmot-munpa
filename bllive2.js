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
  await new Promise(r=>setTimeout(r,4500));
  await page.evaluate(()=>{ const t=document.querySelector('.tab[data-tab=codex]'); if(t) t.click(); });
  await new Promise(r=>setTimeout(r,900));
  await page.evaluate(()=>{ const c=document.querySelector('[data-codex="blessing"]'); if(c) c.click(); });
  await new Promise(r=>setTimeout(r,1200));
  // count icons loaded
  const stat = await page.evaluate(()=>{
    const imgs=[...document.querySelectorAll('.codex-skill img')];
    return {n: imgs.length, ok: imgs.filter(i=>i.complete&&i.naturalWidth>0).length, bad: imgs.filter(i=>!(i.complete&&i.naturalWidth>0)).map(i=>i.getAttribute('src')).slice(0,5)};
  });
  console.log('icons:', JSON.stringify(stat));
  await page.screenshot({path:'/downloads/bless_live_list.png'});
  await page.evaluate(()=>{ const w=document.querySelector('.codex-grid')||document.querySelector('.codex-list'); if(w) w.scrollTop=600; });
  await new Promise(r=>setTimeout(r,700));
  await page.screenshot({path:'/downloads/bless_live_grid.png'});
  await page.evaluate(()=>{ const c=document.querySelector('.codex-skill[data-bless]'); if(c) c.click(); });
  await new Promise(r=>setTimeout(r,900));
  for (let i=0;i<5;i++){ await page.evaluate(()=>{ const b=document.querySelector('[data-bless-lv="1"]'); if(b) b.click(); }); await new Promise(r=>setTimeout(r,150)); }
  await new Promise(r=>setTimeout(r,400));
  console.log('detail:', await page.evaluate(()=>{const d=document.querySelector('.dsd__card'); return d? d.innerText.slice(0,200).replace(/\n/g,' | '):'(none)';}));
  await page.screenshot({path:'/downloads/bless_live_detail.png'});
  console.log('errors:', errs.slice(0,3).join(' ; ')||'(none)');
  await browser.close();
})();
