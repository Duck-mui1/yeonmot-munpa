const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage(); await p.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true});
 await p.goto('http://127.0.0.1:8899/index.html?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{ document.querySelector('#auth-view').style.display='none'; const m=document.querySelector('#main-view'); if(m) m.hidden=false; });
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click()); await new Promise(r=>setTimeout(r,600));
 await p.evaluate(()=>{const c=document.querySelector('[data-codex="yeondan"]'); if(c)c.click();}); await new Promise(r=>setTimeout(r,900));
 await p.evaluate(()=>{const t=document.querySelector('[data-yd-tab="table"]'); if(t) t.click();}); await new Promise(r=>setTimeout(r,800));
 const m=await p.evaluate(()=>{
   const rows=[...document.querySelectorAll('.yd-row')];
   return {ver:(document.body.innerText.match(/v\d{3}/)||[])[0], n:rows.length, r0:rows[0]?rows[0].innerText.replace(/\n/g,' | '):null, w:document.documentElement.scrollWidth, vw:document.documentElement.clientWidth};
 });
 console.log(JSON.stringify(m));
 await p.screenshot({path:'/downloads/yd674_table.png'});
 await b.close();
})();
