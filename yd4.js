const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage(); await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://127.0.0.1:8899/index.html?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,2000));
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click()); await new Promise(r=>setTimeout(r,600));
 await p.evaluate(()=>{const c=document.querySelector('[data-codex="treasure"]'); if(c)c.click();}); await new Promise(r=>setTimeout(r,600));
 console.log(await p.evaluate(()=>{
   const rows=[...document.querySelectorAll('.codex-mon--region')];
   const r0=rows[0];
   return {n:rows.length, h:r0?Math.round(r0.getBoundingClientRect().height):0,
     lines:r0?[...r0.querySelectorAll('.codex-mon__name,.codex-mon__sub')].map(x=>({t:x.innerText, y:Math.round(x.getBoundingClientRect().top), w:Math.round(x.getBoundingClientRect().width)})):null,
     overflow:r0?r0.scrollWidth>r0.clientWidth:null};
 }));
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
