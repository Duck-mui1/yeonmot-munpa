const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 await p.evaluateOnNewDocument((t)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:t})); }catch(e){} }, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3500));
 const live = process.argv[2].indexOf('127.0.0.1')<0;
 if(!live) await p.evaluate(()=>{document.querySelector('#auth-view').style.display='none'; const m=document.querySelector('#main-view'); m.hidden=false; m.style.display='block';});
 for (const t of ['home','contents','members','me']) {
   await p.evaluate((tt)=>{const b=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')===tt); if(b)b.click();}, t);
   await new Promise(r=>setTimeout(r,1200));
   const tofu=await p.evaluate(()=>{
     const walk=document.createTreeWalker(document.querySelector('#main-view')||document.body, NodeFilter.SHOW_TEXT);
     let n, bad=[];
     while(n=walk.nextNode()){
       const s=n.nodeValue||'';
       if(/[\uFFFD\u25A1]/.test(s)) bad.push(s.trim().slice(0,20));
     }
     return bad;
   });
   console.log(t, 'tofu', JSON.stringify(tofu));
   await p.screenshot({path:'/downloads/v620_tab_'+t+'.png'});
 }
 await b.close();
})();
