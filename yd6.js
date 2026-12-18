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
    const cont=document.querySelector('.codex-mons'); const r=document.querySelector('.codex-mon--region');
    if(!r) return {no:true, html:document.querySelector('#codex-body').innerHTML.slice(0,200)};
    const cr=cont.getBoundingClientRect(), rr=r.getBoundingClientRect();
    return {vw:document.documentElement.clientWidth, scrollW:document.documentElement.scrollWidth,
      cont:[Math.round(cr.left),Math.round(cr.right)], card:[Math.round(rr.left),Math.round(rr.right)]};
  });
  console.log(w, JSON.stringify(m));
  await p.screenshot({path:'/downloads/tr2_'+w+'.png'});
  await p.close();
 }
 await b.close();
})();
