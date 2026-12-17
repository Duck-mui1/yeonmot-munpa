const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluateOnNewDocument((t)=>{try{localStorage.setItem('ym.live.session',JSON.stringify({token:t}));}catch(e){}}, fs.readFileSync('/tmp/stokB','utf8').trim());
 await p.goto(process.argv[2],{waitUntil:'networkidle2',timeout:60000});
 await new Promise(r=>setTimeout(r,4500));
 await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(x=>x.getAttribute('data-tab')==='contents');if(t)t.click();});
 await new Promise(r=>setTimeout(r,2500));
 const cards=await p.evaluate(()=>[...document.querySelectorAll('#sec-pinned .pc__card')].map(c=>c.innerText.replace(/\n/g,' | ')));
 console.log('cards:', JSON.stringify(cards));
 // 미혹 카드 열기
 await p.evaluate(()=>{const cs=[...document.querySelectorAll('#sec-pinned .pc__card')]; const c=cs.find(x=>/미혹/.test(x.innerText)); if(c) c.querySelector('.pc__face').click();});
 await new Promise(r=>setTimeout(r,1200));
 const stage2=await p.evaluate(()=>{const cs=[...document.querySelectorAll('#sec-pinned .pc__card')]; const c=cs.find(x=>/미혹/.test(x.innerText)); return c.innerText.replace(/\n/g,' | ');});
 console.log('stage2:', stage2);
 await p.screenshot({path:process.argv[3].replace('.png','_stage2.png')});
 await p.evaluate(()=>{const cs=[...document.querySelectorAll('#sec-pinned .pc__card')]; const c=cs.find(x=>/미혹/.test(x.innerText)); const m=c.querySelector('[data-pc-more]'); if(m)m.click();});
 await new Promise(r=>setTimeout(r,2200));
 const modal=await p.evaluate(()=>{const d=document.querySelector('.pc__dialog'); if(!d) return 'NO MODAL';
   const rows=[...d.querySelectorAll('.pc__table tr')];
   return {sum:d.querySelector('.pc__dsum').innerText, rows:rows.length-1, first:rows[1]?rows[1].innerText.replace(/\n/g,' '):'', last:rows[rows.length-1]?rows[rows.length-1].innerText.replace(/\n/g,' '):''};});
 console.log('modal:', JSON.stringify(modal));
 await p.screenshot({path:process.argv[3].replace('.png','_modal.png')});
 console.log('errors:',errs.slice(0,3).join(';')||'(none)');
 await b.close();
})();
