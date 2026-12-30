import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {snapshot} from './local-fixture.mjs';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
const url=process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175';
try{
 for(const width of [320,390,430]){
  const context=await browser.newContext({viewport:{width,height:780},isMobile:true,hasTouch:true,colorScheme:'dark'});
  try{
   const p=await context.newPage();p.setDefaultTimeout(7500);
   const errors=[];p.on('pageerror',e=>errors.push(e.message));
   const click=name=>p.getByRole('button',{name,exact:true}).click();
   const mode=async value=>{
    assert.equal(await p.locator('html').getAttribute('data-theme'),value);
    assert.equal(await p.locator('html').evaluate(e=>getComputedStyle(e).colorScheme),value);
    assert.equal((await p.locator('meta[name=theme-color]').getAttribute('content')).toLowerCase(),value==='dark'?'#141829':'#faf8f5');
   };
   await p.goto(url);await click('واژه‌های نمونه');await p.locator('.hero button:enabled').waitFor();
   await mode('light');await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
   // Build actual review history & leave an active paused session.
   await click('شروع مرور');await click('نمایش پاسخ');await p.locator('[data-grade=good]').click();
   await p.waitForFunction(()=>document.querySelector('.review-heading small')?.textContent?.includes('۲'));
   await p.locator('.review-head button').first().click();await p.locator('.hero button:enabled').waitFor();
   const before=await snapshot(p);
   await click('تنظیمات');
   const dark=p.getByRole('radio',{name:'تاریک',exact:true});const light=p.getByRole('radio',{name:'روشن',exact:true});
   await dark.check();await mode('dark');
   assert.equal(await p.locator('.settings-page').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(20, 24, 41)');
   await p.getByRole('button',{name:'درباره روش FSRS-7 (پیشنهادی)',exact:true}).click();
   await p.locator('dialog[open]').waitFor();assert.equal(await p.locator('dialog[open]').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(30, 36, 57)');
   await p.keyboard.press('Escape');await p.locator('dialog[open]').waitFor({state:'hidden'});
   await p.locator('.settings-head button').click();await mode('dark');
   await click('تنظیمات');assert.equal(await dark.isChecked(),true);
   assert.equal(await p.getByRole('button',{name:'ذخیره تنظیمات',exact:true}).count(),0);
   await click('بازگشت');await p.locator('.settings-page').waitFor({state:'hidden'});await mode('dark');
   assert.deepEqual((await snapshot(p)).data,before.data);
   assert.equal(await p.evaluate(()=>localStorage.getItem('lexeno.theme.v1')),'dark');
   await p.reload();await p.locator('.hero button:enabled').waitFor();await mode('dark');
   await p.emulateMedia({colorScheme:'light'});await mode('dark');
   // Vocabulary, editor and IPA use actual dark surfaces, not OS preference.
   await p.getByRole('button',{name:'واژه‌های من',exact:true}).click();
   await p.locator('.word-list').waitFor();assert.equal(await p.locator('.word-list').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(30, 36, 57)');
   await p.getByRole('button',{name:'افزودن واژه',exact:true}).click();
   await p.locator('dialog[open]').waitFor();
   assert.equal(await p.locator('#term').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(30, 36, 57)');
   await p.getByText('جزئیات اختیاری',{exact:true}).click();
   await click('صفحه‌کلید IPA');const pad=p.getByRole('dialog',{name:'صفحه‌کلید IPA',exact:true});
   await pad.waitFor();assert.equal(await pad.evaluate(e=>getComputedStyle(e).colorScheme),'dark');
   await p.keyboard.press('Escape');await pad.waitFor({state:'hidden'});await p.keyboard.press('Escape');
   await p.locator('dialog[open]').waitFor({state:'hidden'});
   await p.getByRole('button',{name:'امروز',exact:true}).click();
   await p.locator('.hero button:enabled').click();await p.locator('.flash').waitFor();
   assert.equal(await p.locator('.review').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(20, 24, 41)');
   await p.locator('.review-head button').first().click();
   await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
   await context.setOffline(true);await p.reload();await p.locator('.hero button:enabled').waitFor();await mode('dark');
   await click('تنظیمات');await light.check();await mode('light');await click('بازگشت');
   await p.locator('.settings-page').waitFor({state:'hidden'});await mode('light');await p.reload();await p.locator('.hero button:enabled').waitFor();await mode('light');
   assert.equal(await p.evaluate(()=>localStorage.getItem('lexeno.theme.v1')),'light');
   assert.deepEqual(errors,[]);
   console.log(width,'explicit appearance, immediate save, saved reload, all key surfaces, OS override and offline passed');
  }finally{await context.close()}
 }
}finally{await browser.close()}
