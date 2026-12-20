const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:1400,deviceScaleFactor:2});
 await p.evaluateOnNewDocument((tk)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:tk})); }catch(e){} }, fs.readFileSync('/tmp/stokB.txt','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3500));
 const m=async(label)=>{
   const r=await p.evaluate(()=>{
     const v=document.querySelector('.myhome__act-v[data-mh-sum="hw"]');
     const rc=v.getBoundingClientRect();
     const lh=parseFloat(getComputedStyle(v).lineHeight)||14;
     return {txt:v.textContent, fs:getComputedStyle(v).fontSize, w:Math.round(rc.width), h:Math.round(rc.height), lines:Math.round(rc.height/lh), over:v.scrollWidth>v.clientWidth, sw:v.scrollWidth, cw:v.clientWidth};
   });
   console.log(label, JSON.stringify(r));
 };
 await m('empty');
 let card=await p.$('#myhome-card'); if(card) await card.screenshot({path:'/downloads/hw753_home_0.png'});
 // 값이 있는 상태로 바꿔 측정 (표시만, 저장 안 함)
 await p.evaluate(()=>{const v=document.querySelector('.myhome__act-v[data-mh-sum="hw"]'); v.textContent='일일 67% · 주간 25% · 매칭 0%'; if(window.fitHwSummary){} });
 await p.evaluate(()=>{const v=document.querySelector('.myhome__act-v[data-mh-sum="hw"]'); v.style.fontSize=''; for(const s of [11,10.5,10,9.5,9]){ v.style.fontSize=s+'px'; if(v.scrollWidth<=v.clientWidth) break; } });
 await m('filled67');
 card=await p.$('#myhome-card'); if(card) await card.screenshot({path:'/downloads/hw753_home_67.png'});
 await p.evaluate(()=>{const v=document.querySelector('.myhome__act-v[data-mh-sum="hw"]'); v.textContent='일일 100% · 주간 100% · 매칭 100%'; v.style.fontSize=''; for(const s of [11,10.5,10,9.5,9]){ v.style.fontSize=s+'px'; if(v.scrollWidth<=v.clientWidth) break; } });
 await m('filled100');
 card=await p.$('#myhome-card'); if(card) await card.screenshot({path:'/downloads/hw753_home_100.png'});
 await b.close();
})();
