const puppeteer=require('puppeteer-core');
(async()=>{
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage();
await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true});
p.on('console',m=>console.log('CONSOLE',m.type(),m.text().slice(0,200)));
p.on('pageerror',e=>console.log('PAGEERROR',e.message.slice(0,300)));
await p.evaluateOnNewDocument((t)=>localStorage.setItem('ym.live.session',JSON.stringify({token:t})),process.argv[2]);
await p.goto('http://127.0.0.1:8899/index.html?cb=dbg',{waitUntil:'networkidle2'});
await p.waitForSelector('[data-tab="codex"]');
await p.click('[data-tab="codex"]');
await new Promise(r=>setTimeout(r,800));
await p.click('[data-codex="gear"]');
await new Promise(r=>setTimeout(r,1200));
const txt=await p.evaluate(()=>document.querySelector('#codex-body').innerText.slice(0,200));
console.log('BODY',JSON.stringify(txt));
await b.close();
})().catch(e=>{console.error('ERR',e.message)});
