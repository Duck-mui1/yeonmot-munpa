const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--disable-dev-shm-usage']});
  const p = await b.newPage();
  await p.setViewport({width:390, height:844, deviceScaleFactor:2});
  await p.goto('http://127.0.0.1:8899/', {waitUntil:'networkidle2'});
  await new Promise(r=>setTimeout(r,1500));
  await p.evaluate(()=>{ const t=document.getElementById('trial-btn'); if(t) t.click(); });
  await new Promise(r=>setTimeout(r,1500));
  await p.evaluate(()=>{ const a=document.getElementById('auth-view'); if(a) a.style.display='none'; const m=document.getElementById('main-view'); if(m){m.hidden=false;m.style.display='block';} });
  await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
  await new Promise(r=>setTimeout(r,900));
  await p.evaluate(()=>document.querySelector('[data-codex="dosul"]').click());
  await new Promise(r=>setTimeout(r,1200));
  await p.evaluate(()=>{ const s=document.getElementById('screen-codex'); if(s) s.scrollTop=900; });
  await new Promise(r=>setTimeout(r,400));
  const info = await p.evaluate(()=>{
    const out = {};
    const s = document.getElementById('screen-codex');
    out.scrollTop = s.scrollTop;
    // ancestors chain computed transform
    let el = s, chain = [];
    while (el && el !== document.documentElement) {
      const cs = getComputedStyle(el);
      chain.push({id: el.id||el.className, transform: cs.transform, filter: cs.filter, willChange: cs.willChange, contain: cs.contain, perspective: cs.perspective, backdrop: cs.backdropFilter});
      el = el.parentElement;
    }
    out.chain = chain;
    const card = document.querySelector('.codex-skill[data-skill-id="1010080"]');
    if (card) card.click();
    return out;
  });
  await new Promise(r=>setTimeout(r,700));
  const after = await p.evaluate(()=>{
    const d = document.querySelector('.dsd');
    const r = d ? d.getBoundingClientRect() : null;
    const cs = d ? getComputedStyle(d) : null;
    return {top: r && r.top, pos: cs && cs.position, screenScroll: document.getElementById('screen-codex').scrollTop,
      scTrans: getComputedStyle(document.getElementById('screen-codex')).transform};
  });
  console.log(JSON.stringify(info, null, 1));
  console.log('AFTER', JSON.stringify(after));
  await p.screenshot({path:'/downloads/bug_scroll_modal.png'});
  await b.close();
})();
