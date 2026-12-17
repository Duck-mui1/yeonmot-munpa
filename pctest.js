const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 for (const vp of [{w:390,h:844,n:'m'},{w:1024,h:900,n:'pc'}]) {
  const p=await b.newPage();
  await p.setViewport({width:vp.w,height:vp.h,deviceScaleFactor:2});
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
  await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
  await new Promise(r=>setTimeout(r,4000));
  await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='contents');if(t)t.click();});
  await new Promise(r=>setTimeout(r,2200));
  const s1=await p.evaluate(()=>[...document.querySelectorAll('#sec-pinned .pc__card')].map(c=>({t:c.querySelector('.pc__title').textContent, hasMeta:!!c.querySelector('.pc__week'), txt:c.innerText.replace(/\n/g,' | '), h:c.offsetHeight, w:c.offsetWidth})));
  console.log(vp.n,'stage1',JSON.stringify(s1));
  await p.evaluate(()=>{const y=document.querySelector('#sec-pinned'); if(y) y.scrollIntoView({block:'start'});});
  await new Promise(r=>setTimeout(r,900));
  await p.screenshot({path:process.argv[3].replace('.png','_'+vp.n+'_1.png')});
  await p.evaluate(()=>{document.querySelector('#sec-pinned .pc__face').click();});
  await new Promise(r=>setTimeout(r,1200));
  const s2=await p.evaluate(()=>[...document.querySelectorAll('#sec-pinned .pc__card')].map(c=>c.innerText.replace(/\n/g,' | ')));
  console.log(vp.n,'stage2',JSON.stringify(s2));
  await p.screenshot({path:process.argv[3].replace('.png','_'+vp.n+'_2.png')});
  await p.evaluate(()=>{document.querySelector('#sec-pinned [data-pc-more]').click();});
  await new Promise(r=>setTimeout(r,2000));
  const m=await p.evaluate(()=>{const d=document.querySelector('.pc__dialog'); return d?{title:d.querySelector('.pc__dtitle').textContent, sum:d.querySelector('.pc__dsum')?d.querySelector('.pc__dsum').textContent:'', rows:d.querySelectorAll('.pc__table tr').length, w:d.offsetWidth, h:d.offsetHeight}:null;});
  console.log(vp.n,'modal', JSON.stringify(m));
  await p.screenshot({path:process.argv[3].replace('.png','_'+vp.n+'_3.png')});
  const closed=await p.evaluate(()=>{const c=document.querySelector('.pc__dclose'); if(c)c.click(); return !document.querySelector('.pc__dialog');});
  const back1=await p.evaluate(()=>{document.querySelector('#sec-pinned .pc__face').click(); return !document.querySelector('#sec-pinned .pc__week');});
  console.log(vp.n,'closed', closed, 'backToStage1', back1, 'errors:',errs.slice(0,3).join(';')||'(none)');
  await p.close();
 }
 await b.close();
})();
