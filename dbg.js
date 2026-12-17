const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage(); await p.setViewport({width:390,height:900});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push('console:'+m.text().slice(0,120));});
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4500));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='codex');if(t)t.click();});
 await new Promise(r=>setTimeout(r,2000));
 await p.evaluate(()=>{const el=document.querySelector('[data-codex="gear"]');if(el)el.click();});
 await new Promise(r=>setTimeout(r,2500));
 console.log('errs:',errs.slice(0,4).join(' || ')||'(none)');
 console.log('data:',await p.evaluate(()=>{const d=window.YM_GEAR_ATTR;return d?{parts:Object.keys(d.catalog||{}).length,sword:(d.catalog.Sword||[]).length,firstIcon:(d.catalog.Sword||[{}])[0].icon}:'NO DATA';}));
 console.log('info:',await p.evaluate(()=>{const s=document.querySelector('.gear-info');return s?s.innerText.replace(/\n+/g,' | ').slice(0,200):'NO .gear-info';}));
 await b.close();
})();
