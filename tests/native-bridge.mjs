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
    LocalNotifications:['requestPermissions','createChannel','schedule','getPending','cancel']};
   window.calls=[];
   window.Capacitor={
    PluginHeaders:Object.entries(methods).map(([name,names])=>({name,methods:names.map(name=>({name,rtype:name==='addListener'?'callback':'promise'}))})),
    nativeCallback(plugin,name,options,callback){window.back=callback;return 'listener'},
    async nativePromise(plugin,name,options){
     window.calls.push({plugin,name,options});
     if(name==='requestPermissions')return {display:window.allow?'granted':'denied'};
     if(name==='getPending')return {notifications:[]};
    }
   };
   speechSynthesis.getVoices=()=>[];
   speechSynthesis.speak=u=>{window.spoken=u.text};
  },platform);
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  await page.goto(process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175');
  await click('تنظیمات');
  await click('آزمایش اعلان');
  await page.getByRole('alert').waitFor();
  assert.ok(await page.evaluate(()=>!window.calls.some(c=>c.name==='schedule')));
  await page.evaluate(()=>{window.allow=true});
  await click('آزمایش اعلان');
  await page.waitForFunction(()=>window.calls.some(c=>c.name==='schedule'));
  await click('پخش تلفظ');
  await page.waitForFunction(()=>window.spoken==='Hello'||window.calls.some(c=>c.name==='speak'&&c.options.term==='Hello'));
  await page.evaluate(()=>window.back());
  await page.locator('dialog').waitFor({state:'hidden'});
  await click('واژه‌های من');
  await click('مدیریت دسته‌ها');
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
