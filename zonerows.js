const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 await p.evaluateOnNewDocument((t)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:t})); }catch(e){} }, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto('http://127.0.0.1:8899/index.html',{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3000));
 await p.evaluate(()=>{document.querySelector('#auth-view').style.display='none'; const m=document.querySelector('#main-view'); m.hidden=false; m.style.display='block';});
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
 await new Promise(r=>setTimeout(r,700));
 await p.evaluate(()=>{const it=[...document.querySelectorAll('[data-codex]')].find(x=>x.getAttribute('data-codex')==='field'); it.click();});
 await new Promise(r=>setTimeout(r,900));
 const cats=await p.evaluate(()=>[...document.querySelectorAll('[data-field-cat]')].map(x=>x.getAttribute('data-field-cat')));
 console.log('cats',cats.join(','));
 for(const c of cats){
   await p.evaluate((cc)=>{const bb=document.querySelector('[data-field-cat="'+cc+'"]'); if(bb)bb.click();}, c);
   await new Promise(r=>setTimeout(r,600));
   const n=await p.evaluate(()=>document.querySelectorAll('.codex-mon').length);
   console.log(c, n);
 }
 await b.close();
})();
