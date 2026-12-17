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
 await p.evaluate(()=>{const c=document.querySelector('[data-bless]'); if(c)c.click();});
 await new Promise(r=>setTimeout(r,800));
 for (let i=0;i<2;i++){
   await p.evaluate(()=>{const btn=document.querySelector('[data-bless-lv="10"]'); if(btn)btn.click();});
   await new Promise(r=>setTimeout(r,400));
 }
 const txt=await p.evaluate(()=>{
   const secs=[...document.querySelectorAll('.dsd__sec')].map(s=>s.innerText);
   const rows=[...document.querySelectorAll('.dsd table tr')].slice(0,4).map(r=>r.innerText.replace(/\n/g,' / '));
   return {secs:secs.slice(0,3), rows};
 });
 console.log(JSON.stringify(txt, null, 1).slice(0,900));
 await p.screenshot({path:process.argv[3]});
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
