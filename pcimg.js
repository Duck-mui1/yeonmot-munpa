const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const fails=[];p.on('requestfailed',r=>fails.push(r.url()+' '+r.failure().errorText));
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4000));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='contents');if(t)t.click();});
 await new Promise(r=>setTimeout(r,2000));
 const o=await p.evaluate(()=>{
   const c=document.querySelector('#sec-pinned .pc__card');
   const bf=getComputedStyle(c,'::before');
   return {bgImage:bf.backgroundImage, opacity:bf.opacity, size:bf.backgroundSize, h:c.offsetHeight,
     varv:c.style.getPropertyValue('--pc-bg'),
     af:getComputedStyle(c,'::after').backgroundImage.slice(0,80)};
 });
 console.log(JSON.stringify(o));
 console.log('fails',fails.filter(f=>/content\//.test(f)).join('|')||'(none)');
 await b.close();
})();
