const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:t})); }catch(e){} }, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto('https://duck-mui1.github.io/yeonmot-munpa/',{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3000));
 console.log('auth:', await p.evaluate(()=>{const a=document.querySelector('#auth-view'); const m=document.querySelector('#main-view'); return 'authHidden='+(a?getComputedStyle(a).display==='none':'?')+' mainHidden='+(m?m.hidden:'?');}));
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
 await new Promise(r=>setTimeout(r,700));
 await p.evaluate(()=>{const it=[...document.querySelectorAll('[data-codex]')].find(x=>x.getAttribute('data-codex')==='field'); it.click();});
 await new Promise(r=>setTimeout(r,900));
 await p.screenshot({path:'/downloads/v613_live_field.png'});
 for (const c of ['quest','tower','raid']) {
   await p.evaluate((cc)=>{const bb=document.querySelector('[data-field-cat="'+cc+'"]'); if(bb)bb.click();}, c);
   await new Promise(r=>setTimeout(r,700));
   await p.screenshot({path:'/downloads/v613_live_'+c+'.png'});
 }
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
