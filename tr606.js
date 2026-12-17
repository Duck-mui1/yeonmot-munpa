const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--disable-dev-shm-usage']});
  const p = await b.newPage();
  await p.setViewport({width:390, height:844, deviceScaleFactor:2});
  const errs=[]; p.on('pageerror', e=>errs.push(e.message));
  await p.goto('http://127.0.0.1:8899/', {waitUntil:'networkidle2'});
  await new Promise(r=>setTimeout(r,1500));
  await p.evaluate(()=>{ const t=document.getElementById('trial-btn'); if(t) t.click(); });
  await new Promise(r=>setTimeout(r,1500));
  await p.evaluate(()=>{ const a=document.getElementById('auth-view'); if(a) a.style.display='none'; const m=document.getElementById('main-view'); if(m){m.hidden=false;m.style.display='block';} });
  await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
  await new Promise(r=>setTimeout(r,900));
  await p.evaluate(()=>document.querySelector('[data-codex="dosul"]').click());
  await new Promise(r=>setTimeout(r,1200));
  await p.evaluate(()=>document.querySelector('.codex-skill[data-skill-id="1120060"]').click());
  await new Promise(r=>setTimeout(r,800));
  for (let i=0;i<6;i++){ await p.evaluate(()=>{ const x=document.querySelector('[data-dsd-tr="1"]'); if(x) x.click(); }); await new Promise(r=>setTimeout(r,220)); }
  console.log('정보 6단계 요약:', await p.evaluate(()=>{ const n=document.querySelector('.dsd-transnote'); return n?n.innerText.replace(/\n/g,' '):'(none)'; }));
  await p.evaluate(()=>window.scrollTo(0,0));
  await p.screenshot({path:'/downloads/v606_yongmaeng_info6.png'});
  await p.evaluate(()=>{ const t=document.querySelector('[data-dsd-tab="trans"]'); if(t) t.click(); });
  await new Promise(r=>setTimeout(r,700));
  console.log('돌파 탭:', await p.evaluate(()=>{ const d=document.querySelector('.dsd__card'); return d?d.innerText.replace(/\n/g,' | ').slice(0,420):'(none)'; }));
  await p.evaluate(()=>window.scrollTo(0,0));
  await p.screenshot({path:'/downloads/v606_yongmaeng_trans.png'});
  console.log('errors:', errs.slice(0,3).join(' ; ')||'(none)');
  await b.close();
})();
