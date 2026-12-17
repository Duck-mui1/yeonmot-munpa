const puppeteer = require('puppeteer-core');
const port = process.argv[2] || '8899';
(async () => {
  const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--disable-dev-shm-usage']});
  const p = await b.newPage();
  await p.setViewport({width:390, height:844, deviceScaleFactor:2});
  await p.evaluateOnNewDocument((t)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:t})); }catch(e){} }, require('fs').readFileSync('/tmp/stokB','utf8').trim());
  await p.goto('https://duck-mui1.github.io/yeonmot-munpa/', {waitUntil:'networkidle2'});
  await new Promise(r=>setTimeout(r,4500));
  await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
  await new Promise(r=>setTimeout(r,900));
  await p.evaluate(()=>document.querySelector('[data-codex="dosul"]').click());
  await new Promise(r=>setTimeout(r,1200));
  const pre = await p.evaluate(()=>{ const s=document.getElementById('screen-codex'); return {sh:s.scrollHeight, ch:s.clientHeight}; });
  await p.evaluate(()=>{ const c=[...document.querySelectorAll('.codex-skill[data-skill-id]')].pop(); c.scrollIntoView({block:'center'}); });
  await new Promise(r=>setTimeout(r,500));
  const mid = await p.evaluate(()=>document.getElementById('screen-codex').scrollTop);
  await p.evaluate(()=>{ const c=[...document.querySelectorAll('.codex-skill[data-skill-id]')].pop(); c.click(); });
  await new Promise(r=>setTimeout(r,700));
  const after = await p.evaluate(()=>{
    const d=document.querySelector('.dsd'); const r=d.getBoundingClientRect();
    const s=document.getElementById('screen-codex');
    return {modalTop: Math.round(r.top), scroll: s.scrollTop, trans: getComputedStyle(s).transform};
  });
  console.log('port '+port, JSON.stringify({pre, scrollAfterScrollIntoView: mid, after}));
  await p.screenshot({path:'/downloads/live_ab_fix.png'});
  await b.close();
})();
