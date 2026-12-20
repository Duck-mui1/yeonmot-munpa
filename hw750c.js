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
 await p.evaluate(()=>{const btn=[...document.querySelectorAll('#sec-homework .hw__segbtn')].find(x=>x.getAttribute('data-hw-seg')==='weekly'); if(btn)btn.click();});
 await new Promise(r=>setTimeout(r,700));
 const before=await p.evaluate(()=>({prog:[...document.querySelectorAll('.hw__progrow')].map(r=>r.innerText.replace(/\n/g,' ')), rows:[...document.querySelectorAll('#sec-homework .hw__row')].map(r=>r.innerText.replace(/\n/g,' / '))}));
 // click the first '연단술 요혼석 교환' row (혼탁한)
 await p.evaluate(()=>{const rows=[...document.querySelectorAll('#sec-homework .hw__row')]; const t=rows.find(r=>r.querySelector('.hw__name').textContent==='연단술 요혼석 교환'); t.click();});
 await new Promise(r=>setTimeout(r,900));
 const after=await p.evaluate(()=>({prog:[...document.querySelectorAll('.hw__progrow')].map(r=>r.innerText.replace(/\n/g,' ')), done:[...document.querySelectorAll('#sec-homework .hw__row.is-done')].map(r=>r.innerText.replace(/\n/g,' / '))}));
 console.log(JSON.stringify({before, after},null,1));
 await p.evaluate(()=>{const rows=[...document.querySelectorAll('#sec-homework .hw__row')]; const t=rows.find(r=>r.querySelector('.hw__name').textContent==='연단술 요혼석 교환' && !r.classList.contains('is-done')); t.click();});
 await new Promise(r=>setTimeout(r,900));
 const after2=await p.evaluate(()=>({prog:[...document.querySelectorAll('.hw__progrow')].map(r=>r.innerText.replace(/\n/g,' ')), done:[...document.querySelectorAll('#sec-homework .hw__row.is-done')].length}));
 console.log(JSON.stringify(after2));
 // 원복: 두 항목 다시 해제
 await p.evaluate(()=>{const rows=[...document.querySelectorAll('#sec-homework .hw__row.is-done')]; rows.forEach(r=>r.click());});
 await new Promise(r=>setTimeout(r,1200));
 const restored=await p.evaluate(()=>({prog:[...document.querySelectorAll('.hw__progrow')].map(r=>r.innerText.replace(/\n/g,' ')), done:[...document.querySelectorAll('#sec-homework .hw__row.is-done')].length}));
 console.log('restored',JSON.stringify(restored));
 const el=await p.$('#sec-homework');
 await el.screenshot({path:'/downloads/hw750c_weekly.png'});
 await b.close();
})();
