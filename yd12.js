const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage(); await p.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true});
 await p.goto('http://127.0.0.1:8899/index.html?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{ document.querySelector('#auth-view').style.display='none'; const m=document.querySelector('#main-view'); if(m) m.hidden=false; });
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click()); await new Promise(r=>setTimeout(r,600));
 await p.evaluate(()=>{const c=document.querySelector('[data-codex="yeondan"]'); if(c)c.click();}); await new Promise(r=>setTimeout(r,900));
 await p.evaluate(()=>{const sc=document.querySelector('#screen-codex'); if(sc) sc.scrollTop=760;});
 await new Promise(r=>setTimeout(r,400));
 await p.screenshot({path:'/downloads/yd672_cards.png'});
 const m=await p.evaluate(()=>({lvlab:document.querySelector('.yd-lvpick').innerText.replace(/\n/g,' | '), cards:[...document.querySelectorAll('.yd-card')].map(c=>c.innerText.replace(/\n/g,' / ')).slice(0,2)}));
 console.log(JSON.stringify(m));
 await b.close();
})();
