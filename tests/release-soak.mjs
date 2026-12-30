import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {newLocal} from '../src/domain.ts';
import {createCardSeeds} from '../src/lexora-learning-engine.ts';
import {serializeBackup} from '../src/backup-format.ts';
import {seed,snapshot} from './local-fixture.mjs';
const url=process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'fa-IR'});
const errors=[];const at='2026-03-01T10:00:00.000Z',now='2026-12-30T06:45:00.000Z';
const data=newLocal();data.library.engine.policy.newCardsPerDay=100;
data.library.words=Array.from({length:110},(_,i)=>({id:'w'+i,english:'Word '+i,persian:'واژه '+i}));
data.library.membership=Object.fromEntries(data.library.words.map(w=>[w.id,'uncategorized']));
data.library.engine.seeds=data.library.words.flatMap(w=>createCardSeeds(w,at));
const open=async()=>{const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('crash',()=>errors.push('Page crashed'));p.setDefaultTimeout(15000);await p.clock.setFixedTime(new Date(now));return p};
let p=await open();const click=name=>p.getByRole('button',{name,exact:true}).click();
try{
 await p.goto(url);await seed(p,JSON.parse(serializeBackup(data,now)));await p.evaluate(()=>navigator.serviceWorker.ready);
 await p.reload();await p.waitForFunction(()=>navigator.serviceWorker.controller);await context.setOffline(true);
 await click('شروع مرور');const start=performance.now();
 for(let i=0;i<100;i++){
  await click('نمایش پاسخ');
  const grade=p.locator('[data-grade=good]:enabled');await grade.waitFor();
  if(i===20){ // Same-turn double tap must not duplicate a review event.
   await grade.evaluate(el=>{el.click();el.click()});
  }else await grade.click();
  if(i<99)await p.getByRole('button',{name:'نمایش پاسخ',exact:true}).waitFor();
  if(i===49){
   const mid=await snapshot(p);assert.equal(mid.data.library.engine.events.length,50);assert.equal(mid.data.session.reviewIds.length,50);
   // Close while actively reviewing (no explicit pause), reopen offline on the same origin.
   await p.close();p=await open();await p.goto(url);await click('ادامه تمرین');
   await p.getByRole('button',{name:'نمایش پاسخ',exact:true}).waitFor();
  }
 }
 await p.waitForFunction(()=>document.querySelector('.review')&&!document.querySelector('[data-grade=good]'));
 const after=await snapshot(p);assert.equal(after.data.library.words.length,110);assert.equal(after.data.library.engine.events.length,100);
 assert.equal(new Set(after.data.library.engine.events.map(e=>e.id)).size,100);assert.equal(after.data.session.reviewIds.length,100);assert.equal(after.data.session.finished,true);
 assert.deepEqual(errors,[]);console.log(`100 offline reviews, double-tap protection and interrupted session recovery passed in ${Math.round((performance.now()-start)/1000)}s`);
}finally{await context.close();await browser.close()}
