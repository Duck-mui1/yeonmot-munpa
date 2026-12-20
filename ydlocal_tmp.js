const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}},fs.readFileSync('/tmp/stokB.txt','utf8').trim());
 await p.goto('http://127.0.0.1:8123/index.html?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,2500));
 console.log('ver:', await p.evaluate(()=>window.APP_BUILD_VER||'(none)'));
 console.log('auth:', await p.evaluate(()=>{const a=document.querySelector('#auth-view');const m=document.querySelector('#main-view');return 'authHidden='+(a?getComputedStyle(a).display==='none':'?')+' mainHidden='+(m?m.hidden:'?');}));
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
 await new Promise(r=>setTimeout(r,900));
 await p.evaluate(()=>{const c=document.querySelector('[data-codex="yeondan"]'); if(c)c.click();});
 await new Promise(r=>setTimeout(r,900));
 // 성장 탭: 개방 2 (준형 님이 본 지점)
 await p.evaluate(()=>{const i=document.querySelector('[data-yd-calcopeninput]'); i.value='2'; i.dispatchEvent(new Event('change',{bubbles:true}));});
 await new Promise(r=>setTimeout(r,900));
 const grow=await p.evaluate(()=>{const b=document.querySelector('#codex-body');return b.innerText.slice(0,1600);});
 console.log('=== GROWTH(2개방) ===\n'+grow);
 await p.screenshot({path:'/downloads/v743_local_growth.png',fullPage:true});
 // 표 탭
 await p.evaluate(()=>{const t=[...document.querySelectorAll('[data-yd-tab]')].find(x=>x.getAttribute('data-yd-tab')==='table'); t.click();});
 await new Promise(r=>setTimeout(r,900));
 const tab=await p.evaluate(()=>{const rows=[...document.querySelectorAll('.yd-row')].slice(0,3).map(r=>r.innerText.replace(/\n/g,' / '));const card=document.querySelector('#codex-body .menu-card');return {rows, card: card?card.innerText.slice(0,500):''};});
 console.log('=== TABLE rows ===\n'+tab.rows.join('\n'));
 console.log('=== TABLE card ===\n'+tab.card);
 await p.screenshot({path:'/downloads/v743_local_table.png',fullPage:true});
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
