const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage(); await p.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true});
 await p.goto('http://127.0.0.1:8899/index.html?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{ document.querySelector('#auth-view').style.display='none'; const m=document.querySelector('#main-view'); if(m) m.hidden=false; });
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click()); await new Promise(r=>setTimeout(r,600));
 await p.evaluate(()=>{const c=document.querySelector('[data-codex="yeondan"]'); if(c)c.click();}); await new Promise(r=>setTimeout(r,900));
 await p.evaluate(()=>{const r=document.querySelector('[data-yd-openrange]'); r.value=3; r.dispatchEvent(new Event('input',{bubbles:true})); r.dispatchEvent(new Event('change',{bubbles:true}));});
 await new Promise(r=>setTimeout(r,900));
 const a=await p.evaluate(()=>({stage:document.querySelector('.yd-stage').innerText.replace(/\n/g,' '), lv:document.querySelector('[data-yd-lvlabel]').innerText, up:document.querySelector('[data-yd-cardup]').innerText, first:document.querySelector('[data-yd-lbval]').innerText, cost:document.querySelector('.yd-costline').innerText.replace(/\n/g,' ')}));
 console.log(JSON.stringify(a));
 await p.evaluate(()=>{const sc=document.querySelector('#screen-codex'); if(sc) sc.scrollTop=520;});
 await new Promise(r=>setTimeout(r,400));
 await p.screenshot({path:'/downloads/yd675_open3.png'});
 await b.close();
})();
