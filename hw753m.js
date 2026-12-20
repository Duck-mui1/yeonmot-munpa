const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:1400,deviceScaleFactor:2});
 await p.evaluateOnNewDocument((tk)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:tk})); }catch(e){} }, fs.readFileSync('/tmp/stokB.txt','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3500));
 const res=await p.evaluate(()=>{
   const v=document.querySelector('.myhome__act-v[data-mh-sum="hw"]');
   const avail=v.getBoundingClientRect().width;
   const cs=getComputedStyle(v);
   const mk=(txt,fs,ls)=>{
     const s=document.createElement('span');
     s.style.cssText='position:absolute;visibility:hidden;white-space:nowrap;font-weight:'+cs.fontWeight+';font-family:'+cs.fontFamily+';font-size:'+fs+'px;letter-spacing:'+ls;
     s.textContent=txt; document.body.appendChild(s);
     const w=s.getBoundingClientRect().width; s.remove(); return Math.round(w*10)/10;
   };
   const out={avail:Math.round(avail)};
   const cases={
     A:'일일 67% · 주간 25% · 매칭 0%',
     A100:'일일 100% · 주간 100% · 매칭 100%',
     B:'일 67% · 주 25% · 매 0%',
     B100:'일 100% · 주 100% · 매 100%',
     C:'일일67 · 주간25 · 매칭0%',
     C100:'일일100 · 주간100 · 매칭100%',
     D:'일일 67 · 주간 25 · 매칭 0%'
   };
   for(const k in cases){
     out[k]={};
     [[11,'-.01em'],[10.5,'-.02em'],[10,'-.02em'],[9.5,'-.03em'],[9,'-.03em']].forEach(([fs,ls])=>{
       out[k][fs]=mk(cases[k],fs,ls);
     });
   }
   return out;
 });
 console.log(JSON.stringify(res,null,1));
 await b.close();
})();
