const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:1500,deviceScaleFactor:2});
 await p.evaluateOnNewDocument((tk)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:tk})); }catch(e){} }, fs.readFileSync('/tmp/stokB.txt','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3500));
 // 홈 카드 (체크 0 상태)
 let info=await p.evaluate(()=>{const v=document.querySelector('.myhome__act-v[data-mh-sum="hw"]'); const r=v.getBoundingClientRect(); const lh=parseFloat(getComputedStyle(v).lineHeight)||14; return {txt:v.textContent,w:r.width,lines:Math.round(r.height/lh)};});
 console.log('home empty:', JSON.stringify(info));
 const card=await p.$('#myhome-card'); if(card) await card.screenshot({path:'/downloads/hw752_home.png'});
 // 숙제 화면
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='contents'); if(t)t.click();});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{const b2=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='숙제'); if(b2)b2.click();});
 await new Promise(r=>setTimeout(r,1200));
 const daily=await p.evaluate(()=>{const el=document.querySelector('#sec-homework'); return {prog:el.querySelectorAll('.hw__progrow').length, head:el.querySelector('.section__more').textContent, rows:[...el.querySelectorAll('.hw__row')].map(r=>r.querySelector('.hw__name').textContent)};});
 console.log('daily:', JSON.stringify(daily));
 let el=await p.$('#sec-homework'); if(el) await el.screenshot({path:'/downloads/hw752_daily.png'});
 await p.evaluate(()=>{const b3=[...document.querySelectorAll('#sec-homework .hw__segbtn')].find(x=>x.getAttribute('data-hw-seg')==='weekly'); b3.click();});
 await new Promise(r=>setTimeout(r,900));
 const weekly=await p.evaluate(()=>{const el=document.querySelector('#sec-homework'); return {head:el.querySelector('.section__more').textContent, rows:[...el.querySelectorAll('.hw__row')].map(r=>r.querySelector('.hw__name').textContent)};});
 console.log('weekly:', JSON.stringify(weekly));
 el=await p.$('#sec-homework'); if(el) await el.screenshot({path:'/downloads/hw752_weekly.png'});
 // 체크가 순서 변경 뒤에도 항목에 붙는지: 2번째 행(엽전) 체크 → 다시 렌더 → 유지 확인 → 해제
 const checkTest=await p.evaluate(()=>{
   const rows=[...document.querySelectorAll('#sec-homework .hw__row')];
   const target=rows.find(r=>r.querySelector('.hw__name').textContent==='단각교환 · 엽전');
   return {found:!!target};
 });
 console.log('checkTest target:', JSON.stringify(checkTest));
 await p.evaluate(()=>{const b3=[...document.querySelectorAll('#sec-homework .hw__segbtn')].find(x=>x.getAttribute('data-hw-seg')==='daily'); b3.click();});
 await new Promise(r=>setTimeout(r,700));
 const before=await p.evaluate(()=>({head:document.querySelector('#sec-homework .section__more').textContent}));
 await p.evaluate(()=>{const rows=[...document.querySelectorAll('#sec-homework .hw__row')]; const t=rows.find(r=>r.querySelector('.hw__name').textContent==='단각교환 · 엽전'); t.click();});
 await new Promise(r=>setTimeout(r,1200));
 const after1=await p.evaluate(()=>({head:document.querySelector('#sec-homework .section__more').textContent, done:[...document.querySelectorAll('#sec-homework .hw__row.is-done .hw__name')].map(x=>x.textContent)}));
 await p.evaluate(()=>{const rows=[...document.querySelectorAll('#sec-homework .hw__row')]; const t=rows.find(r=>r.querySelector('.hw__name').textContent==='단각교환 · 엽전'); t.click();});
 await new Promise(r=>setTimeout(r,1200));
 const after2=await p.evaluate(()=>({head:document.querySelector('#sec-homework .section__more').textContent, done:[...document.querySelectorAll('#sec-homework .hw__row.is-done .hw__name')].map(x=>x.textContent)}));
 console.log('check flow:', JSON.stringify({before, after1, after2}));
 await b.close();
})();
