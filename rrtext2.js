const puppeteer = require('puppeteer-core');
(async () => {
  const url = process.argv[2];
  const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox'], headless:'new'});
  const p = await b.newPage();
  await p.setViewport({width:390, height:900, deviceScaleFactor:2});
  await p.goto(url, {waitUntil:'networkidle2', timeout:60000});
  await new Promise(r=>setTimeout(r,4000));
  const frames = p.frames();
  console.log('frames', frames.length);
  for (const f of frames) {
    try { const t = await f.evaluate(()=>document.body ? document.body.innerText : '');
      console.log('FRAME', f.url().slice(0,60), 'len', t.length);
      if (t.length > 100) {
        const old=['두렉','제력단','왼새벽','소붕','껌짝상자','이요울','그윰하루','전장술식','귀순','푸른지옥','쫄까말까','궁정거래위원회'];
        const neu=['듀렉','저격단','잎새별','소봉','깜짝상자','이요올','그믐하루','잔상술식','뀨순','푸르지옥','줄까말까','공정거래위원회'];
        console.log('OLD', old.filter(x=>t.includes(x)));
        console.log('NEW', neu.filter(x=>t.includes(x)));
        console.log('SAMPLE', JSON.stringify(t.slice(0,300)));
      }
    } catch(e) { console.log('ERR', e.message.slice(0,80)); }
  }
  await b.close();
})();
