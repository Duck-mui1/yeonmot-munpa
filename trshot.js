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
  await p.evaluate(()=>document.querySelector('[data-codex="dosul"]').click());
  await new Promise(r=>setTimeout(r,1200));

  async function open(id){
    await p.evaluate((sid)=>document.querySelector('.codex-skill[data-skill-id="'+sid+'"]').click(), id);
    await new Promise(r=>setTimeout(r,700));
  }
  async function shot(name){
    await p.evaluate(()=>window.scrollTo(0,0));
    await new Promise(r=>setTimeout(r,200));
    await p.screenshot({path:'/downloads/'+name+'.png'});
  }
  async function text(){
    return await p.evaluate(()=>{
      const d=document.querySelector('.dsd__desc'); const f=document.querySelector('.dsd__facts');
      const n=document.querySelector('.dsd-transnote'); const t=document.querySelector('.dsd-trans');
      const lv=document.querySelector('.dsd-translv');
      return {lv: lv?lv.innerText.replace(/\n/g,' '):'', desc: d?d.innerText.replace(/\n/g,' '):'', note: n?n.innerText.replace(/\n/g,' '):'', facts: f?f.innerText.replace(/\n/g,' '):'', trans: t?t.innerText.replace(/\n/g,' | ').slice(0,300):''};
    });
  }

  // 특별 도술: 6돌파 전
  await open('1050070');
  console.log('황천의 부름 0단계:', JSON.stringify(await text()));
  await shot('v604_info_tr0');
  // 6단계로 올리기
  for (let i=0;i<6;i++){ await p.evaluate(()=>{ const b=document.querySelector('[data-dsd-tr="1"]'); if(b) b.click(); }); await new Promise(r=>setTimeout(r,250)); }
  console.log('황천의 부름 6단계:', JSON.stringify(await text()));
  await shot('v604_info_tr6');
  // 돌파 탭
  await p.evaluate(()=>{ const t=document.querySelector('[data-dsd-tab="trans"]'); if(t) t.click(); });
  await new Promise(r=>setTimeout(r,700));
  console.log('돌파 탭:', JSON.stringify(await text()));
  await shot('v604_trans_tab');
  await p.evaluate(()=>{ const x=document.querySelector('.dsd__x'); if(x) x.click(); });
  await new Promise(r=>setTimeout(r,400));

  // 일반 도술 돌파 탭
  await open('1030010');
  await p.evaluate(()=>{ const t=document.querySelector('[data-dsd-tab="trans"]'); if(t) t.click(); });
  await new Promise(r=>setTimeout(r,600));
  console.log('일반(휘둘러 내려치기) 돌파 탭:', JSON.stringify(await text()));
  await shot('v604_trans_normal');
  console.log('errors:', errs.slice(0,4).join(' ; ')||'(none)');
  await b.close();
})();
