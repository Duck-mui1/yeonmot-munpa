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
   const t=[...document.querySelectorAll('table tr')];
   return {ver:(document.body.innerText.match(/v\d{3}/)||[])[0], head:t[0].innerText.replace(/\n/g,'/'), r1:t[1].innerText.replace(/\n/g,'/'), r11:t[11].innerText.replace(/\n/g,'/'), subs:[...document.querySelectorAll('.screen__sub')].map(x=>x.innerText).slice(1,4), lb0:(document.querySelector('.yd-lb')||{}).innerText.replace(/\n/g,' | '), w:document.documentElement.scrollWidth};
 });
 console.log(JSON.stringify(m));
 await p.screenshot({path:'/downloads/yd670_top.png'});
 await b.close();
})();
