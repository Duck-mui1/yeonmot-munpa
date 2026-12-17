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
  await p.evaluate(()=>document.querySelector('[data-codex="blessing"]').click());
  await new Promise(r=>setTimeout(r,1200));
  async function shot(n){ await p.evaluate(()=>window.scrollTo(0,0)); await new Promise(r=>setTimeout(r,200)); await p.screenshot({path:'/downloads/'+n+'.png'}); }
  // 필터: 전설
  await p.evaluate(()=>{ const b=[...document.querySelectorAll('[data-bless-filter="grade"]')].find(x=>x.textContent==='전설'); if(b) b.click(); });
  await new Promise(r=>setTimeout(r,700));
  const cnt = await p.evaluate(()=>{ const c=document.querySelector('.bless-count'); return c?c.innerText:'(none)'; });
  console.log('전설 필터:', cnt);
  await shot('v605_filter_legend');
  // 전설 + 3번 칸
  await p.evaluate(()=>{ const b=[...document.querySelectorAll('[data-bless-filter="slot"]')].find(x=>x.textContent==='3'); if(b) b.click(); });
  await new Promise(r=>setTimeout(r,700));
  console.log('전설+3칸:', await p.evaluate(()=>{ const c=document.querySelector('.bless-count'); return c?c.innerText:'(none)'; }));
  await shot('v605_filter_legend3');
  // 상세 열기
  await p.evaluate(()=>{ const c=document.querySelector('[data-bless]'); if(c) c.click(); });
  await new Promise(r=>setTimeout(r,800));
  console.log('정보 탭:', await p.evaluate(()=>{ const d=document.querySelector('.dsd__card'); return d?d.innerText.replace(/\n/g,' | ').slice(0,200):'(none)'; }));
  await shot('v605_detail_info');
  // 강화 비용
  await p.evaluate(()=>{ const t=document.querySelector('[data-bless-tab="enh"]'); if(t) t.click(); });
  await new Promise(r=>setTimeout(r,700));
  console.log('강화 비용:', await p.evaluate(()=>{ const d=document.querySelector('.dsd__card'); return d?d.innerText.replace(/\n/g,' | ').slice(0,320):'(none)'; }));
  await shot('v605_detail_enhcost');
  // 돌파 비용
  await p.evaluate(()=>{ const t=document.querySelector('[data-bless-tab="trans"]'); if(t) t.click(); });
  await new Promise(r=>setTimeout(r,700));
  console.log('돌파 비용:', await p.evaluate(()=>{ const d=document.querySelector('.dsd__card'); return d?d.innerText.replace(/\n/g,' | ').slice(0,320):'(none)'; }));
  await shot('v605_detail_trcost');
  console.log('errors:', errs.slice(0,4).join(' ; ')||'(none)');
  await b.close();
})();
