const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:t})); }catch(e){} }, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4000));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='contents'); if(t)t.click();});
 await new Promise(r=>setTimeout(r,1800));
 await p.screenshot({path:process.argv[3]});
 const clicked=await p.evaluate(()=>{
   const cards=[...document.querySelectorAll('button, a, [role=button]')].filter(x=>x.innerText.trim()==='참여자 보기');
   if(cards[0]){cards[0].click(); return cards.length;}
   return 0;
 });
 console.log('view buttons', clicked);
 await new Promise(r=>setTimeout(r,1500));
 const t=await p.evaluate(()=>document.querySelector('#main-view').innerText.replace(/\n+/g,' | ').slice(0,600));
 console.log('detail:', t);
 await p.screenshot({path:process.argv[3].replace('.png','_detail.png')});
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
