const puppeteer=require('puppeteer-core');
const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:1400,deviceScaleFactor:2});
 await p.evaluateOnNewDocument((tk)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:tk})); }catch(e){} }, fs.readFileSync('/tmp/stokB.txt','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3500));
 const seeded=await p.evaluate(()=>{
   const D=window.YM_HOMEWORK||{daily:[],weekly:[],server:[]};
   const keyOf=(it)=>it.k||it.n;
   let lk=null; for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if(k&&k.indexOf('ym.hw.v1')===0){ lk=k; } }
   if(!lk) return {err:'no store key'};
   const st=JSON.parse(localStorage.getItem(lk)||'{}');
   const pick=(arr,n)=>arr.slice(0,n).map(keyOf);
   st.daily=st.daily||{key:'',done:{}}; st.weekly=st.weekly||{key:'',done:{}}; st.server=st.server||{key:'',done:{}};
   st.daily.done={}; pick(D.daily,6).forEach(k=>st.daily.done[k]=1);
   st.weekly.done={}; pick(D.weekly,4).forEach(k=>st.weekly.done[k]=1);
   st.server.done={};
   localStorage.setItem(lk, JSON.stringify(st));
   return {storeKey:lk, daily:Object.keys(st.daily.done).length, weekly:Object.keys(st.weekly.done).length};
 });
 console.log('seeded:',JSON.stringify(seeded));
 await p.reload({waitUntil:'networkidle2'});
 await new Promise(r=>setTimeout(r,3500));
 const info=await p.evaluate(()=>{
   const v=document.querySelector('.myhome__act-v[data-mh-sum="hw"]');
   const r=v.getBoundingClientRect();
   const lh=parseFloat(getComputedStyle(v).lineHeight)||14;
   return {txt:v.textContent, w:r.width, h:r.height, lines:Math.round(r.height/lh), actH:v.closest('.myhome__act').getBoundingClientRect().height};
 });
 console.log('home hw summary:', JSON.stringify(info));
 const card=await p.$('#myhome-card');
 if(card) await card.screenshot({path:'/downloads/hw752_home_filled.png'});
 // 원복: 로컬 저장소의 체크만 비웁니다(서버에는 보내지 않음)
 await p.evaluate(()=>{
   let lk=null; for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if(k&&k.indexOf('ym.hw.v1')===0){ lk=k; } }
   const st=JSON.parse(localStorage.getItem(lk)||'{}');
   ['daily','weekly','server'].forEach(s=>{ if(st[s]) st[s].done={}; });
   localStorage.setItem(lk, JSON.stringify(st));
 });
 await p.reload({waitUntil:'networkidle2'});
 await new Promise(r=>setTimeout(r,3000));
 const after=await p.evaluate(()=>{const v=document.querySelector('.myhome__act-v[data-mh-sum="hw"]'); return v?v.textContent:'';});
 console.log('after reset:', after);
 await b.close();
})();
