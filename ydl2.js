const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}},fs.readFileSync('/tmp/stokB.txt','utf8').trim());
 await p.goto('http://127.0.0.1:8123/index.html?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,2500));
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
 await new Promise(r=>setTimeout(r,800));
 await p.evaluate(()=>{const c=document.querySelector('[data-codex="yeondan"]'); if(c)c.click();});
 await new Promise(r=>setTimeout(r,800));
 // 표 탭 마지막 행 + 개방 값 카드
 await p.evaluate(()=>{[...document.querySelectorAll('[data-yd-tab]')].find(x=>x.getAttribute('data-yd-tab')==='table').click();});
 await new Promise(r=>setTimeout(r,800));
 const t=await p.evaluate(()=>{const rows=[...document.querySelectorAll('.yd-row')];const cards=[...document.querySelectorAll('#codex-body .menu-card')];return {n:rows.length, first:rows[0].innerText.replace(/\n/g,' / '), last:rows[rows.length-1].innerText.replace(/\n/g,' / '), lbCard: cards.map(c=>c.innerText).find(x=>x.indexOf('개방 값')>=0||'').slice(0,600)};});
 console.log('rows:',t.n);
 console.log('FIRST:',t.first);
 console.log('LAST:',t.last);
 console.log('LBCARD:',t.lbCard);
 await p.screenshot({path:'/downloads/v743_local_table.png',fullPage:true});
 // 성장 탭 0개방
 await p.evaluate(()=>{[...document.querySelectorAll('[data-yd-tab]')].find(x=>x.getAttribute('data-yd-tab')==='growth').click();});
 await new Promise(r=>setTimeout(r,700));
 const g0=await p.evaluate(()=>{const i=document.querySelector('[data-yd-calcopeninput]'); i.value='0'; i.dispatchEvent(new Event('change',{bubbles:true})); return 1;});
 await new Promise(r=>setTimeout(r,700));
 console.log('=== GROWTH(0) ===\n'+await p.evaluate(()=>document.querySelector('#codex-body').innerText.split('능력치 1레벨당')[0]));
 // 성장 탭 29개방
 await p.evaluate(()=>{const i=document.querySelector('[data-yd-calcopeninput]'); i.value='29'; i.dispatchEvent(new Event('change',{bubbles:true}));});
 await new Promise(r=>setTimeout(r,700));
 const g29=await p.evaluate(()=>document.querySelector('#codex-body').innerText);
 console.log('=== GROWTH(29) head ===\n'+g29.split('능력치 1레벨당')[0].slice(0,900));
 await p.screenshot({path:'/downloads/v743_local_growth29.png',fullPage:true});
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
