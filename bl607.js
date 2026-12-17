const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://127.0.0.1:8899/index.html',{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3000));
 await p.evaluate(()=>{ document.querySelector('#auth-view').style.display='none'; const m=document.querySelector('#main-view'); m.hidden=false; m.style.display='block'; });
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
 await new Promise(r=>setTimeout(r,800));
 await p.evaluate(()=>document.querySelector('[data-codex="blessing"]').click());
 await new Promise(r=>setTimeout(r,1200));
 // 일반 등급 첫 카드
 await p.evaluate(()=>{ const b=[...document.querySelectorAll('[data-bless-filter="grade"]')].find(x=>x.textContent==='일반'); if(b)b.click(); });
 await new Promise(r=>setTimeout(r,600));
 await p.evaluate(()=>{ const c=document.querySelector('[data-bless]'); if(c)c.click(); });
 await new Promise(r=>setTimeout(r,800));
 await p.evaluate(()=>{ const t=document.querySelector('[data-bless-tab="enh"]'); if(t)t.click(); });
 await new Promise(r=>setTimeout(r,600));
 console.log('일반 강화:', await p.evaluate(()=>{
   const m=document.querySelector('.dsd'); const chips=[...m.querySelectorAll('[data-bless-range]')].map(x=>x.textContent).join(',');
   const th=[...m.querySelectorAll('table th')].map(x=>x.textContent).join(',');
   const rows=[...m.querySelectorAll('table tbody tr')].length;
   return 'chips['+chips+'] th['+th+'] rows='+rows;
 }));
 await p.screenshot({path:'/downloads/v607_norm_enh.png'});
 await p.evaluate(()=>{ const t=document.querySelector('[data-bless-tab="trans"]'); if(t)t.click(); });
 await new Promise(r=>setTimeout(r,600));
 console.log('일반 돌파:', await p.evaluate(()=>{
   const m=document.querySelector('.dsd'); const chips=[...m.querySelectorAll('[data-bless-range]')].map(x=>x.textContent).join(',');
   const th=[...m.querySelectorAll('table th')].map(x=>x.textContent).join(',');
   const note=m.querySelector('.codex-modal__note').textContent;
   return 'chips['+chips+'] th['+th+'] note='+note;
 }));
 await p.screenshot({path:'/downloads/v607_norm_tr.png'});
 // 전설
 await p.evaluate(()=>{ const x=document.querySelector('.dsd__x'); if(x)x.click(); });
 await new Promise(r=>setTimeout(r,500));
 await p.evaluate(()=>{ const b=[...document.querySelectorAll('[data-bless-filter="grade"]')].find(x=>x.textContent==='전설'); if(b)b.click(); });
 await new Promise(r=>setTimeout(r,600));
 await p.evaluate(()=>{ const c=document.querySelector('[data-bless]'); if(c)c.click(); });
 await new Promise(r=>setTimeout(r,800));
 await p.evaluate(()=>{ const t=document.querySelector('[data-bless-tab="trans"]'); if(t)t.click(); });
 await new Promise(r=>setTimeout(r,600));
 console.log('전설 돌파:', await p.evaluate(()=>{
   const m=document.querySelector('.dsd'); const chips=[...m.querySelectorAll('[data-bless-range]')].map(x=>x.textContent).join(',');
   const th=[...m.querySelectorAll('table th')].map(x=>x.textContent).join(',');
   const rows=[...m.querySelectorAll('table tbody tr')].length;
   return 'chips['+chips+'] th['+th+'] rows='+rows;
 }));
 await p.screenshot({path:'/downloads/v607_leg_tr.png'});
 await p.evaluate(()=>{ const t=document.querySelector('[data-bless-tab="enh"]'); if(t)t.click(); });
 await new Promise(r=>setTimeout(r,600));
 console.log('전설 강화:', await p.evaluate(()=>{
   const m=document.querySelector('.dsd'); const chips=[...m.querySelectorAll('[data-bless-range]')].map(x=>x.textContent).join(',');
   const th=[...m.querySelectorAll('table th')].map(x=>x.textContent).join(',');
   return 'chips['+chips+'] th['+th+']';
 }));
 await p.screenshot({path:'/downloads/v607_leg_enh.png'});
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
