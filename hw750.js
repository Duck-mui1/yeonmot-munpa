const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 try{ const t=fs.readFileSync('/tmp/stokB.txt','utf8').trim();
   await p.evaluateOnNewDocument((tk)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:tk})); }catch(e){} }, t);
 }catch(e){}
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3000));
 const login=await p.evaluate(()=>{const l=document.querySelector('#screen-login'); return l? getComputedStyle(l).display!=='none' : null;});
 console.log('loginScreenVisible:',login);
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='contents'); if(t)t.click();});
 await new Promise(r=>setTimeout(r,1500));
 const info=await p.evaluate(()=>{
   const hw=document.querySelector('#sec-homework');
   if(!hw) return {hw:false, body:(document.body.innerText||'').slice(0,200)};
   const prog=[...hw.querySelectorAll('.hw__progrow')].map(r=>r.innerText.replace(/\n/g,' '));
   const segs=[...hw.querySelectorAll('.hw__segbtn')].map(x=>x.innerText);
   const rows=[...hw.querySelectorAll('.hw__row')].map(r=>r.innerText.replace(/\n/g,' / '));
   const imgs=[...hw.querySelectorAll('img.hw__ic')].map(i=>i.getAttribute('src'));
   return {hw:true, prog, segs, nrows:rows.length, rows:rows.slice(0,20), imgs};
 });
 console.log(JSON.stringify(info,null,1));
 async function shotSeg(seg,name){
   await p.evaluate((s)=>{const btn=[...document.querySelectorAll('#sec-homework .hw__segbtn')].find(x=>x.getAttribute('data-hw-seg')===s); if(btn)btn.click();}, seg);
   await new Promise(r=>setTimeout(r,700));
   const el=await p.$('#sec-homework');
   await el.screenshot({path:name});
 }
 await shotSeg('daily','/downloads/hw750_daily.png');
 await shotSeg('weekly','/downloads/hw750_weekly.png');
 await shotSeg('server','/downloads/hw750_server.png');
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
