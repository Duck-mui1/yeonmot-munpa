const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4000));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='codex'); if(t)t.click();});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>{const it=[...document.querySelectorAll('[data-codex]')].find(x=>x.getAttribute('data-codex')==='blessing'); if(it)it.click();});
 await new Promise(r=>setTimeout(r,1500));
 // 등급 필터별로 카드 열고 돌파 최대 확인
 const out=[];
 for (const g of ['일반','희귀','영웅','전설']) {
   const r=await p.evaluate((g)=>{
     const btn=[...document.querySelectorAll('[data-bless-filter="grade"]')].find(b=>b.getAttribute('data-bless-value')===g);
     if(btn) btn.click();
     return !!btn;
   }, g);
   await new Promise(r2=>setTimeout(r2,900));
   const c=await p.evaluate(()=>{
     const card=[...document.querySelectorAll('.codex-list [data-blessing], .codex-card, [data-bless]')][0];
     if(card){card.click(); return 'clicked';} return 'noclick';
   });
   await new Promise(r2=>setTimeout(r2,1200));
   const st=await p.evaluate(()=>{
     const tr=[...document.querySelectorAll('[data-bless-tr]')];
     const plus=tr.find(b=>b.getAttribute('data-bless-tr')==='1');
     let n=0, guard=0;
     while(plus && guard++<15){ plus.click(); }
     const lbl=document.querySelector('.dsd-lv--tr .dsd-lv__n');
     return {hasTr:!!lbl, label:lbl?lbl.innerText:''};
   });
   // close modal
   await p.evaluate(()=>{const c=document.querySelector('.codex-modal__close,[data-modal-close]'); if(c)c.click();});
   await new Promise(r2=>setTimeout(r2,700));
   out.push(g+': '+JSON.stringify(st)+' filterClicked='+r);
 }
 console.log(out.join('\n'));
 await p.screenshot({path:process.argv[3]});
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
