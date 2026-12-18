const puppeteer=require('puppeteer-core');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 for (const w of [360,390]) {
  const p=await b.newPage(); await p.setViewport({width:w,height:800,deviceScaleFactor:2,isMobile:true});
  await p.goto('http://127.0.0.1:8899/index.html?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
  await new Promise(r=>setTimeout(r,1200));
  await p.evaluate(()=>{ document.querySelector('#auth-view').style.display='none'; const m=document.querySelector('#main-view'); if(m) m.hidden=false; });
  await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click()); await new Promise(r=>setTimeout(r,600));
  await p.evaluate(()=>{const c=document.querySelector('[data-codex="treasure"]'); if(c)c.click();}); await new Promise(r=>setTimeout(r,800));
  const m=await p.evaluate(()=>{
    const sc=document.querySelector('#screen-codex');
    sc.scrollTop = sc.scrollHeight;
    const cards=[...document.querySelectorAll('.codex-mon--region')];
    const last=cards[cards.length-1].getBoundingClientRect();
    const tab=document.querySelector('.tabbar').getBoundingClientRect();
    return {vw:document.documentElement.clientWidth, scrollW:document.documentElement.scrollWidth,
      lastCard:[Math.round(last.left),Math.round(last.right),Math.round(last.bottom)], tabTop:Math.round(tab.top),
      gap: Math.round(tab.top-last.bottom), cardH: Math.round(last.height)};
  });
  console.log(w, JSON.stringify(m));
  await p.screenshot({path:'/downloads/tr_after_'+w+'.png'});
  await p.close();
 }
 await b.close();
})();
