const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage(); await p.setViewport({width:390,height:1100,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4500));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='codex');if(t)t.click();});
 await new Promise(r=>setTimeout(r,2000));
 await p.evaluate(()=>{const el=document.querySelector('[data-codex="gear"]');if(el)el.click();});
 await new Promise(r=>setTimeout(r,2500));
 const order=await p.evaluate(()=>{
   const box=document.querySelector('.gear-info'); if(!box) return 'none';
   return [...box.querySelectorAll('table, [data-gear-enh], [data-gear-tr]')].map(e=>e.tagName+(e.hasAttribute&&e.hasAttribute('data-gear-enh')?'(강화)':e.hasAttribute&&e.hasAttribute('data-gear-tr')?'(돌파)':'')).join(' -> ');
 });
 console.log('순서:',order);
 await p.evaluate(()=>{const r=document.querySelector('[data-gear-tr]');if(r){r.value=3;r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}));}});
 await new Promise(r=>setTimeout(r,1500));
 console.log('돌파3:',await p.evaluate(()=>{const b=document.querySelector('.gear-info');return b?b.innerText.replace(/\n+/g,' | ').slice(-320):'none';}));
 await p.evaluate(()=>{const s=document.querySelector('.gear-info');if(s)s.scrollIntoView({block:'start'});});
 await new Promise(r=>setTimeout(r,500));
 await p.screenshot({path:process.argv[3]});
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
