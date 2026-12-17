const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4000));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='contents');if(t)t.click();});
 await new Promise(r=>setTimeout(r,2000));
 // 일일 두 개 체크
 await p.evaluate(()=>{const rows=[...document.querySelectorAll('#sec-homework .hw__row')];rows[0].click();rows[1].click();});
 await new Promise(r=>setTimeout(r,800));
 const s1=await p.evaluate(()=>({count:document.querySelector('#sec-homework .section__more').textContent, done:document.querySelectorAll('#sec-homework .hw__row.is-done').length}));
 console.log('daily checked', JSON.stringify(s1));
 // 주간 탭
 await p.evaluate(()=>{document.querySelector('[data-hw-seg="weekly"]').click();});
 await new Promise(r=>setTimeout(r,800));
 const s2=await p.evaluate(()=>({rows:document.querySelectorAll('#sec-homework .hw__row').length, first:document.querySelector('#sec-homework .hw__row').innerText.replace(/\n/g,' / '), count:document.querySelector('#sec-homework .section__more').textContent}));
 console.log('weekly', JSON.stringify(s2));
 await p.screenshot({path:process.argv[3]});
 // 참여자 보기 펼침
 await p.evaluate(()=>{const btn=document.querySelector('#sec-pinned [data-pc-open]'); if(btn) btn.click();});
 await new Promise(r=>setTimeout(r,1800));
 const s3=await p.evaluate(()=>{const c=document.querySelector('#sec-pinned .pc__card.is-open'); return {open:!!c, w:c?c.offsetWidth:0, cardW:document.querySelector('#sec-pinned .pc__card').offsetWidth, rows:document.querySelectorAll('#sec-pinned .pc__table tr').length};});
 console.log('open card', JSON.stringify(s3));
 await p.evaluate(()=>{const c=document.querySelector('#sec-pinned .pc__card.is-open'); if(c)c.scrollIntoView({block:'start'});});
 await new Promise(r=>setTimeout(r,700));
 await p.screenshot({path:process.argv[3].replace('.png','_open.png')});
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
