const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:2600,deviceScaleFactor:1});
 await p.evaluateOnNewDocument((tk)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:tk})); }catch(e){} }, fs.readFileSync('/tmp/stokB.txt','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3000));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='contents'); if(t)t.click();});
 await new Promise(r=>setTimeout(r,1500));
 async function shotSeg(seg,name){
   await p.evaluate((s)=>{const btn=[...document.querySelectorAll('#sec-homework .hw__segbtn')].find(x=>x.getAttribute('data-hw-seg')===s); if(btn)btn.click();}, seg);
   await new Promise(r=>setTimeout(r,700));
   const el=await p.$('#sec-homework');
   await el.screenshot({path:name});
 }
 await shotSeg('daily','/downloads/hw750b_daily.png');
 await shotSeg('weekly','/downloads/hw750b_weekly.png');
 const t=await p.evaluate(()=>{
   const hw=document.querySelector('#sec-homework');
   return {rows:[...hw.querySelectorAll('.hw__row')].map(r=>r.innerText.replace(/\n/g,' / ')), imgs:[...hw.querySelectorAll('img.hw__ic')].map(i=>i.getAttribute('src'))};
 });
 console.log(JSON.stringify(t));
 await b.close();
})();
