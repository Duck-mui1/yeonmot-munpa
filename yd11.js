const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage(); await p.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true});
 await p.goto('http://127.0.0.1:8899/index.html?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{ document.querySelector('#auth-view').style.display='none'; const m=document.querySelector('#main-view'); if(m) m.hidden=false; });
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click()); await new Promise(r=>setTimeout(r,600));
 await p.evaluate(()=>{const c=document.querySelector('[data-codex="yeondan"]'); if(c)c.click();}); await new Promise(r=>setTimeout(r,900));
 const m=await p.evaluate(()=>{
   const cards=[...document.querySelectorAll('.yd-card')];
   return {ver:(document.body.innerText.match(/v\d{3}/)||[])[0], tabs:[...document.querySelectorAll('.yd-tab')].map(x=>x.innerText),
     cards:cards.length, card0:cards[0]?cards[0].innerText.replace(/\n/g,' | '):null,
     stat:(document.querySelector('.yd-statrow')||{}).innerText,
     cost:(document.querySelector('.yd-costline')||{}).innerText.replace(/\n/g,' '),
     w:document.documentElement.scrollWidth, vw:document.documentElement.clientWidth,
     overflow:[...document.querySelectorAll('.yd-card__nm')].map(x=>x.scrollWidth>x.clientWidth)};
 });
 console.log(JSON.stringify(m));
 await p.screenshot({path:'/downloads/yd672_open.png'});
 // drag Lv to 3
 await p.evaluate(()=>{const r=document.querySelector('[data-yd-lvrange]'); r.value=3; r.dispatchEvent(new Event('input',{bubbles:true}));});
 await new Promise(r=>setTimeout(r,300));
 const m2=await p.evaluate(()=>({lv:document.querySelector('[data-yd-lvlabel]').innerText, prog:document.querySelector('[data-yd-cardprog]').innerText, bar:document.querySelector('[data-yd-cardbar]').style.width}));
 console.log(JSON.stringify(m2));
 await p.evaluate(()=>{const r=document.querySelector('[data-yd-openrange]'); r.value=20; r.dispatchEvent(new Event('input',{bubbles:true}));});
 await new Promise(r=>setTimeout(r,300));
 const m3=await p.evaluate(()=>({lab:document.querySelector('[data-yd-openlabel]').innerText, first:document.querySelector('[data-yd-lbval]').innerText, mat:document.querySelector('[data-yd-lbmat]').innerText, coin:document.querySelector('[data-yd-lbcoin]').innerText}));
 console.log(JSON.stringify(m3));
 await p.screenshot({path:'/downloads/yd672_open20.png'});
 await b.close();
})();
