const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:t})); }catch(e){} }, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3500));
 const live = process.argv[2].indexOf('127.0.0.1')<0;
 if(!live) await p.evaluate(()=>{document.querySelector('#auth-view').style.display='none'; const m=document.querySelector('#main-view'); m.hidden=false; m.style.display='block';});
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
 await new Promise(r=>setTimeout(r,800));
 await p.evaluate(()=>{const it=[...document.querySelectorAll('[data-codex]')].find(x=>x.getAttribute('data-codex')==='dosul'); it.click();});
 await new Promise(r=>setTimeout(r,1800));
 const st=await p.evaluate(()=>{
   const imgs=[...document.querySelectorAll('img')].filter(i=>/dosul/.test(i.getAttribute('src')||''));
   return {n:imgs.length, loaded: imgs.filter(i=>i.complete&&i.naturalWidth>0).length, sample: imgs.slice(0,2).map(i=>i.getAttribute('src'))};
 });
 console.log('dosul imgs', JSON.stringify(st));
 await p.screenshot({path:process.argv[3]});
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
