const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:1400,deviceScaleFactor:2});
 await p.evaluateOnNewDocument((tk)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:tk})); }catch(e){} }, fs.readFileSync('/tmp/stokB.txt','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3500));
 const info=await p.evaluate(()=>{
   const v=document.querySelector('.myhome__act-v[data-mh-sum="hw"]');
   let lines=0,h=0,w=0,txt='';
   if(v){ const r=v.getBoundingClientRect(); h=r.height; w=r.width; txt=v.textContent;
     const lh=parseFloat(getComputedStyle(v).lineHeight)||14; lines=Math.round(h/lh);
   }
   const act=v?v.closest('.myhome__act'):null;
   return {txt, w, h, lines, actW: act?act.getBoundingClientRect().width:0, actH: act?act.getBoundingClientRect().height:0, scrollW: v?v.scrollWidth:0};
 });
 console.log('home hw summary:', JSON.stringify(info));
 const card=await p.$('#myhome-card');
 if(card) await card.screenshot({path:'/downloads/hw752_home.png'});
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='contents'); if(t)t.click();});
 await new Promise(r=>setTimeout(r,1500));
 await p.evaluate(()=>{const b2=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='숙제'); if(b2)b2.click();});
 await new Promise(r=>setTimeout(r,1200));
 const hw=await p.evaluate(()=>{const el=document.querySelector('#sec-homework'); if(!el) return {hw:false};
   return {hw:true, prog: el.querySelectorAll('.hw__progrow').length, head: (el.querySelector('.section__more')||{}).textContent, rows: el.querySelectorAll('.hw__row').length};});
 console.log('homework screen:', JSON.stringify(hw));
 const el=await p.$('#sec-homework');
 if(el) await el.screenshot({path:'/downloads/hw752_screen.png'});
 await b.close();
})();
