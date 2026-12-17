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
 // 첫 카드(요신) 펼치기
 const r1=await p.evaluate(()=>{
   const btn=[...document.querySelectorAll('button,a,[role=button]')].find(x=>/참여자 보기/.test(x.innerText));
   if(!btn) return 'none';
   btn.click(); return btn.innerText.trim();
 });
 await new Promise(r=>setTimeout(r,1500));
 const c1=await p.evaluate(()=>{
   const rows=[...document.querySelectorAll('tr')];
   const data=rows.filter(tr=>tr.querySelectorAll('td').length>=3);
   const last=data.length? data[data.length-1].innerText.replace(/\n/g,' '):'';
   return {rows:data.length, last};
 });
 console.log('yosin', r1, JSON.stringify(c1));
 await p.screenshot({path:process.argv[3]});
 await b.close();
})();
