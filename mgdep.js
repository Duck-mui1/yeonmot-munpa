const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4500));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='contents');if(t)t.click();});
 await new Promise(r=>setTimeout(r,2500));
 await p.evaluate(()=>{document.querySelector('[data-mg-open]').click();});
 await new Promise(r=>setTimeout(r,1800));
 const info=await p.evaluate(()=>{
   const d=document.querySelector('#mg-modal .pc__dialog');
   return {txt:d.innerText.replace(/\n/g,' | ').slice(0,500), depart:document.querySelector('.mg-depart')?document.querySelector('.mg-depart').innerText:'', grades:[...document.querySelectorAll('.mg-grade')].map(g=>g.innerText)};
 });
 console.log(JSON.stringify(info));
 await p.screenshot({path:process.argv[3]});
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
