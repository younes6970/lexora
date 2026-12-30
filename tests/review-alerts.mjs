import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {seed,snapshot} from './local-fixture.mjs';

const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
const url=process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175';
const now=Date.parse('2026-03-07T12:00:00.000Z'),day=86400000;
const mobile={viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'fa-IR'};
const errors=[];
async function setup(){
 const page=await browser.newPage(mobile);
 page.setDefaultTimeout(6000);
 page.on('pageerror',err=>errors.push(err.message));
 await page.clock.setFixedTime(now);
 await page.addInitScript(()=>{
  window.jobs=[];
  window.permissionRequests=0;window.allow=false;
  window.Notification=class {static permission='default';static async requestPermission(){window.permissionRequests++;return this.permission=window.allow?'granted':'denied'}};
  const subscription={endpoint:'https://example.invalid/mock',unsubscribe:async()=>true};
  navigator.serviceWorker.getRegistration=async()=>({active:true,pushManager:{getSubscription:async()=>subscription}});
  const original=window.fetch;
  window.fetch=async(input,init)=>{
   if(input!=='/push/schedule')return original(input,init);
   window.jobs.push(JSON.parse(init.body));
   return new Response(null,{status:window.unavailable?503:204});
  };
 });
 await page.goto(url);
 await page.getByRole('button',{name:'تنظیمات'}).waitFor();
 return page;
}
const click=(p,name)=>p.getByRole('button',{name,exact:true}).click();
const open=p=>click(p,'تنظیمات');
const pause=p=>click(p,'توقف و ادامه بعداً');
async function select(p,id){
 await open(p);
 p.once('dialog',d=>d.accept());
 await p.locator('input[value="'+id+'"]').check();
 await click(p,'بازگشت');
 await p.locator('.settings-page').waitFor({state:'hidden'});
}
async function schedule(p,times){
 await p.waitForFunction(expected=>JSON.stringify(window.jobs.at(-1)?.times)===JSON.stringify(expected),times);
 const jobs=await p.evaluate(()=>window.jobs);
 for(const job of jobs)assert.deepEqual(Object.keys(job).sort(),['subscription','times']);
}
async function answer(p,label){
 await click(p,'شروع مرور');
 await click(p,'نمایش پاسخ');
 const good=p.locator('[data-grade=good]');
 assert.match(await good.locator('small').innerText(),label);
 const term=await p.locator('.term').innerText();
 await good.click();
 await p.waitForFunction(old=>document.querySelector('.term')?.innerText!==old,term);
}
try{
 const p=await setup();
 await click(p,'واژه‌های نمونه');await click(p,'افزودن واژه');
 await p.locator('#term').fill('Extra');await p.locator('#meaning').fill('اضافی');await click(p,'ذخیره واژه');
 await p.locator('#word-form').waitFor({state:'hidden'});
 await open(p);
 const toggle=p.getByLabel('یادآوری هوشمند مرور',{exact:true});
 const info=p.getByRole('button',{name:'درباره یادآوری هوشمند مرور',exact:true});
 assert.equal(await toggle.getAttribute('aria-describedby'),null);
 assert.equal(await p.getByLabel('یادآوری روزانه',{exact:true}).count(),0);
 assert.ok(await info.evaluate(el=>el.clientWidth>=44&&el.clientHeight>=44));
 await info.click();
 const sheet=p.locator('dialog.bottom-sheet');
 await sheet.waitFor();
 assert.match(await sheet.innerText(),/صفحهٔ اصلی/);
 assert.match(await sheet.innerText(),/زمان‌های مرور و اشتراک اعلان به سرور Web Push ارسال می‌شود/);
 assert.equal(await sheet.getByRole('button').count(),0);
 await p.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});
 assert.ok(await info.evaluate(el=>document.activeElement===el));
 assert.equal(await p.evaluate(()=>window.permissionRequests),0);
 assert.equal(await toggle.isChecked(),false);
 await toggle.click();
 await p.getByRole('alert').filter({hasText:/اجازهٔ اعلان داده نشد/}).waitFor();
 assert.equal(await toggle.isChecked(),false);
 assert.equal(await p.evaluate(()=>window.permissionRequests),1);
 await p.evaluate(()=>{window.allow=true;Notification.permission='default'});
 await toggle.click();
 await p.waitForFunction(()=>document.querySelector('.notification-option input').checked);
 assert.equal(await p.evaluate(()=>window.permissionRequests),2);
 await p.locator('#settings-form[aria-busy="false"]').waitFor();
 assert.equal((await snapshot(p)).data.library.settings.reviewAlerts,true);
 assert.ok(await p.locator('.settings-page').isVisible());
 await toggle.uncheck();
 await toggle.click();
 await p.waitForFunction(()=>document.querySelector('.notification-option input').checked);
 assert.equal(await p.evaluate(()=>window.permissionRequests),2);
 await click(p,'بازگشت');
 await p.locator('.settings-page').waitFor({state:'hidden'});
 assert.equal(await p.evaluate(()=>window.permissionRequests),2);
 await schedule(p,[]);
 await answer(p,/۱۰ دقیقه/);
 await schedule(p,[now+600000]);
 assert.equal(await p.getByRole('button',{name:'لغو پاسخ',exact:true}).count(),0);
 await pause(p);
 await p.evaluate(()=>{window.unavailable=true});
 await select(p,'sm2:1');
 await schedule(p,[now+day]);
 await p.getByText(/زمان‌های جدید روی سرور/).waitFor();
 if(!process.argv.includes('--focused')){
  await p.clock.setFixedTime(now+30000);
  await answer(p,/۱ روز/);
  await schedule(p,[now+day,now+30000+day]);
  assert.equal(await p.getByRole('button',{name:'لغو پاسخ',exact:true}).count(),0);
  await pause(p);
 }
 await p.context().setOffline(true);
 await p.waitForFunction(()=>!navigator.onLine);
 const count=await p.evaluate(()=>window.jobs.length);
 await select(p,'leitner:1');
 await p.clock.setFixedTime(now+60000);
 await answer(p,/۳ روز/);
 await pause(p);
 assert.equal(await p.evaluate(()=>window.jobs.length),count);
 await p.evaluate(()=>{window.unavailable=false});
 await p.context().setOffline(false);
 await schedule(p,[now+3*day,...(!process.argv.includes('--focused')?[now+30000+3*day]:[]),now+60000+3*day]);
 await select(p,'fsrs:7');
 await schedule(p,[now+600000,...(!process.argv.includes('--focused')?[now+630000]:[]),now+660000]);
 console.log('Mocked push, final grading, switch, 503, offline grading and reconnect passed');
 if(!process.argv.includes('--focused')){
  await select(p,'leitner:1');
  const saved=await snapshot(p);
  assert.equal(saved.data.library.engine.schedulerId,'leitner:1');
  const clean=await setup();
  await clean.clock.setFixedTime(now+60000);
  await seed(clean,saved);
  await assert.rejects(seed(clean,{...saved,version:999}),{key:'backup.unsupportedVersion'});
  assert.deepEqual((await snapshot(clean)).data.library.engine,saved.data.library.engine);
  await clean.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await clean.reload();
  await clean.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  await clean.context().setOffline(true);
  await clean.reload();
  await answer(clean,/۳ روز/);
  console.log('Seeded data, invalid version and offline reopen passed');
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
