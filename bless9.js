const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:t})); }catch(e){} }, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3000));
 const live = process.argv[2].indexOf('127.0.0.1')<0;
 if(!live) await p.evaluate(()=>{document.querySelector('#auth-view').style.display='none'; const m=document.querySelector('#main-view'); m.hidden=false; m.style.display='block';});
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
 await new Promise(r=>setTimeout(r,700));
 await p.evaluate(()=>{const it=[...document.querySelectorAll('[data-codex]')].find(x=>x.getAttribute('data-codex')==='blessing'); it.click();});
 await new Promise(r=>setTimeout(r,900));
 await p.evaluate(()=>{const c=[...document.querySelectorAll('[data-bless-filter="grade"]')].find(x=>x.getAttribute('data-bless-value')==='전설'); if(c)c.click();});
 await new Promise(r=>setTimeout(r,700));
 await p.evaluate(()=>{const c=document.querySelector('[data-bless]'); if(c)c.click();});
 await new Promise(r=>setTimeout(r,700));
 const read=async()=>p.evaluate(()=>{
   const lv=document.querySelector('.dsd-lv__n');
   const secs=[...document.querySelectorAll('.dsd__sec')].map(s=>s.innerText.replace(/\s+/g,' '));
   const rows=[...document.querySelectorAll('.dsd table tr')].slice(0,4).map(r=>r.innerText.replace(/\s+/g,' ').trim());
   return {lv:lv?lv.innerText:'?', secs:secs.slice(0,2), rows};
 });
 for(let i=0;i<9;i++){ await p.evaluate(()=>{const btn=document.querySelector('[data-bless-lv="1"]'); if(btn)btn.click();}); await new Promise(r=>setTimeout(r,150)); }
 const a=await read(); console.log('AT 9', JSON.stringify(a));
 await p.screenshot({path:process.argv[3].replace('.png','_9.png')});
 await p.evaluate(()=>{const btn=document.querySelector('[data-bless-lv="1"]'); if(btn)btn.click();});
 await new Promise(r=>setTimeout(r,500));
 const c10=await read(); console.log('AT 10', JSON.stringify(c10));
 await p.screenshot({path:process.argv[3].replace('.png','_10.png')});
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
