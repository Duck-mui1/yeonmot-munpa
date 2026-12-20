const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}},fs.readFileSync('/tmp/stokB.txt','utf8').trim());
 await p.goto('http://127.0.0.1:8123/index.html?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,2200));
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
 await new Promise(r=>setTimeout(r,800));
 await p.evaluate(()=>{const c=document.querySelector('[data-codex="yeondan"]'); if(c)c.click();});
 await new Promise(r=>setTimeout(r,800));
 await p.evaluate(()=>{const i=document.querySelector('[data-yd-calcopeninput]'); i.value='29'; i.dispatchEvent(new Event('change',{bubbles:true}));});
 await new Promise(r=>setTimeout(r,800));
 const t=await p.evaluate(()=>document.querySelector('#codex-body').innerText.split('능력치 1레벨당')[0]);
 console.log('=== 29개방 ===\n'+t.slice(300));
 await p.screenshot({path:'/downloads/v743_local_growth29.png',fullPage:true});
 // 2개방 성장 화면 (준형 님이 본 지점) 최종 캡처
 await p.evaluate(()=>{const i=document.querySelector('[data-yd-calcopeninput]'); i.value='2'; i.dispatchEvent(new Event('change',{bubbles:true}));});
 await new Promise(r=>setTimeout(r,800));
 await p.screenshot({path:'/downloads/v743_local_growth2.png',fullPage:true});
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
