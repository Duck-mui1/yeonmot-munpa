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
 await p.evaluate(()=>{ const it=[...document.querySelectorAll('[data-codex]')].find(x=>x.getAttribute('data-codex')==='dosul'); it.click(); });
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{ const c=document.querySelector('[data-skill-id="1120060"]'); if(c) c.click(); });
 await new Promise(r=>setTimeout(r,800));
 await p.evaluate(()=>{ const t=document.querySelector('[data-dsd-tab="enh"]'); if(t) t.click(); });
 await new Promise(r=>setTimeout(r,700));
 const read=()=>p.evaluate(()=>{const m=document.querySelector('[data-enheff]'); return m?m.innerText.replace(/\n/g,' | ').slice(0,300):'(none)';});
 console.log('Lv0 :', await read());
 for (const step of [30,10,10,4,36]) {
   const clicks = step===30?3:(step===36?4:1);
   for(let i=0;i<clicks;i++){ await p.evaluate((s)=>{ const bt=document.querySelector(s===10?'[data-dsd-lv="10"]':'[data-dsd-lv="10"]'); if(bt) bt.click(); }, step); await new Promise(r=>setTimeout(r,110)); }
   console.log('Lv'+await p.evaluate(()=>{const n=document.querySelector('.dsd-lv__n'); return n?n.textContent:'?';}), ':', await read());
 }
 await p.screenshot({path:'/downloads/v609_enh_final.png'});
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
