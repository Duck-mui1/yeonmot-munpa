const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,3500));
 // 저장 상태에 파멸 도술(낙뢰 1070012)을 1번 칸에 넣고 계수를 118.8%로 고정 → 표시 계수 118.8% 상황 재현
 await p.evaluate(()=>{
   let s={};
   try{s=JSON.parse(localStorage.getItem('ym.dosul.v1')||'{}');}catch(e){s={};}
   s.slots=Array.isArray(s.slots)&&s.slots.length===8?s.slots:[null,null,null,null,null,null,null,null];
   s.slots[0]=1070012;
   s.override=Object.assign({},s.override||{},{'1070012':{c:118.8}});
   s.enhance={};s.trans={};
   s.dmgIn={atk:47122,normal:3.24,line:10,crit:23.19,style:'cataclysm'};
   localStorage.setItem('ym.dosul.v1',JSON.stringify(s));
 });
 await p.reload({waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4000));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='dosul');if(t)t.click();});
 await new Promise(r=>setTimeout(r,2500));
 await p.waitForSelector('[data-dmg="atk"]',{timeout:20000});
 const out=await p.evaluate(()=>{
   const card=document.querySelector('.ds-dmg');
   if(!card)return {err:'no card'};
   const rows=[...card.querySelectorAll('.ds-dmg__row')].map(r=>{
     const c=r.querySelectorAll('.ds-dmg__val');
     return {name:(r.querySelector('.ds-dmg__name')||{}).innerText.replace(/\n/g,' / '), coeff:(r.querySelector('.ds-dmg__coeff')||{}).innerText, line:r.getAttribute('data-line'), nocrit:c[0]?c[0].textContent:'', crit:c[1]?c[1].textContent:''};
   });
   const inp={};
   ['atk','normal','line','crit','style'].forEach(k=>{const e=document.querySelector('[data-dmg="'+k+'"]');inp[k]=e?e.value:null;});
   return {title:(card.querySelector('.ds-block__title')||{}).innerText, inputs:inp, rows:rows};
 });
 console.log(JSON.stringify(out,null,1));
 await p.evaluate(()=>{const c=document.querySelector('.ds-dmg');if(c)c.scrollIntoView({block:'center'});});
 await new Promise(r=>setTimeout(r,400));
 await p.screenshot({path:process.argv[3]});
 console.log('errors:',errs.slice(0,2).join(';')||'(none)');
 await b.close();
})();
