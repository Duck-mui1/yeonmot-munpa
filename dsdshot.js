const puppeteer = require('puppeteer-core');
const fs = require('fs');
(async () => {
  const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--disable-dev-shm-usage']});
  const page = await browser.newPage();
  await page.setViewport({width:390, height:844, deviceScaleFactor:2});
  const errs = [];
  page.on('console', m => { if (m.type()==='error') errs.push('console: '+m.text()); });
  page.on('pageerror', e => errs.push('pageerror: '+e.message));
  await page.goto('http://127.0.0.1:8899/', {waitUntil:'networkidle2', timeout:60000});
  await new Promise(r=>setTimeout(r,2000));
  const trial = await page.evaluate(()=>{ const b=document.getElementById('trial-btn'); if(b){ b.click(); return true; } return false; });
  console.log('trial mode', trial);
  await new Promise(r=>setTimeout(r,1800));
  await page.evaluate(()=>{ const a=document.getElementById('auth-view'); if(a){ a.style.display='none'; } });
  await new Promise(r=>setTimeout(r,300));
  await page.evaluate(()=>{ const t=document.querySelector('.tab[data-tab=codex]'); if(t) t.click(); });
  await new Promise(r=>setTimeout(r,900));
  const hasCodex = await page.evaluate(()=>!!document.querySelector('[data-codex="dosul"]'));
  console.log('codex item', hasCodex);
  if (hasCodex) {
    await page.evaluate(()=>document.querySelector('[data-codex="dosul"]').click());
    await new Promise(r=>setTimeout(r,900));
    await page.evaluate(()=>{ const c=document.querySelector('.codex-skill[data-skill-id="1120055"]'); if(c) c.click(); });
    await new Promise(r=>setTimeout(r,900));
  }
  const diag = await page.evaluate(()=>{
    const out=[];
    let el=document.querySelector('.dsd');
    while(el){ const cs=getComputedStyle(el); out.push(el.tagName+'#'+el.id+'.'+el.className+' hidden='+el.hidden+' disp='+cs.display); el=el.parentElement; }
    return out;
  });
  console.log('--- ancestors ---'); console.log(diag.join('\n'));
  await page.evaluate(()=>{
    let el=document.querySelector('.dsd');
    while(el){ el.hidden=false; if(getComputedStyle(el).display==='none'){ el.style.display='block'; } el=el.parentElement; }
  });
  await new Promise(r=>setTimeout(r,400));
  const card = await page.evaluate(()=>{ const c=document.querySelector('.dsd__card'); return c? c.innerText : '(no card)'; });
  console.log('--- INFO TAB ---');
  console.log(card);
  await page.screenshot({path:'/downloads/dsd_info.png'});
  // 증강 탭
  await page.evaluate(()=>{ const b=document.querySelector('[data-dsd-tab="enh"]'); if(b) b.click(); });
  await new Promise(r=>setTimeout(r,700));
  console.log('--- ENH L0 ---');
  console.log(await page.evaluate(()=>{ const d=document.querySelector('.dsd__desc'); return d? d.innerText : '(none)'; }));
  await page.screenshot({path:'/downloads/dsd_enh0.png'});
  const lvText = async () => page.evaluate(()=>{ const n=document.querySelector('.dsd-lv__n'); return n? n.textContent : '?'; });
  const bump = async (sel, times) => {
    for (let i=0;i<times;i++) {
      await page.evaluate(s=>{ const b=document.querySelector(s); if(b) b.click(); }, sel);
      await new Promise(r=>setTimeout(r,120));
    }
  };
  const readDesc = async () => page.evaluate(()=>{ const d=document.querySelector('.dsd__desc'); return d? d.innerText.replace(/\n/g,' | ') : '(none)'; });
  for (const target of [2,5,7,9,39]) {
    const cur = parseInt(await lvText(),10);
    let need = target - cur;
    while (need >= 10) { await bump('[data-dsd-lv="10"]',1); need -= 10; }
    if (need > 0) await bump('[data-dsd-lv="1"]', need);
    console.log('--- L'+target+' (shown '+await lvText()+') ---');
    console.log(await readDesc());
    await page.screenshot({path:'/downloads/dsd_enh'+target+'.png'});
  }
  // scroll card bottom for 사전 block
  await page.evaluate(()=>{ const c=document.querySelector('.dsd'); if(c) c.scrollTop = c.scrollHeight; });
  await new Promise(r=>setTimeout(r,500));
  await page.screenshot({path:'/downloads/dsd_dict.png'});
  console.log('--- errors ---'); console.log(errs.slice(0,8).join('\n') || '(none)');
  await browser.close();
})();
