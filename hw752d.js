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
   v.textContent='일일 67% · 주간 25% · 매칭 0%';
   const r=v.getBoundingClientRect(); const lh=parseFloat(getComputedStyle(v).lineHeight)||14;
   return {w:r.width,h:r.height,lines:Math.round(r.height/lh),actH:v.closest('.myhome__act').getBoundingClientRect().height, scrollW:v.scrollWidth};
 });
 console.log('filled measure:', JSON.stringify(info));
 const card=await p.$('#myhome-card'); if(card) await card.screenshot({path:'/downloads/hw752_home_filled.png'});
 await b.close();
})();
