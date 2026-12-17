const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:1100,deviceScaleFactor:2});
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,5000));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>/내정보/.test(x.innerText));if(t)t.click();});
 await new Promise(r=>setTimeout(r,2000));
 await new Promise(r=>setTimeout(r,500));
 const clicked=await p.evaluate(()=>{
   const leaf=[...document.querySelectorAll('*')].find(e=>e.children.length===0 && /주간보고/.test(e.textContent||''));
   if(!leaf) return 'no-leaf';
   let n=leaf;
   for(let i=0;i<4&&n;i++){ if(n.tagName==='BUTTON'||n.tagName==='SUMMARY'||(n.getAttribute&&n.getAttribute('role')==='button')){n.click();return 'clicked '+n.tagName;} n=n.parentElement; }
   leaf.click(); return 'clicked leaf';
 });
 await new Promise(r=>setTimeout(r,2500));
 const body=await p.evaluate(()=>document.body.innerText);
 const i=body.indexOf('주간보고');
 console.log(clicked,'|',body.slice(i,i+420).replace(/\n+/g,' | '));
 await p.evaluate(()=>{const leaf=[...document.querySelectorAll('*')].find(e=>e.children.length===0 && /주간보고/.test(e.textContent||''));if(leaf)leaf.scrollIntoView({block:'start'});});
 await new Promise(r=>setTimeout(r,600));
 await p.screenshot({path:process.argv[3]});
 await b.close();
})();
