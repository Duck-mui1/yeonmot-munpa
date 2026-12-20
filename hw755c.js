const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:1600,deviceScaleFactor:2});
 await p.evaluateOnNewDocument((tk)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:tk})); }catch(e){} }, fs.readFileSync('/tmp/stokB.txt','utf8').trim());
 await p.goto('http://127.0.0.1:8128/index.html',{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3000));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='contents'); if(t)t.click();});
 await new Promise(r=>setTimeout(r,900));
 await p.evaluate(()=>{const b2=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='숙제'); if(b2)b2.click();});
 await new Promise(r=>setTimeout(r,1200));
 const grab=async(seg,file)=>{ await p.evaluate((s)=>{const b=[...document.querySelectorAll('#sec-homework .hw__segbtn')].find(x=>x.getAttribute('data-hw-seg')===s); if(b)b.click();}, seg); await new Promise(r=>setTimeout(r,900)); const d=await p.evaluate(()=>{const el=document.querySelector('#sec-homework'); return {head:el.querySelector('.section__more').textContent, rows:[...el.querySelectorAll('.hw__row')].map(r=>{const i=r.querySelector('.hw__ic'); return r.querySelector('.hw__name').textContent+' | '+r.querySelector('.hw__goal').textContent+(i?' ['+i.getAttribute('src').split('/').pop()+']':' [없음]');})};}); console.log(seg, JSON.stringify(d)); const el=await p.$('#sec-homework'); if(el) await el.screenshot({path:file}); };
 await grab('daily','/downloads/hw755_daily.png');
 await grab('weekly','/downloads/hw755_weekly.png');
 await grab('server','/downloads/hw755_match.png');
 await b.close();
})();
