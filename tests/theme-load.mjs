import {chromium} from 'playwright';
import assert from 'node:assert/strict';
// Works on both Vite dev and the production preview. Simulate a stale/missing standalone
// /theme.css dependency; the compiled module graph must independently provide all tokens.
const url=process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,colorScheme:'dark'});
 const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let standaloneRequests=0;
 await page.route('**/theme.css',route=>{
  if(new URL(route.request().url()).pathname==='/theme.css'){standaloneRequests++;return route.abort()}
  return route.continue();
 });
 await page.goto(url);
 await page.getByRole('button',{name:'تنظیمات',exact:true}).waitFor();
 async function appearance(theme){
  const state=await page.evaluate(()=>({
   mode:document.documentElement.dataset.theme,
   token:getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim().toUpperCase(),
   brand:document.querySelector('.brand img.'+(document.documentElement.dataset.theme==='dark'?'brand-dark':'brand-light')).getAttribute('src'),
   brandColor:getComputedStyle(document.querySelector('.brand')).color,
   parent:getComputedStyle(document.querySelector('.app')).backgroundColor,
   chrome:document.querySelector('meta[name=theme-color]').content.toUpperCase()
  }));
  assert.deepEqual(state,theme==='light'
   ?{mode:'light',token:'#4054D6',brand:'/brand/wordmark-light.svg',brandColor:'rgb(25, 33, 61)',parent:'rgb(250, 248, 245)',chrome:'#FAF8F5'}
   :{mode:'dark',token:'#A6B1FF',brand:'/brand/wordmark-dark.svg',brandColor:'rgb(243, 244, 252)',parent:'rgb(20, 24, 41)',chrome:'#141829'});
 }
 await appearance('light');
 await page.getByRole('button',{name:'تنظیمات',exact:true}).click();
 await page.getByRole('radio',{name:'تاریک',exact:true}).check();
 await page.getByRole('button',{name:'ذخیره تنظیمات',exact:true}).click();
 await page.locator('.settings-page').waitFor({state:'hidden'});
 await appearance('dark');await page.reload();
 await page.getByRole('button',{name:'تنظیمات',exact:true}).waitFor();
 await appearance('dark');
 assert.equal(standaloneRequests,0,'A standalone critical stylesheet should not be requested');
 assert.deepEqual(errors,[]);
 console.log('Bundled theme tokens, first-run light despite OS dark, cached reload and explicit dark passed:',url);
}finally{await browser.close()}
