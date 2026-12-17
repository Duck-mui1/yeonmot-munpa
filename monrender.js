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
 console.log('count:', await p.evaluate(()=>{ const c=document.querySelector('.menu-card__title'); return c?c.innerText:'(none)'; }));
 console.log('samples:', await p.evaluate(()=>{
   const cards=[...document.querySelectorAll('.codex-mon')];
   const pick=n=>{const c=cards.find(x=>x.innerText.includes(n)); return c?c.innerText.replace(/\n/g,' '):'(x)';};
   return ['그림자 속의 사마귀왕','군단장','가위벌','멧돼지'].map(n=>pick(n)).join(' || ');
 }));
 await p.screenshot({path:'/downloads/v608_mon_list.png'});
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
