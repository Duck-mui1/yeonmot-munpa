const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4000));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='codex');if(t)t.click();});
 await new Promise(r=>setTimeout(r,2500));
 const check=async(card)=>{
   await p.evaluate((c)=>{const el=document.querySelector('[data-codex="'+c+'"]');if(el)el.click();},card);
   await new Promise(r=>setTimeout(r,2500));
   const r=await p.evaluate(()=>{
     const body=document.body.innerText;
     const lines=body.split('\n').filter(l=>/곡옥/.test(l)).slice(0,3);
     return {hasNew: body.indexOf('초승달 곡옥')>=0, hasOld: /서광의 곡옥|청휘의 곡옥|하광의 곡옥/.test(body), lines:lines};
   });
   await p.evaluate(()=>{const h=[...document.querySelectorAll('th,td,h3,p,span')].find(x=>/곡옥/.test(x.textContent||''));if(h)h.scrollIntoView({block:'center'});});
   await new Promise(r=>setTimeout(r,300));
   await p.screenshot({path:process.argv[3].replace('.png','_'+card+'.png')});
   await p.evaluate(()=>{const bk=document.querySelector('[data-codex-back]');if(bk)bk.click();});
   await new Promise(r=>setTimeout(r,1500));
   return r;
 };
 console.log('gear:',JSON.stringify(await check('gear')));
 console.log('blessing:',JSON.stringify(await check('blessing')));
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
