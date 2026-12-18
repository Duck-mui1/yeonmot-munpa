const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage(); await p.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true});
 await p.goto('http://127.0.0.1:8899/index.html?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{ document.querySelector('#auth-view').style.display='none'; const m=document.querySelector('#main-view'); if(m) m.hidden=false; });
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click()); await new Promise(r=>setTimeout(r,600));
 await p.evaluate(()=>{const c=document.querySelector('[data-codex="yeondan"]'); if(c)c.click();}); await new Promise(r=>setTimeout(r,800));
 const m=await p.evaluate(()=>{
   const t=[...document.querySelectorAll('table tr')];
   const lb=[...document.querySelectorAll('.yd-lb')];
   return {rows:t.length, head:t[0].innerText.replace(/\n/g,'/'), r1:t[1].innerText.replace(/\n/g,'/'), lbN:lb.length, lb0:lb[0]?lb[0].innerText.replace(/\n/g,' | '):null, scrollW:document.documentElement.scrollWidth, vw:document.documentElement.clientWidth};
 });
 console.log(JSON.stringify(m));
 await p.screenshot({path:'/downloads/yd668_top.png'});
 await p.evaluate(()=>{const sc=document.querySelector('#screen-codex'); sc.scrollTop=sc.scrollHeight*0.62;});
 await new Promise(r=>setTimeout(r,300));
 await p.screenshot({path:'/downloads/yd668_lb.png'});
 await b.close();
})();
