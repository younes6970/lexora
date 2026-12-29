// Exercise JS calls in an isolated browser. No real device, voice engine or notification delivery.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
try{
 for(const platform of ['android','ios']){
  const page=await browser.newPage({viewport:{width:320,height:680},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(os=>{
   if(os==='android')window.androidBridge={};
   else window.webkit={messageHandlers:{bridge:{}}};
   const methods={App:['addListener','removeListener','minimizeApp'],DeviceSpeech:['speak'],
    LocalNotifications:['checkPermissions','requestPermissions','createChannel','schedule','getPending','cancel']};
   window.calls=[];
   window.Capacitor={
    PluginHeaders:Object.entries(methods).map(([name,names])=>({name,methods:names.map(name=>({name,rtype:name==='addListener'?'callback':'promise'}))})),
    nativeCallback(plugin,name,options,callback){window.back=callback;return 'listener'},
    async nativePromise(plugin,name,options){
     window.calls.push({plugin,name,options});
     if(name==='requestPermissions'||name==='checkPermissions')return {display:window.allow?'granted':'denied'};
     if(name==='getPending')return {notifications:[]};
    }
   };
   speechSynthesis.getVoices=()=>[];
   speechSynthesis.speak=u=>{window.spoken=u.text};
  },platform);
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  await page.goto(process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175');
  await click('تنظیمات');
  const info=page.getByRole('button',{name:'درباره روش FSRS-7 (پیشنهادی)',exact:true});
  await info.click();
  await page.locator('dialog.bottom-sheet').waitFor();
  await page.evaluate(()=>window.back());
  await page.locator('dialog.bottom-sheet').waitFor({state:'hidden'});
  assert.ok(await page.locator('.settings-page').isVisible());
  assert.ok(await info.evaluate(el=>document.activeElement===el));
  assert.equal(await page.locator('#reminder-time,#settings-alert-permission-hint,#settings-web-push-hint').count(),0);
  assert.equal(await page.locator('.settings-tests[open]').count(),0);
  const reminder=page.getByLabel('یادآوری روزانه',{exact:true});
  await reminder.check();await page.locator('#reminder-time').waitFor();
  await page.locator('#reminder-time').fill('21:15');
  await page.locator('#settings-alert-permission-hint').waitFor();
  assert.equal(await page.locator('#settings-web-push-hint').count(),0);
  await reminder.uncheck();assert.equal(await page.locator('#reminder-time,#settings-alert-permission-hint').count(),0);
  await reminder.check();assert.equal(await page.locator('#reminder-time').inputValue(),'21:15');
  await reminder.uncheck();
  await page.locator('.settings-tests summary').click();
  await click('آزمایش اعلان');
  await page.getByRole('alert').waitFor();
  assert.ok(await page.evaluate(()=>!window.calls.some(c=>c.name==='schedule')));
  await page.evaluate(()=>{window.allow=true});
  await click('آزمایش اعلان');
  await page.waitForFunction(()=>window.calls.some(c=>c.name==='schedule'));
  await click('پخش تلفظ');
  await page.waitForFunction(()=>window.spoken==='Hello'||window.calls.some(c=>c.name==='speak'&&c.options.term==='Hello'));
  // Scheduling and disabling a real saved preference must not erase the selected time.
  await reminder.check();assert.equal(await page.locator('#reminder-time').inputValue(),'21:15');
  await click('ذخیره تنظیمات');await page.locator('.settings-page').waitFor({state:'hidden'});
  assert.ok(await page.evaluate(()=>window.calls.some(c=>c.name==='schedule'&&c.options.notifications?.some(n=>n.id===77101&&n.schedule.on.hour===21&&n.schedule.on.minute===15))));
  await click('تنظیمات');assert.ok(await reminder.isChecked());assert.equal(await page.locator('#reminder-time').inputValue(),'21:15');
  const cancels=await page.evaluate(()=>window.calls.filter(c=>c.name==='cancel'&&c.options.notifications?.some(n=>n.id===77101)).length);
  await reminder.uncheck();await click('ذخیره تنظیمات');await page.locator('.settings-page').waitFor({state:'hidden'});
  assert.ok(await page.evaluate(before=>window.calls.filter(c=>c.name==='cancel'&&c.options.notifications?.some(n=>n.id===77101)).length>before,cancels));
  await click('تنظیمات');assert.equal(await page.locator('#reminder-time').count(),0);
  await reminder.check();assert.equal(await page.locator('#reminder-time').inputValue(),'21:15');
  await page.evaluate(()=>window.back());
  await page.locator('.settings-page').waitFor({state:'hidden'});
  await click('واژه‌های من');
  await click('دسته‌ها');
  await page.locator('#category-name').focus();
  await page.setViewportSize({width:320,height:370});
  await page.locator('#category-name').fill('آزمون');
  await click('افزودن');
  await page.locator('.category-row strong').getByText('آزمون').waitFor();
  await page.evaluate(()=>window.back());
  await page.locator('dialog').waitFor({state:'hidden'});
  await page.locator('#search').waitFor();
  assert.equal(await page.evaluate(async()=>(await navigator.serviceWorker.getRegistrations()).length),0);
  assert.deepEqual(errors,[]);
  console.log(platform,'mock permission denial/grant, speech, reduced viewport and back passed');
  await page.close();
 }
}finally{await browser.close()}
