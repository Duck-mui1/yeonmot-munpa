const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:t})); }catch(e){} }, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto('https://duck-mui1.github.io/yeonmot-munpa/',{waitUntil:'networkidle2',timeout:90000});
 await new Promise(r=>setTimeout(r,4500));
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
 await new Promise(r=>setTimeout(r,900));
 await p.evaluate(()=>{ const it=[...document.querySelectorAll('[data-codex]')].find(x=>x.getAttribute('data-codex')==='monster'); it.click(); });
 await new Promise(r=>setTimeout(r,1500));
 console.log('ver:', await p.evaluate(()=>{const v=document.querySelector('#build-ver, .build-ver'); return v?v.innerText:document.body.innerText.slice(0,40);}));
 console.log('count:', await p.evaluate(()=>{const c=document.querySelector('.menu-card__title'); return c?c.innerText:'(none)';}));
 console.log('samples:', await p.evaluate(()=>{
   const cards=[...document.querySelectorAll('.codex-mon')];
   const pick=n=>{const c=cards.find(x=>x.innerText.includes(n)); return c?c.innerText.replace(/\n/g,' '):'(x)';};
   return ['그림자 속의 사마귀왕','군단장'].map(n=>pick(n)).join(' || ');
 }));
 await p.screenshot({path:'/downloads/v608_live_mon.png'});
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
