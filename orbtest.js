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
 const cards=await p.evaluate(()=>[...document.querySelectorAll('[data-codex]')].map(x=>x.getAttribute('data-codex')+'|'+x.textContent.trim().slice(0,12)));
 console.log('codex cards:',JSON.stringify(cards));
 const clicked=await p.evaluate(()=>{
   const c=[...document.querySelectorAll('[data-codex]')].find(x=>/도술/.test(x.textContent||''));
   if(c){c.click();return c.getAttribute('data-codex');} return 'none';
 });
 await new Promise(r=>setTimeout(r,2200));
 const tabs=await p.evaluate(()=>[...document.querySelectorAll('[data-dosul-tab]')].map(x=>x.getAttribute('data-dosul-tab')));
 console.log('clicked:',clicked,'dosul tabs:',JSON.stringify(tabs));
 await p.evaluate(()=>{const b=[...document.querySelectorAll('[data-dosul-tab]')].find(x=>x.getAttribute('data-dosul-tab')==='enh');if(b)b.click();});
 await new Promise(r=>setTimeout(r,2200));
 const out=await p.evaluate(()=>{
   const body=document.body.innerText;
   const hits=[];
   ['초승달 곡옥','서광의 곡옥','청휘의 곡옥','하광의 곡옥'].forEach(k=>{ if(body.indexOf(k)>=0) hits.push(k); });
   const imgs=[...document.querySelectorAll('img')].map(i=>i.getAttribute('src')).filter(s=>s&&s.indexOf('orb')>=0);
   const ctx=(body.split('\n').filter(l=>/곡옥/.test(l)).slice(0,4)).join(' / ');
   return {hits:hits, orbImgs:imgs.slice(0,6), ctx:ctx};
 });
 console.log('hits:',JSON.stringify(out.hits),'imgs:',JSON.stringify(out.orbImgs));
 console.log('ctx:',out.ctx);
 await p.evaluate(()=>{const h=[...document.querySelectorAll('h3,p,td,span')].find(x=>/곡옥/.test(x.textContent||''));if(h)h.scrollIntoView({block:'center'});});
 await new Promise(r=>setTimeout(r,500));
 await p.screenshot({path:process.argv[3]});
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
