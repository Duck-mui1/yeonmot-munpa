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
 await new Promise(r=>setTimeout(r,2200));
 const rows=async()=>await p.evaluate(()=>[...document.querySelectorAll('.gear-info__tbl tbody tr')].map(tr=>[...tr.children].map(td=>td.textContent.trim()).join(' | ')).join(' || '));
 console.log('돌파0:',await rows());
 // 강화만 40으로
 await p.evaluate(()=>{const r=document.querySelector('[data-gear-enh]');if(r){r.value=40;r.dispatchEvent(new Event('input',{bubbles:true}));}});
 await new Promise(r=>setTimeout(r,1000));
 console.log('강화40·돌파0:',await rows());
 await p.evaluate(()=>{const s=document.querySelector('.gear-info');if(s)s.scrollIntoView({block:'start'});});
 await new Promise(r=>setTimeout(r,400));
 await p.screenshot({path:process.argv[3]});
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
