import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {ipaGroups} from '../src/ipa.ts';

const url=process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
try{
 for(const width of [320,390]){
  const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,locale:'fa-IR'});
  try{
   const page=await context.newPage(),errors=[],external=[];
   page.on('pageerror',error=>errors.push(error.message));
   page.on('request',request=>{if(/^https?:/.test(request.url())&&new URL(request.url()).origin!==new URL(url).origin)external.push(request.url())});
   const click=name=>page.getByRole('button',{name,exact:true}).click();
   await page.goto(url);
   await page.getByRole('heading',{name:'امروز'}).waitFor();
   const cdp=await context.newCDPSession(page);
   await cdp.send('DOM.enable');await cdp.send('CSS.enable');
   async function actualFont(selector,expected){
    await page.locator(selector).first().waitFor();
    await page.evaluate(()=>document.fonts.ready);
    const {root}=await cdp.send('DOM.getDocument');
    const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector});
    const {fonts}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId});
    assert.ok(fonts.length&&fonts.every(f=>f.isCustomFont&&f.familyName.toLowerCase().includes(expected.toLowerCase())),selector+': '+JSON.stringify(fonts));
   }
   // The approved wordmark is outlined artwork, independent of bundled text fonts.
   assert.equal(await page.locator('header .brand').getAttribute('aria-label'),'Lexeno');
   await actualFont('main h1','Vazirmatn');
   await page.evaluate(async()=>{
    await Promise.all([document.fonts.load('400 18px Andika','əɪʃθ'),document.fonts.load('700 18px Andika','Window'),document.fonts.load('400 18px Vazirmatn','پژوهش')]);
   });
   // Every symbol exposed by the IPA keyboard must render with a bundled face,
   // including combining marks and the less common tone/diacritic characters.
   await page.evaluate(text=>{
    const probe=document.createElement('span');probe.id='ipa-font-probe';probe.style.cssText='font-family:var(--font-ipa);font-size:20px;position:absolute;top:0;left:0;max-width:100%;overflow-wrap:anywhere;opacity:.01';probe.textContent=text;document.body.append(probe);
   },Object.values(ipaGroups).join(' ')+' / ˈ ˌ ː');
   await actualFont('#ipa-font-probe','Andika');
   await page.locator('#ipa-font-probe').evaluate(el=>el.remove());
   await click('تنظیمات');await page.getByRole('radio',{name:'تاریک',exact:true}).check();await click('ذخیره تنظیمات');
   await page.locator('.settings-page').waitFor({state:'hidden'});
   await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>undefined));
   await page.reload();await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
   const cached=await page.evaluate(async()=>{const cacheKeys=await caches.keys();return (await Promise.all(cacheKeys.map(key=>caches.open(key).then(cache=>cache.keys())))).flat().map(r=>new URL(r.url).pathname).filter(path=>path.endsWith('.woff2'))});
   assert.equal(new Set(cached).size,3);
   await context.setOffline(true);
   await page.reload();await page.getByRole('heading',{name:'امروز'}).waitFor();
   assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
   await click('اولین واژه‌ات را اضافه کن');
   await page.locator('#term').fill('Window');await page.locator('#meaning').fill('پنجره');
   for(const [selector,font] of [['#term','Andika'],['#meaning','Vazirmatn']]){
    assert.ok((await page.locator(selector).evaluate(el=>getComputedStyle(el).fontFamily)).startsWith(font));
   }
   await page.getByText('جزئیات اختیاری',{exact:true}).click();
   await page.locator('#example').fill('Open the window.');
   await page.locator('#ipa').fill('/ˈwɪndoʊ/');
   await click('صفحه‌کلید IPA');
   await actualFont('.ipa-word','Andika');
   await actualFont('.ipa-grid button span','Andika');
   await click('تأیید آوانگاری');await click('ذخیره واژه');
   await click('واژه‌های من');
   await actualFont('.word-body b','Andika');await actualFont('.word-body small','Vazirmatn');
   await click('امروز');await click('شروع مرور');
   await actualFont('.term','Andika');
   await click('نمایش پاسخ');
   await actualFont('.meaning','Vazirmatn');await actualFont('.ipa-review','Andika');await actualFont('.example','Andika');
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   console.log(width,'px: real bundled glyphs, IPA coverage, dark mode and offline study passed');
  }finally{await context.close()}
 }
}finally{await browser.close()}
