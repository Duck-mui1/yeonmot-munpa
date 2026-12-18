const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage(); await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://127.0.0.1:8899/index.html?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,2500));
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click()); await new Promise(r=>setTimeout(r,800));
 await p.evaluate(()=>{const c=document.querySelector('[data-codex="yeondan"]'); if(c)c.click();}); await new Promise(r=>setTimeout(r,800));
 console.log('chips:', await p.evaluate(()=>[...document.querySelectorAll('[data-yd-group]')].map(c=>c.innerText).join(',')));
 console.log('rows:', await p.evaluate(()=>{const r=[...document.querySelectorAll('table tr')];return r.length+' :: '+r.slice(0,3).map(x=>x.innerText.replace(/\n/g,'/')).join(' || ');}));
 await p.screenshot({path:'/downloads/v664_local.png',fullPage:false});
 await p.evaluate(()=>{const c=document.querySelectorAll('[data-yd-group]')[2]; if(c)c.click();}); await new Promise(r=>setTimeout(r,600));
 console.log('체력 step1:', await p.evaluate(()=>document.querySelectorAll('table tr')[1].innerText.replace(/\n/g,'/')));
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
