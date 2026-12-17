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
 for (const g of ['전설','일반']) {
   await p.evaluate((g)=>{const btn=[...document.querySelectorAll('[data-bless-filter="grade"]')].find(b=>b.getAttribute('data-bless-value')===g); if(btn)btn.click();}, g);
   await new Promise(r=>setTimeout(r,900));
   // 나비 가호 장식1 열기
   await p.evaluate(()=>{
     const cards=[...document.querySelectorAll('[data-bless]')];
     const c=cards.find(x=>/나비/.test(x.innerText)) || cards[0];
     if(c)c.click();
   });
   await new Promise(r=>setTimeout(r,1300));
   const o=await p.evaluate(()=>{
     const t=[...document.querySelectorAll('.dsd-badge--grade')].map(x=>x.innerText).join(',');
     const rows=[...document.querySelectorAll('table tr')].filter(tr=>tr.querySelectorAll('td').length>=2);
     const trRow=rows.find(r=>/^\+1$/.test(r.querySelectorAll('td')[0].innerText.trim()));
     const base=[...document.querySelectorAll('table tr')].slice(0,3).map(r=>r.innerText.replace(/\n/g,' '));
     return {grade:t, tr1: trRow? trRow.innerText.replace(/\n/g,' / '):'', base: base.join(' | ')};
   });
   console.log(g, JSON.stringify(o));
   // 돌파 표로 스크롤
   await p.evaluate(()=>{const secs=[...document.querySelectorAll('.dsd__sec')]; const t=secs.find(s=>/돌파 옵션/.test(s.innerText)); if(t) t.scrollIntoView({block:'start'});});
   await new Promise(r=>setTimeout(r,700));
   await p.screenshot({path:process.argv[3].replace('.png','_'+g+'.png')});
   await p.evaluate(()=>{const c=document.querySelector('.codex-modal__close,[data-modal-close],.codex-modal [data-close]'); if(c)c.click();});
   await new Promise(r=>setTimeout(r,700));
 }
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
