import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
try{
 for(const [width,theme] of [[320,'light'],[390,'dark']]){
  const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,colorScheme:'dark'});
  try{
   await context.addInitScript(theme=>{if(localStorage.getItem('lexeno.theme.v1')===null)localStorage.setItem('lexeno.theme.v1',theme)},theme);
   const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
   // Delay the entry module to inspect the actual initial HTML before React mounts.
   let release;const hold=new Promise(r=>release=r);
   await p.route('**/assets/*.js',async route=>{await hold;await route.continue()});
   await p.goto(url,{waitUntil:'commit'});
   const splash=p.locator('.brand-splash img:visible');
   await splash.waitFor();
   assert.equal(await splash.getAttribute('src'),'/brand/launch-lockup-'+theme+'.svg');
   await p.waitForFunction(()=>{const img=document.querySelector('.brand-splash img.'+(document.documentElement.dataset.theme==='dark'?'brand-dark':'brand-light'));return img?.complete&&img.naturalWidth>0});
   release();await p.getByRole('heading',{name:'امروز'}).waitFor();
   assert.equal(await p.locator('.brand-splash').count(),0);
   const brand=p.locator('header .brand img:visible');await brand.waitFor();
   assert.equal(await brand.getAttribute('src'),'/brand/wordmark-'+theme+'.svg');
   await p.waitForFunction(()=>{const img=document.querySelector('header .brand img.'+(document.documentElement.dataset.theme==='dark'?'brand-dark':'brand-light'));return img?.complete&&img.naturalWidth>0});
   assert.equal(await p.locator('header .brand').getAttribute('aria-label'),'Lexeno');
   const bounds=await brand.boundingBox();assert.ok(bounds&&bounds.x>=0&&bounds.x+bounds.width<=width);
   await p.getByRole('button',{name:'تنظیمات',exact:true}).click();
   await p.getByRole('radio',{name:theme==='light'?'تاریک':'روشن',exact:true}).check();
   await p.getByRole('button',{name:'ذخیره تنظیمات',exact:true}).click();
   await p.locator('.settings-page').waitFor({state:'hidden'});
   const other=theme==='light'?'dark':'light';
   assert.equal(await brand.getAttribute('src'),'/brand/wordmark-'+other+'.svg');
   await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await p.reload();
   await p.waitForFunction(()=>navigator.serviceWorker.controller);
   const cached=await p.evaluate(async()=>{const keys=await caches.keys();return (await Promise.all(keys.map(key=>caches.open(key).then(cache=>cache.keys())))).flat().map(r=>new URL(r.url).pathname)});
   for(const name of ['wordmark-light','wordmark-dark','launch-lockup-light','launch-lockup-dark'])assert.ok(cached.includes('/brand/'+name+'.svg'));
   await context.setOffline(true);await p.reload();await p.getByRole('heading',{name:'امروز'}).waitFor();
   assert.equal(await brand.getAttribute('src'),'/brand/wordmark-'+other+'.svg');
   assert.deepEqual(errors,[]);
   console.log(width,'px: first-paint splash, wordmark, theme switch, offline cache passed');
  }finally{await context.close()}
 }
}finally{await browser.close()}
