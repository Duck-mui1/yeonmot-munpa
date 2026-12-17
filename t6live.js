const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--disable-dev-shm-usage']});
  const p = await b.newPage();
  await p.setViewport({width:390, height:844, deviceScaleFactor:2});
  const errs=[]; p.on('pageerror', e=>errs.push(e.message));
  await p.evaluateOnNewDocument((t)=>{ try{ localStorage.setItem('ym.live.session', JSON.stringify({token:t})); }catch(e){} }, require('fs').readFileSync('/tmp/stokB','utf8').trim());
  await p.goto('https://duck-mui1.github.io/yeonmot-munpa/', {waitUntil:'networkidle2'});
  await new Promise(r=>setTimeout(r,4500));
  await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
  await new Promise(r=>setTimeout(r,600));
  await p.evaluate(()=>document.querySelector('[data-codex="dosul"]').click());
  await new Promise(r=>setTimeout(r,700));
  const ids = ['1050070','1010080','1010070'];
  for (const id of ids) {
    const ok = await p.evaluate((sid)=>{
      const c = document.querySelector('.codex-skill[data-skill-id="'+sid+'"]');
      if (!c) return false; c.click(); return true;
    }, id);
    await new Promise(r=>setTimeout(r,600));
    await p.evaluate(()=>{ window.scrollTo(0,0); });
    await new Promise(r=>setTimeout(r,250));
    const t6 = await p.evaluate(()=>{ const els=[...document.querySelectorAll('.dsd-t6')]; return els.map(e=>e.innerText.replace(/\n/g,' | ')); });
    const desc = await p.evaluate(()=>{ const d=document.querySelector('.dsd__desc'); return d? d.innerText.replace(/\n/g,' | ') : '(none)'; });
    console.log('['+id+'] found='+ok);
    console.log('  desc: '+desc);
    console.log('  t6: '+JSON.stringify(t6));
    await p.screenshot({path:'/downloads/live_t6_'+id+'.png'});
    await p.evaluate(()=>{ const x=document.querySelector('.dsd__x'); if(x) x.click(); });
    await new Promise(r=>setTimeout(r,300));
  }
  console.log('errors:', errs.slice(0,4).join(' ; ')||'(none)');
  await b.close();
})();
