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
 await new Promise(r=>setTimeout(r,2000));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='contents'); if(t)t.click();});
 await new Promise(r=>setTimeout(r,1800));
 const info=await p.evaluate(()=>{
   const hw=document.querySelector('#sec-homework');
   const pc=document.querySelectorAll('#sec-pinned .pc__card');
   const bg=[...pc].map(c=>getComputedStyle(c).getPropertyValue('--pc-bg').trim());
   const rows=hw?hw.querySelectorAll('.hw__row').length:0;
   const first=hw?[...hw.querySelectorAll('.hw__row')].slice(0,2).map(r=>r.innerText.replace(/\n/g,' / ')):[];
   return {hw:!!hw, rows, first, pcCount:pc.length, bg,
     cols: pc.length? getComputedStyle(document.querySelector('#sec-pinned .pc')).gridTemplateColumns : '',
     order: [...document.querySelectorAll('#contents-body section')].map(s=>s.id)};
 });
 console.log(JSON.stringify(info));
 await p.screenshot({path:process.argv[3],fullPage:false});
 await p.evaluate(()=>{const y=document.querySelector('#sec-pinned'); if(y) y.scrollIntoView({block:'start'});});
 await new Promise(r=>setTimeout(r,900));
 await p.screenshot({path:process.argv[3].replace('.png','_pc.png')});
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
