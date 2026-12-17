const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://127.0.0.1:8899/index.html',{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3000));
 await p.evaluate(()=>{ document.querySelector('#auth-view').style.display='none'; const m=document.querySelector('#main-view'); m.hidden=false; m.style.display='block'; });
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
 await new Promise(r=>setTimeout(r,900));
 await p.evaluate(()=>{ const it=[...document.querySelectorAll('[data-codex]')].find(x=>x.getAttribute('data-codex')==='monster'); it.click(); });
 await new Promise(r=>setTimeout(r,1500));
 console.log('count:', await p.evaluate(()=>{const c=document.querySelector('.menu-card__title'); return c?c.innerText:'(none)';}));
 console.log('bosses:', await p.evaluate(()=>{
   const cards=[...document.querySelectorAll('.codex-mon')];
   const pick=n=>{const c=cards.find(x=>x.innerText.includes(n)); return c?c.innerText.replace(/\n/g,' '):'(없음)';};
   return ['뒤틀린 사슴왕','사슴왕','황요호','산신 백운','해골장군'].map(n=>pick(n)).join(' || ');
 }));
 await p.screenshot({path:'/downloads/v610_mon_boss.png'});
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
