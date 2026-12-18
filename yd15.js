const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage(); await p.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true});
 await p.goto('http://127.0.0.1:8899/index.html?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{ document.querySelector('#auth-view').style.display='none'; const m=document.querySelector('#main-view'); if(m) m.hidden=false; });
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click()); await new Promise(r=>setTimeout(r,600));
 await p.evaluate(()=>{const c=document.querySelector('[data-codex="yeondan"]'); if(c)c.click();}); await new Promise(r=>setTimeout(r,900));
 const a=await p.evaluate(()=>({ver:(document.body.innerText.match(/v\d{3}/)||[])[0],
   stage:document.querySelector('.yd-stage').innerText.replace(/\n/g,' '),
   lv:document.querySelector('[data-yd-lvlabel]').innerText,
   card0:document.querySelector('.yd-card').innerText.replace(/\n/g,' | '),
   cost:document.querySelector('.yd-costline').innerText.replace(/\n/g,' ')}));
 console.log(JSON.stringify(a));
 await p.screenshot({path:'/downloads/yd675_open.png'});
 // open=3 → stage 4, Lv.31~40
 await p.evaluate(()=>{const r=document.querySelector('[data-yd-openrange]'); r.value=3; r.dispatchEvent(new Event('input',{bubbles:true}));});
 await new Promise(r=>setTimeout(r,300));
 const c1=await p.evaluate(()=>({stage:document.querySelector('.yd-stage').innerText.replace(/\n/g,' '), lv:document.querySelector('[data-yd-lvlabel]').innerText, up:document.querySelector('[data-yd-cardup]').innerText}));
 console.log(JSON.stringify(c1));
 await p.evaluate(()=>{const t=document.querySelector('[data-yd-tab="table"]'); t.click();});
 await new Promise(r=>setTimeout(r,900));
 const t1=await p.evaluate(()=>({rows:document.querySelectorAll('.yd-row').length, r0:document.querySelector('.yd-row').innerText.replace(/\n/g,' | '), r29:[...document.querySelectorAll('.yd-row')][29].innerText.replace(/\n/g,' | ')}));
 console.log(JSON.stringify(t1));
 await p.screenshot({path:'/downloads/yd675_table.png'});
 await b.close();
})();
