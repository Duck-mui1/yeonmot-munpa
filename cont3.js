const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 await p.evaluateOnNewDocument((t)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:t})); }catch(e){} }, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4000));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='contents'); if(t)t.click();});
 await new Promise(r=>setTimeout(r,1800));
 const info=await p.evaluate(()=>{
   const txt=document.querySelector('#main-view').innerText;
   const lines=txt.split('\n').map(s=>s.trim()).filter(Boolean);
   return {hasYosin:/요신/.test(txt), hasGyegye:/결계지/.test(txt), head:lines.slice(0,40).join(' | ')};
 });
 console.log(JSON.stringify(info).slice(0,1200));
 // 결계지 카드 펼치기
 const r=await p.evaluate(()=>{
   const btns=[...document.querySelectorAll('button,a,[role=button]')];
   const gy=btns.filter(x=>/결계지/.test(x.innerText));
   if(gy[0]){gy[0].click(); return 'clicked '+gy[0].innerText.slice(0,20);}
   return 'no gyegye button; buttons='+btns.slice(0,8).map(x=>x.innerText.slice(0,12)).join(',');
 });
 console.log(r);
 await new Promise(r=>setTimeout(r,1500));
 const g=await p.evaluate(()=>{
   const txt=document.querySelector('#main-view').innerText;
   const i=txt.indexOf('결계지');
   return i<0? 'no gyegye text' : txt.slice(i,i+300).replace(/\n+/g,' | ');
 });
 console.log('gyegye:', g);
 await p.screenshot({path:process.argv[3]});
 await b.close();
})();
