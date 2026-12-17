const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--disable-dev-shm-usage']});
  const page = await browser.newPage();
  await page.setViewport({width:390, height:844, deviceScaleFactor:2});
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: '+e.message));
  await page.goto('http://127.0.0.1:8899/', {waitUntil:'networkidle2', timeout:60000});
  await new Promise(r=>setTimeout(r,2000));
  await page.evaluate(()=>{ const b=document.getElementById('trial-btn'); if(b) b.click(); });
  await new Promise(r=>setTimeout(r,1500));
  await page.evaluate(()=>{ const a=document.getElementById('auth-view'); if(a) a.style.display='none';
    const m=document.getElementById('main-view'); if(m){ m.hidden=false; m.style.display='block'; } });
  await page.evaluate(()=>{ const t=document.querySelector('.tab[data-tab=codex]'); if(t) t.click(); });
  await new Promise(r=>setTimeout(r,800));
  await page.evaluate(()=>document.querySelector('[data-codex="dosul"]').click());
  await new Promise(r=>setTimeout(r,800));
  const ids = ['1120055','1050070','1120030','1070042','1010080','1110070','1030080'];
  for (const id of ids) {
    const ok = await page.evaluate((sid)=>{
      const c = document.querySelector('.codex-skill[data-skill-id="'+sid+'"]');
      if (!c) return false; c.click(); return true;
    }, id);
    await new Promise(r=>setTimeout(r,500));
    const txt = await page.evaluate(()=>{ const d=document.querySelector('.dsd__desc'); return d? d.innerText.replace(/\n/g,' | ') : '(none)'; });
    const facts = await page.evaluate(()=>{ const f=document.querySelector('.dsd__facts'); return f? f.innerText.replace(/\n/g,' ') : ''; });
    console.log('['+id+'] found='+ok);
    console.log('  desc: '+txt);
    console.log('  facts: '+facts);
    if (id === '1050070' || id === '1120030') {
      await page.screenshot({path:'/downloads/dsd_'+id+'.png'});
    }
    // close modal
    await page.evaluate(()=>{ const x=document.querySelector('.dsd__x'); if(x) x.click(); });
    await new Promise(r=>setTimeout(r,300));
  }
  console.log('--- errors ---'); console.log(errs.slice(0,5).join('\n')||'(none)');
  await browser.close();
})();
