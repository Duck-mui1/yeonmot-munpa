const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--disable-dev-shm-usage']});
  const page = await browser.newPage();
  await page.setViewport({width:390, height:844, deviceScaleFactor:2});
  const errs=[]; page.on('pageerror', e=>errs.push(e.message));
  await page.goto('http://127.0.0.1:8899/', {waitUntil:'networkidle2', timeout:60000});
  await new Promise(r=>setTimeout(r,1800));
  await page.evaluate(()=>{ const b=document.getElementById('trial-btn'); if(b) b.click(); });
  await new Promise(r=>setTimeout(r,1500));
  await page.evaluate(()=>{ const a=document.getElementById('auth-view'); if(a) a.style.display='none';
    const m=document.getElementById('main-view'); if(m){ m.hidden=false; m.style.display='block'; } });
  await page.evaluate(()=>{ const t=document.querySelector('.tab[data-tab=codex]'); if(t) t.click(); });
  await new Promise(r=>setTimeout(r,700));
  await page.evaluate(()=>{ const c=document.querySelector('[data-codex="blessing"]'); if(c) c.click(); });
  await new Promise(r=>setTimeout(r,2500));
  console.log('imgs:', await page.evaluate(()=>{ const a=[...document.querySelectorAll('.codex-skill__ic img')]; return a.length+' loaded='+a.filter(i=>i.complete&&i.naturalWidth>0).length; }));
  console.log('list:', (await page.evaluate(()=>document.body.innerText)).slice(0,300).replace(/\n/g,' | '));
  await page.screenshot({path:'/downloads/bless_list.png'});
  await page.evaluate(()=>{ const c=document.querySelector('[data-bless="1AN"]'); if(c) c.click(); });
  await new Promise(r=>setTimeout(r,800));
  console.log('detail:', (await page.evaluate(()=>{const d=document.querySelector('.dsd__card'); return d? d.innerText.slice(0,400).replace(/\n/g,' | '):'(none)';})));
  await page.screenshot({path:'/downloads/bless_detail.png'});
  for (let i=0;i<5;i++){ await page.evaluate(()=>{ const b=document.querySelector('[data-bless-lv="1"]'); if(b) b.click(); }); await new Promise(r=>setTimeout(r,150)); }
  console.log('lv5:', (await page.evaluate(()=>{const d=document.querySelector('.dsd__card'); return d? d.innerText.slice(0,500).replace(/\n/g,' | '):'(none)';})));
  await page.screenshot({path:'/downloads/bless_lv5.png'});
  console.log('errors:', errs.slice(0,3).join(' ; ')||'(none)');
  await browser.close();
})();
