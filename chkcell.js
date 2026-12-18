const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage(); await p.setViewport({width:390,height:1000});
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4500));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='codex');if(t)t.click();});
 await new Promise(r=>setTimeout(r,2000));
 await p.evaluate(()=>{const el=document.querySelector('[data-codex="gear"]');if(el)el.click();});
 await new Promise(r=>setTimeout(r,2000));
 await p.evaluate(()=>{const k=[...document.querySelectorAll('[data-gear-kind]')].find(x=>x.getAttribute('data-gear-kind')==='Armor');if(k)k.click();});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{const x=[...document.querySelectorAll('[data-gear-part]')].find(e=>e.getAttribute('data-gear-part')==='Shoes');if(x)x.click();});
 await new Promise(r=>setTimeout(r,1500));
 console.log(await p.evaluate(()=>[...document.querySelectorAll('.gear-info__tbl tbody tr')].map(tr=>[...tr.children].map(td=>td.textContent.trim()).join(' | ')).join(' || ')));
 await b.close();
})();
