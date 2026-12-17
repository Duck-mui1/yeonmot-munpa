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
 const count=async()=>p.evaluate(()=>{
   const imgs=[...document.querySelectorAll('img')].filter(i=>/dosul/.test(i.getAttribute('src')||''));
   return {n:imgs.length, loaded: imgs.filter(i=>i.complete&&i.naturalWidth>0).length, bad: imgs.filter(i=>i.complete&&i.naturalWidth===0).map(i=>i.getAttribute('src'))};
 });
 const first=await count();
 await p.evaluate(async()=>{
   const scroller=document.scrollingElement;
   for(let y=0;y<scroller.scrollHeight;y+=500){scroller.scrollTop=y;await new Promise(r=>setTimeout(r,150));}
   scroller.scrollTop=0;await new Promise(r=>setTimeout(r,800));
 });
 const after=await count();
 console.log('before', JSON.stringify(first));
 console.log('after scroll', JSON.stringify(after));
 await p.screenshot({path:process.argv[3]});
 await p.evaluate(()=>{document.scrollingElement.scrollTop=1200;});
 await new Promise(r=>setTimeout(r,700));
 await p.screenshot({path:process.argv[3].replace('.png','_mid.png')});
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
