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
   const methods={...(os==='android'?{LexoraHaptics:['tap']}:{Haptics:['impact']}),App:['getInfo','addListener','removeListener','minimizeApp'],DeviceSpeech:['speak'],
    LexenoAppearance:['apply'],LocalNotifications:['checkPermissions','requestPermissions','createChannel','schedule','getPending','cancel']};
   window.calls=[];
   window.Capacitor={
    PluginHeaders:Object.entries(methods).map(([name,names])=>({name,methods:names.map(name=>({name,rtype:name==='addListener'?'callback':'promise'}))})),
    nativeCallback(plugin,name,options,callback){window.back=callback;return 'listener'},
    async nativePromise(plugin,name,options){
     window.calls.push({plugin,name,options});
     if(name==='getInfo')return {version:'2.3.4'};
     if(name==='requestPermissions'||name==='checkPermissions')return {display:window.allow?'granted':'denied'};
     if(name==='getPending')return {notifications:[]};
     if(name==='schedule'&&options.notifications?.some(n=>n.id===77101)){
      if(window.failDailySchedule){window.failDailySchedule=false;throw new Error('test schedule failure')}
      if(window.holdDailySchedule){window.holdDailySchedule=false;await new Promise(resolve=>{window.releaseDailySchedule=resolve})}
     }
    }
   };
   speechSynthesis.getVoices=()=>[];
   speechSynthesis.speak=u=>{window.spoken=u.text};
  },platform);
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  await page.goto(process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175');
  await click('تنظیمات');
  await page.waitForFunction(()=>window.calls.some(c=>c.plugin==='LexenoAppearance'&&c.options.theme==='light'));
  await page.getByRole('radio',{name:'تاریک',exact:true}).check();
  await page.waitForFunction(()=>window.calls.some(c=>c.plugin==='LexenoAppearance'&&c.options.theme==='dark'&&c.options.background==='#141829'));
  await page.getByRole('radio',{name:'روشن',exact:true}).check();
  await page.waitForFunction(()=>window.calls.filter(c=>c.plugin==='LexenoAppearance'&&c.options.theme==='light').length>=2);
  const info=page.getByRole('button',{name:'درباره روش FSRS-7 (پیشنهادی)',exact:true});
  await info.click();
  await page.locator('dialog.bottom-sheet').waitFor();
  await page.evaluate(()=>window.back());
  await page.locator('dialog.bottom-sheet').waitFor({state:'hidden'});
  assert.ok(await page.locator('.settings-page').isVisible());
  assert.ok(await info.evaluate(el=>document.activeElement===el));
  assert.equal(await page.locator('#reminder-time,#settings-web-push-hint').count(),0);
  await page.locator('.app-version').getByText('2.3.4',{exact:true}).waitFor();
  assert.equal(await page.getByText('آزمایش‌ها',{exact:true}).count(),0);
  const reminder=page.getByLabel('یادآوری روزانه',{exact:true});
  const review=page.getByLabel('یادآوری هوشمند مرور',{exact:true});
  for(const name of ['یادآوری هوشمند مرور','یادآوری روزانه']){
   const guide=page.getByRole('button',{name:'درباره '+name,exact:true});
   await guide.click();
   await page.locator('dialog.bottom-sheet').waitFor();
   assert.match(await page.locator('dialog.bottom-sheet').innerText(),/اینترنت نیاز ندارند/);
   await page.evaluate(()=>window.back());
   await page.locator('dialog.bottom-sheet').waitFor({state:'hidden'});
   assert.ok(await guide.evaluate(el=>document.activeElement===el));
  }
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.name==='requestPermissions').length),0);
  await reminder.click();
  await page.getByRole('alert').waitFor();
  assert.equal(await reminder.isChecked(),false);
  assert.equal(await page.locator('#reminder-time').count(),0);
  await review.click();
  await page.waitForFunction(()=>window.calls.filter(c=>c.name==='requestPermissions').length===2);
  assert.equal(await review.isChecked(),false);
  assert.ok(await page.evaluate(()=>!window.calls.some(c=>c.name==='schedule')));
  await page.evaluate(()=>{window.allow=true});
  await reminder.click();await page.locator('#reminder-time').waitFor();
  await page.locator('#reminder-time').fill('21:15');
  const idle=page.locator('#settings-form[aria-busy="false"]');
  await idle.waitFor();
  // Failed rescheduling restores the stored time and the previous native job.
  await page.evaluate(()=>{window.failDailySchedule=true});
  await page.locator('#reminder-time').fill('22:30');
  await idle.waitFor();await page.locator('#settings-save-error').waitFor();
  assert.equal(await page.locator('#reminder-time').inputValue(),'21:15');
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.name==='schedule'&&c.options.notifications?.some(n=>n.id===77101)).at(-1).options.notifications[0].schedule.on.minute),15);
  // A deliberately pending native action cannot be interrupted by Android Back.
  await page.evaluate(()=>{window.holdDailySchedule=true});
  await page.locator('#reminder-time').fill('21:30');
  await page.waitForFunction(()=>typeof window.releaseDailySchedule==='function');
  await page.evaluate(()=>window.back());
  assert.ok(await page.locator('.settings-page').isVisible());
  await page.evaluate(()=>window.releaseDailySchedule());
  await idle.waitFor();
  assert.equal(await page.locator('#reminder-time').inputValue(),'21:30');
  await page.locator('#reminder-time').fill('21:15');await idle.waitFor();
  await reminder.uncheck();assert.equal(await page.locator('#reminder-time').count(),0);
  await reminder.click();await page.locator('#reminder-time').waitFor();
  assert.equal(await page.locator('#reminder-time').inputValue(),'21:15');
  await reminder.uncheck();
  const dailySchedules=await page.evaluate(()=>window.calls.filter(c=>c.name==='schedule'&&c.options.notifications?.some(n=>n.id===77101)).length);
  await review.click();
  await page.waitForFunction(()=>document.querySelector('.notification-option input').checked);
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.name==='schedule'&&c.options.notifications?.some(n=>n.id===77101)).length),dailySchedules);
  await review.uncheck();
  // Scheduling and disabling a real saved preference must not erase the selected time.
  await reminder.click();await page.locator('#reminder-time').waitFor();assert.equal(await page.locator('#reminder-time').inputValue(),'21:15');
  const requests=await page.evaluate(()=>window.calls.filter(c=>c.name==='requestPermissions').length);
  await click('بازگشت');await page.locator('.settings-page').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.name==='requestPermissions').length),requests);
  assert.ok(await page.evaluate(()=>window.calls.some(c=>c.name==='schedule'&&c.options.notifications?.some(n=>n.id===77101&&n.title==='Lexeno'&&n.schedule.on.hour===21&&n.schedule.on.minute===15))));
  await click('تنظیمات');assert.ok(await reminder.isChecked());assert.equal(await page.locator('#reminder-time').inputValue(),'21:15');
  const cancels=await page.evaluate(()=>window.calls.filter(c=>c.name==='cancel'&&c.options.notifications?.some(n=>n.id===77101)).length);
  await reminder.uncheck();await click('بازگشت');await page.locator('.settings-page').waitFor({state:'hidden'});
  assert.ok(await page.evaluate(before=>window.calls.filter(c=>c.name==='cancel'&&c.options.notifications?.some(n=>n.id===77101)).length>before,cancels));
  await click('تنظیمات');assert.equal(await page.locator('#reminder-time').count(),0);
  await reminder.click();await page.locator('#reminder-time').waitFor();assert.equal(await page.locator('#reminder-time').inputValue(),'21:15');
  await page.locator('#settings-form[aria-busy="false"]').waitFor();
  await page.evaluate(()=>window.back());
  await page.locator('.settings-page').waitFor({state:'hidden'});
  await click('واژه‌های من');
  await click('افزودن واژه');
  await page.getByText('جزئیات اختیاری',{exact:true}).click();
  await page.locator('#ipa').fill('ə');
  await click('صفحه‌کلید IPA');
  await click('واکه‌ها');
  await click('ɪ');
  await page.waitForFunction(os=>window.calls.some(c=>os==='android'?c.plugin==='LexoraHaptics'&&c.name==='tap':c.plugin==='Haptics'&&c.name==='impact'&&c.options.style==='LIGHT'),platform);
  await page.evaluate(()=>window.back());
  await page.locator('.ipa-pad').waitFor({state:'hidden'});
  assert.equal(await page.locator('#ipa').inputValue(),'ə');
  await page.evaluate(()=>window.back());
  await page.locator('#word-form').waitFor({state:'hidden'});
  await click('دسته‌ها');
  await page.locator('#category-name').focus();
  await page.setViewportSize({width:320,height:370});
  await page.locator('#category-name').fill('آزمون');
  await click('افزودن');
  await page.locator('.category-row strong').getByText('آزمون').waitFor();
  await click('افزودن واژه به آزمون');
  await page.locator('#word-form').waitFor();
  assert.equal(await page.locator('.category-select option:checked').innerText(),'آزمون');
  await page.evaluate(()=>window.back());
  await page.locator('#word-form').waitFor({state:'hidden'});
  assert.ok(await page.locator('.category-page').isVisible());
  await page.evaluate(()=>window.back());
  await page.locator('dialog').waitFor({state:'hidden'});
  await page.locator('#search').waitFor();
  await page.setViewportSize({width:320,height:680});
  await click('افزودن واژه');await page.locator('#term').fill('Final');await page.locator('#meaning').fill('نهایی');await click('ذخیره واژه');
  await page.locator('#word-form').waitFor({state:'hidden'});
  await click('امروز');await click('شروع مرور');await click('نمایش پاسخ');
  await page.locator('[data-grade=good]').click();await page.locator('.finish-close:enabled').waitFor();
  await page.evaluate(()=>window.back());await page.locator('.review').waitFor({state:'hidden'});
  assert.equal(await page.getByRole('button',{name:'ادامه تمرین',exact:true}).count(),0);
  await page.getByText('۱ کارت مرورشده امروز',{exact:true}).waitFor();
  assert.equal(await page.evaluate(async()=>(await navigator.serviceWorker.getRegistrations()).length),0);
  assert.deepEqual(errors,[]);
  console.log(platform,'mock permission denial/grant, speech, reduced viewport and back passed');
  await page.close();
 }
}finally{await browser.close()}
