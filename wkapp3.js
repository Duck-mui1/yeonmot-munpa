const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:1200,deviceScaleFactor:2});
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,5000));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>/내정보/.test(x.innerText));if(t)t.click();});
 await new Promise(r=>setTimeout(r,2000));
 await p.evaluate(()=>{const rows=[...document.querySelectorAll('button')].filter(e=>/주간보고 · 참석 현황 보기/.test(e.innerText||''));if(rows.length)rows[rows.length-1].click();});
 await new Promise(r=>setTimeout(r,4000));
 await p.evaluate(()=>{const leaf=[...document.querySelectorAll('*')].find(e=>e.children.length===0 && /주간보고/.test(e.textContent||''));let n=leaf;for(let i=0;i<4&&n;i++){if(n.tagName==='BUTTON'){n.click();return;}n=n.parentElement;}});
 await new Promise(r=>setTimeout(r,4000));
 const st=await p.evaluate(()=>{
   const body=document.body.innerText; const i=body.indexOf('신기 쟁탈전');
   return i>=0?body.slice(Math.max(0,i-120),i+420).replace(/\n+/g,' | '):'(no summary)';
 });
 console.log('after:',st);
 await p.evaluate(()=>{const leaf=[...document.querySelectorAll('*')].find(e=>e.children.length===0 && /주간보고/.test(e.textContent||''));if(leaf)leaf.scrollIntoView({block:'start'});});
 await new Promise(r=>setTimeout(r,600));
 await p.screenshot({path:process.argv[3]});
 await b.close();
})();
