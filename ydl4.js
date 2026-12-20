const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true});
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}},fs.readFileSync('/tmp/stokB.txt','utf8').trim());
 await p.goto('http://127.0.0.1:8123/index.html?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,2200));
 await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
 await new Promise(r=>setTimeout(r,800));
 await p.evaluate(()=>{const c=document.querySelector('[data-codex="yeondan"]'); if(c)c.click();});
 await new Promise(r=>setTimeout(r,800));
 await p.evaluate(()=>{const i=document.querySelector('[data-yd-calcopeninput]'); i.value='2'; i.dispatchEvent(new Event('change',{bubbles:true}));});
 await new Promise(r=>setTimeout(r,900));
 // 성장 탭 카드 두 장
 const cards=await p.$$('#codex-body .menu-card');
 console.log('cards',cards.length);
 await cards[0].screenshot({path:'/downloads/v743_card_next.png'});
 await cards[2].screenshot({path:'/downloads/v743_card_total.png'});
 // 표 탭: 1개방 행과 개방 값 카드
 await p.evaluate(()=>{[...document.querySelectorAll('[data-yd-tab]')].find(x=>x.getAttribute('data-yd-tab')==='table').click();});
 await new Promise(r=>setTimeout(r,900));
 const rows=await p.$$('.yd-row');
 await rows[1].screenshot({path:'/downloads/v743_row_1.png'});
 const tc=await p.$$('#codex-body .menu-card');
 console.log('tablecards',tc.length);
 await tc[tc.length-1].screenshot({path:'/downloads/v743_card_lbvalues.png'});
 await b.close();
})();
