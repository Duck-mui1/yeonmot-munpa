const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--disable-dev-shm-usage']});
  const p = await b.newPage();
  await p.setViewport({width:390,height:844});
  await p.goto('http://127.0.0.1:8899/', {waitUntil:'domcontentloaded'});
  const r = await p.evaluate(()=>new Promise(res=>{
    const i=new Image(); i.onload=()=>res('load '+i.naturalWidth+'x'+i.naturalHeight); i.onerror=(e)=>res('error'); i.src='./assets/blessing/1BN.webp';
    setTimeout(()=>res('timeout'),4000);
  }));
  console.log('direct img:', r);
  const f = await p.evaluate(()=>fetch('./assets/blessing/1BN.webp').then(x=>x.status+' '+x.headers.get('content-type')).catch(e=>'ERR '+e));
  console.log('fetch:', f);
  await b.close();
})();
