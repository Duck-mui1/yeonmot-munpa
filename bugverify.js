const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--disable-dev-shm-usage']});
  const p = await b.newPage();
  await p.setViewport({width:390, height:844, deviceScaleFactor:2});
  const errs=[]; p.on('pageerror', e=>errs.push(e.message));
  await p.goto('http://127.0.0.1:8899/', {waitUntil:'networkidle2'});
  await new Promise(r=>setTimeout(r,1500));
  await p.evaluate(()=>{ const t=document.getElementById('trial-btn'); if(t) t.click(); });
  await new Promise(r=>setTimeout(r,1500));
  await p.evaluate(()=>{ const a=document.getElementById('auth-view'); if(a) a.style.display='none'; const m=document.getElementById('main-view'); if(m){m.hidden=false;m.style.display='block';} });
  await p.evaluate(()=>document.querySelector('.tab[data-tab=codex]').click());
  await new Promise(r=>setTimeout(r,900));

  async function openSection(key){
    await p.evaluate((k)=>document.querySelector('[data-codex="'+k+'"]').click(), key);
    await new Promise(r=>setTimeout(r,1200));
  }
  async function tapAfterScroll(sel, scrollTop){
    await p.evaluate((s,st)=>{ const el=document.getElementById('screen-codex'); el.scrollTop=st; }, sel, scrollTop);
    await new Promise(r=>setTimeout(r,500));
    const pos = await p.evaluate((s)=>{
      const els=[...document.querySelectorAll(s)];
      for (const e of els){
        const r=e.getBoundingClientRect();
        if (r.top>100 && r.bottom<800) return {x:r.left+r.width/2, y:r.top+r.height/2, scroll: document.getElementById('screen-codex').scrollTop};
      }
      return null;
    }, sel);
    if (!pos) { console.log('no visible card for '+sel); return null; }
    await p.mouse.click(pos.x, pos.y);
    await new Promise(r=>setTimeout(r,700));
    return await p.evaluate(()=>{
      const d=document.querySelector('.dsd')||document.querySelector('.codex-modal');
      const r=d?d.getBoundingClientRect():null;
      return {modal: d?d.className:'(none)', top: r&&Math.round(r.top), h: r&&Math.round(r.height),
        scroll: document.getElementById('screen-codex').scrollTop,
        trans: getComputedStyle(document.getElementById('screen-codex')).transform};
    });
  }
  await openSection('dosul');
  await p.evaluate(()=>document.querySelector('.codex-skill[data-skill-id]').click());
  await new Promise(r=>setTimeout(r,700));
  const probe = await p.evaluate(()=>{ const el=document.getElementById('screen-codex'); el.scrollTop=900;
    const d=document.querySelector('.dsd'); const r=d.getBoundingClientRect();
    return {scroll: el.scrollTop, modalTop: Math.round(r.top), trans: getComputedStyle(el).transform}; });
  console.log('스크롤 후 모달 고정 확인:', JSON.stringify(probe));
  await p.evaluate(()=>{ const x=document.querySelector('.dsd__x'); if(x) x.click(); });
  await new Promise(r=>setTimeout(r,400));
  console.log('도술:', JSON.stringify(await tapAfterScroll('.codex-skill[data-skill-id]', 900)));
  await p.screenshot({path:'/downloads/fix_after_scroll_dosul.png'});
  await p.evaluate(()=>{ const x=document.querySelector('.dsd__x'); if(x) x.click(); });
  await new Promise(r=>setTimeout(r,400));

  await p.evaluate(()=>document.querySelector('[data-codex-back]')&&document.querySelector('[data-codex-back]').click());
  await new Promise(r=>setTimeout(r,800));
  await openSection('blessing');
  console.log('가호:', JSON.stringify(await tapAfterScroll('.codex-skill[data-bless]', 900)));
  await p.screenshot({path:'/downloads/fix_after_scroll_bless.png'});
  await p.evaluate(()=>{ const x=document.querySelector('.dsd__x'); if(x) x.click(); });
  await new Promise(r=>setTimeout(r,400));

  await p.evaluate(()=>document.querySelector('[data-codex-back]')&&document.querySelector('[data-codex-back]').click());
  await new Promise(r=>setTimeout(r,800));
  await openSection('field');
  console.log('사냥터:', JSON.stringify(await tapAfterScroll('[data-zone-mon]', 900)));
  await p.screenshot({path:'/downloads/fix_after_scroll_field.png'});
  console.log('errors:', errs.slice(0,4).join(' ; ')||'(none)');
  await b.close();
})();
