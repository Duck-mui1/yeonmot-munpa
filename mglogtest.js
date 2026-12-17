const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4500));
 // 운영진 관리 탭으로 이동 (해시 라우팅 또는 내정보 탭 안 버튼)
 const opened=await p.evaluate(()=>{
   if (typeof window.goTab === 'function') { window.goTab('admin'); return 'goTab'; }
   const el=[...document.querySelectorAll('[data-tab],a,button')].filter(x=>/운영진|관리/.test(x.textContent||''));
   if(el.length){el[0].click();return 'click:'+el[0].textContent.trim().slice(0,20);}
   return 'none';
 });
 await new Promise(r=>setTimeout(r,4000));
 let found=await p.evaluate(()=>!!document.querySelector('#adm-mglog-toggle'));
 if(!found){
   await p.evaluate(()=>{location.hash='#admin';});
   await new Promise(r=>setTimeout(r,3000));
   found=await p.evaluate(()=>!!document.querySelector('#adm-mglog-toggle'));
 }
 console.log('opened:',opened,'toggle found:',found);
 if(found){
   await p.evaluate(()=>{const t=document.querySelector('#adm-mglog-toggle');t.scrollIntoView({block:'center'});t.click();});
   await new Promise(r=>setTimeout(r,2500));
   const txt=await p.evaluate(()=>{const s=document.querySelector('.adm__mglog');return s?s.innerText.replace(/\n/g,' | ').slice(0,300):'NONE';});
   console.log('log section:',txt);
   await p.evaluate(()=>{const t=document.querySelector('#adm-mglog-toggle');t.scrollIntoView({block:'center'});});
   await new Promise(r=>setTimeout(r,400));
 }
 await p.screenshot({path:process.argv[3]});
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
