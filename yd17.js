const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage(); await p.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true});
 await p.goto('http://127.0.0.1:8899/index.html?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{ document.querySelector('#auth-view').style.display='none'; const m=document.querySelector('#main-view'); if(m) m.hidden=false; });
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click()); await new Promise(r=>setTimeout(r,700));
 const m1=await p.evaluate(()=>({ver:(document.body.innerText.match(/v\d{3}/)||[])[0], subs:[...document.querySelectorAll('.codex-item__sub')].map(x=>x.innerText).slice(0,8)}));
 console.log(JSON.stringify(m1));
 // monster
 await p.evaluate(()=>{const c=document.querySelector('[data-codex="monster"]'); if(c)c.click();}); await new Promise(r=>setTimeout(r,900));
 const m2=await p.evaluate(()=>({search: !!document.querySelector('[data-mon-search]'), back: !!document.querySelector('[data-codex-back]')}));
 console.log(JSON.stringify(m2));
 await p.evaluate(()=>{const s=document.querySelector('[data-mon-search]'); if(s){ s.value='가면'; s.dispatchEvent(new Event('input',{bubbles:true})); }});
 await new Promise(r=>setTimeout(r,700));
 const m3=await p.evaluate(()=>({q: (document.querySelector('[data-mon-search]')||{}).value, names:[...document.querySelectorAll('.codex-mon__name')].slice(0,4).map(x=>x.innerText), cnt:document.querySelectorAll('.codex-mon').length}));
 console.log(JSON.stringify(m3));
 await p.screenshot({path:'/downloads/yd682_mon.png'});
 // back button works
 await p.evaluate(()=>{const bk=document.querySelector('[data-codex-back]'); if(bk) bk.click();});
 await new Promise(r=>setTimeout(r,800));
 const m4=await p.evaluate(()=>({backToCodex: !!document.querySelector('.codex-grid, .codex-list, [data-codex]')}));
 console.log(JSON.stringify(m4));
 await b.close();
})();
