const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4000));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='codex'); if(t)t.click();});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{const it=[...document.querySelectorAll('[data-codex]')].find(x=>x.getAttribute('data-codex')==='dosul'); if(it)it.click();});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{const b=document.querySelector('[data-dosul-tab="enh"]'); if(b)b.click();});
 await new Promise(r=>setTimeout(r,1500));
 const rows=await p.evaluate(()=>{
   const trs=[...document.querySelectorAll('table tr')].filter(t=>t.querySelectorAll('td').length>=3);
   return trs.slice(0,12).map(t=>[...t.querySelectorAll('td')].map(d=>d.innerText.replace(/\n/g,' ').trim()).join(' / '));
 });
 console.log(JSON.stringify(rows,null,0).slice(0,1200));
 await p.evaluate(()=>{const g=document.querySelector('table'); if(g)g.scrollIntoView({block:'start'});});
 await new Promise(r=>setTimeout(r,500));
 await p.screenshot({path:process.argv[3]});
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
