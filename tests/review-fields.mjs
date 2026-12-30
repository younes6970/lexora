import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {snapshot} from './local-fixture.mjs';

const url=process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
const t0=Date.parse('2026-12-28T10:00:00.000Z');
try{
 for(const [width,height,theme] of [[320,568,'light'],[390,844,'dark']]){
  const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,locale:'fa-IR',reducedMotion:'reduce'});
  try{
   await context.addInitScript(theme=>localStorage.setItem('lexeno.theme.v1',theme),theme);
   const p=await context.newPage(),errors=[];p.setDefaultTimeout(7500);p.on('pageerror',e=>errors.push(e.message));
   const click=name=>p.getByRole('button',{name,exact:true}).click();
   const fill=(id,value)=>p.locator('#'+id).fill(value);
   await p.clock.setFixedTime(new Date(t0));await p.goto(url);
   await click('اولین واژه‌ات را اضافه کن');await fill('term','Refine');await fill('meaning','بهبود دادن');
   await p.getByText('جزئیات اختیاری',{exact:true}).click();
   await fill('example','I refine my skills.');await fill('translation','مهارت‌هایم را بهتر می‌کنم.');
   await fill('ipa','/rɪˈfaɪn/');await fill('enAliases','refine، improve، IMPROVE، polish');await fill('faAliases','بهبود دادن، بهتر کردن، اصلاح کردن');
   await p.getByLabel('تمرین شنیداری',{exact:true}).check();
   await fill('cloze','I ___ my skills.');await fill('clozeAnswers','refine، improve');
   await click('ذخیره واژه');await p.locator('#word-form').waitFor({state:'detached'});
   const original=(await snapshot(p)).data.library;
   assert.equal(original.words.length,1);assert.equal(original.engine.seeds.length,4);
   await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await p.reload();await p.waitForFunction(()=>navigator.serviceWorker.controller);
   await context.setOffline(true);
   for(const [minutes,kind,answer,aliases,lang] of [
    [0,'انگلیسی به فارسی','بهبود دادن','بهتر کردن، اصلاح کردن','fa'],
    [60,'فارسی به انگلیسی','Refine','improve, polish','en'],
    [80,'شنیداری','Refine','improve, polish','en'],
    [100,'جمله','refine','improve','en'],
   ]){
    await p.clock.setFixedTime(new Date(t0+minutes*60_000));await p.reload();
    await click('شروع مرور');
    const card=p.locator('.flash');await card.waitFor();
    assert.match(await p.locator('.review-heading small').innerText(),new RegExp(kind));
    assert.equal(await card.locator('.answer-alternatives,.meaning,.example,.ipa-review').count(),0);
    if(minutes===80)assert.ok(await card.locator('.listen').isVisible());
    if(minutes===100)assert.equal(await card.locator('.term').innerText(),'I ___ my skills.');
    await click('نمایش پاسخ');
    const other=card.locator('.answer-alternatives bdi');await other.waitFor();
    assert.equal(await card.locator('.meaning').innerText(),answer);
    assert.equal(await other.innerText(),aliases);
    assert.equal(await other.getAttribute('lang'),lang);
    assert.equal(await card.locator('.ipa-review').innerText(),'/rɪˈfaɪn/');
    assert.equal(await card.locator('.example').innerText(),'I refine my skills.');
    assert.equal(await card.getByText('مهارت‌هایم را بهتر می‌کنم.',{exact:true}).count(),1);
    assert.ok(await card.locator('.listen').isVisible());
    assert.ok(await p.locator('.review').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    const grade=p.locator('[data-grade=easy]');await grade.scrollIntoViewIfNeeded();
    assert.ok(await grade.isVisible());assert.equal(await p.locator('[data-grade] small').count(),4);
    await grade.click();await p.getByRole('heading',{name:'تمرین تمام شد'}).waitFor();
    await click('بازگشت به امروز');await p.locator('.review').waitFor({state:'hidden'});
   }
   const final=(await snapshot(p)).data.library;
   assert.deepEqual(final.words,original.words);assert.deepEqual(final.engine.seeds,original.engine.seeds);
   assert.deepEqual(final.engine.events.map(e=>e.cardId),original.engine.seeds.map(s=>s.id));
   assert.deepEqual(errors,[]);
   console.log(width+'×'+height,theme,'all filled fields, four scheduled modes, no answer leakage, alternatives dedupe, offline review and journal passed');
  }finally{await context.close()}
 }
}finally{await browser.close()}
