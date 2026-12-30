import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
try{
 for(const [width,theme,reducedMotion] of [[320,'light','no-preference'],[390,'dark','reduce']]){
  const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,colorScheme:'dark',reducedMotion});
  try{
   await context.addInitScript(theme=>{if(localStorage.getItem('lexeno.theme.v1')===null)localStorage.setItem('lexeno.theme.v1',theme)},theme);
   const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
   let release;const hold=new Promise(r=>release=r);
   await p.route('**/assets/*.js',async route=>{await hold;await route.continue()});
   await p.goto(url,{waitUntil:'commit'});
   const splash=p.locator('.brand-splash');await splash.waitFor();
   const dots=splash.locator('.brand-loader>span');assert.equal(await dots.count(),3);
   assert.equal(await splash.locator('.brand-loader').getAttribute('aria-hidden'),'true');
   const styles=await dots.evaluateAll(nodes=>nodes.map(el=>{const style=getComputedStyle(el);return {background:style.backgroundColor,animation:style.animationName}}));
   const [primary,accent]=theme==='light'?['rgb(64, 84, 214)','rgb(255, 185, 154)']:['rgb(166, 177, 255)','rgb(244, 172, 143)'];
   assert.deepEqual(styles.map(s=>s.background),[primary,accent,primary]);
   assert.ok(styles.every(s=>s.animation===(reducedMotion==='reduce'?'none':'brand-loader-wave')));
   const lockup=splash.locator('img:visible');await lockup.waitFor();
   assert.equal(await lockup.getAttribute('src'),'/brand/launch-lockup-'+theme+'.svg');
   const box=await splash.locator('.brand-loader').boundingBox();assert.ok(box&&box.x>=0&&box.x+box.width<=width);
   release();await p.getByRole('heading',{name:'امروز'}).waitFor();
   assert.equal(await splash.count(),0,'Loader must disappear when local data is ready');
   assert.deepEqual(errors,[]);
   console.log(width,'px',theme,reducedMotion,'launch loader passed');
  }finally{await context.close()}
 }
}finally{await browser.close()}
