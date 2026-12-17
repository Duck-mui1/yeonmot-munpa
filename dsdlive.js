const puppeteer = require('puppeteer-core');
const fs = require('fs');
(async () => {
  const tok = fs.readFileSync('/tmp/stokB','utf8').trim();
  const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--disable-dev-shm-usage']});
  const page = await browser.newPage();
  await page.setViewport({width:390, height:844, deviceScaleFactor:2});
  const errs=[];
  page.on('pageerror', e=>errs.push('pageerror: '+e.message));
  await page.evaluateOnNewDocument((t)=>{
    try { localStorage.setItem('ym.live.session', JSON.stringify({token:t})); } catch(e){}
  }, tok);
  await page.goto('https://duck-mui1.github.io/yeonmot-munpa/', {waitUntil:'networkidle2', timeout:90000});
  await new Promise(r=>setTimeout(r,4000));
  const who = await page.evaluate(()=>{ const n=document.querySelector('.app__who, .member-chip, [data-me-name]'); return document.body.innerText.slice(0,200).replace(/\n/g,' | '); });
  console.log('screen:', who);
  await page.evaluate(()=>{ const t=document.querySelector('.tab[data-tab=codex]'); if(t) t.click(); });
  await new Promise(r=>setTimeout(r,1200));
  await page.evaluate(()=>{ const c=document.querySelector('[data-codex="dosul"]'); if(c) c.click(); });
  await new Promise(r=>setTimeout(r,1200));
  await page.evaluate(()=>{ const c=document.querySelector('.codex-skill[data-skill-id="1120055"]'); if(c) c.click(); });
  await new Promise(r=>setTimeout(r,1200));
  console.log('info:', (await page.evaluate(()=>{ const d=document.querySelector('.dsd__desc'); return d? d.innerText.replace(/\n/g,' | '):'(none)'; })).slice(0,200));
  await page.screenshot({path:'/downloads/dsd_live_info.png'});
  await page.evaluate(()=>{ const b=document.querySelector('[data-dsd-tab="enh"]'); if(b) b.click(); });
  await new Promise(r=>setTimeout(r,800));
  for (let i=0;i<9;i++){ await page.evaluate(()=>{ const b=document.querySelector('[data-dsd-lv="1"]'); if(b) b.click(); }); await new Promise(r=>setTimeout(r,120)); }
  await new Promise(r=>setTimeout(r,400));
  console.log('L9:', await page.evaluate(()=>{ const d=document.querySelector('.dsd__desc'); return d? d.innerText.replace(/\n/g,' | '):'(none)'; }));
  await page.screenshot({path:'/downloads/dsd_live_enh9.png'});
  console.log('errors:', errs.slice(0,4).join(' ; ')||'(none)');
  await browser.close();
})();
