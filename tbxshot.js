const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4000));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='codex'); if(t)t.click();});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{const it=[...document.querySelectorAll('[data-codex]')].find(x=>x.getAttribute('data-codex')==='treasure'); if(it)it.click();});
 await new Promise(r=>setTimeout(r,1500));
 await p.evaluate(()=>{const btn=document.querySelector('[data-treasure]'); if(btn)btn.click();});
 await new Promise(r=>setTimeout(r,1500));
 const o=await p.evaluate(()=>{
   const txt=document.querySelector('#main-view').innerText;
   return {hasCoord:/지도 위치/.test(txt), pct:/%/.test(txt), cells:document.querySelectorAll('.tbx').length, head:txt.split('\n').filter(Boolean).slice(0,10).join(' | ')};
 });
 console.log(JSON.stringify(o));
 await p.evaluate(()=>{const g=document.querySelector('.tbxgrid'); if(g)g.scrollIntoView({block:'center'});});
 await new Promise(r=>setTimeout(r,600));
 await p.screenshot({path:process.argv[3]});
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
