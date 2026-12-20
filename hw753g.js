const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:1500,deviceScaleFactor:2});
 await p.evaluateOnNewDocument((tk)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:tk})); }catch(e){} }, fs.readFileSync('/tmp/stokB.txt','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3500));
 const measure=async(label)=>{
   const r=await p.evaluate(()=>{const v=document.querySelector('.myhome__act-v[data-mh-sum="hw"]'); const rc=v.getBoundingClientRect(); const lh=parseFloat(getComputedStyle(v).lineHeight)||14; return {txt:v.textContent, fs:getComputedStyle(v).fontSize, lines:Math.round(rc.height/lh), over:v.scrollWidth>v.clientWidth};});
   console.log(label, JSON.stringify(r));
 };
 await measure('empty');
 let card=await p.$('#myhome-card'); if(card) await card.screenshot({path:'/downloads/hw753_home_0.png'});
 for (const [txt,label,file] of [['일일 67% · 주간 25% · 매칭 0%','67','/downloads/hw753_home_67.png'],['일일 100% · 주간 100% · 매칭 100%','100','/downloads/hw753_home_100.png']]) {
   await p.evaluate((t)=>{const v=document.querySelector('.myhome__act-v[data-mh-sum="hw"]'); v.textContent=t; v.style.fontSize=''; for(const s of [11,10.5,10,9.5,9]){ v.style.fontSize=s+'px'; if(v.scrollWidth<=v.clientWidth) break; } }, txt);
   await measure(label);
   card=await p.$('#myhome-card'); if(card) await card.screenshot({path:file});
 }
 // 숙제 화면 캡처 (일일·주간)
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='contents'); if(t)t.click();});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{const b2=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='숙제'); if(b2)b2.click();});
 await new Promise(r=>setTimeout(r,1200));
 const d=await p.evaluate(()=>{const el=document.querySelector('#sec-homework'); return {head:el.querySelector('.section__more').textContent, prog:el.querySelectorAll('.hw__progrow').length, rows:[...el.querySelectorAll('.hw__row')].map(r=>r.querySelector('.hw__name').textContent)};});
 console.log('daily', JSON.stringify(d));
 let el=await p.$('#sec-homework'); if(el) await el.screenshot({path:'/downloads/hw753_daily.png'});
 await p.evaluate(()=>{const b3=[...document.querySelectorAll('#sec-homework .hw__segbtn')].find(x=>x.getAttribute('data-hw-seg')==='weekly'); b3.click();});
 await new Promise(r=>setTimeout(r,900));
 const w=await p.evaluate(()=>{const el=document.querySelector('#sec-homework'); return {head:el.querySelector('.section__more').textContent, rows:[...el.querySelectorAll('.hw__row')].map(r=>r.querySelector('.hw__name').textContent)};});
 console.log('weekly', JSON.stringify(w));
 el=await p.$('#sec-homework'); if(el) await el.screenshot({path:'/downloads/hw753_weekly.png'});
 await b.close();
})();
