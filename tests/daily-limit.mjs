import {seed,snapshot} from './local-fixture.mjs';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {newLocal,saveWord} from '../src/domain.ts';
import {serializeBackup} from '../src/backup-format.ts';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
const presets=['0','5','10','30','75','100'];
try{
 for(const width of [320,390,430]){
  const p=await browser.newPage({viewport:{width,height:700},isMobile:true,hasTouch:true,locale:'fa-IR',acceptDownloads:true});
  p.setDefaultTimeout(5000);
  const errors=[];p.on('pageerror',err=>errors.push(err.message));
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  const group=p.getByRole('group',{name:'سقف کارت جدید روزانه',exact:true});
  const radios=group.getByRole('radio'),selected=group.locator('input:checked');
  const choose=value=>group.locator('input[value="'+value+'"]').check();
  const open=()=>click('تنظیمات');
  const save=async()=>{await click('بازگشت');await p.locator('.settings-page').waitFor({state:'hidden'})};
  await p.goto(process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175');
  await click('واژه‌های نمونه');
  await open();
  assert.deepEqual(await radios.evaluateAll(els=>els.map(el=>el.value)),presets);
  assert.equal(await selected.inputValue(),'10');
  assert.ok(await group.locator('label').evaluateAll(labels=>labels.every(el=>el.getBoundingClientRect().height>=44&&el.getBoundingClientRect().width>=44)));
  assert.ok(await group.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&getComputedStyle(el).direction==='rtl'));
  const reviewOnly=group.getByRole('radio',{name:'فقط مرور کارت‌های قبلی',exact:true});
  assert.equal(await reviewOnly.locator('..').innerText(),'فقط مرور');
  await reviewOnly.check();assert.equal(await selected.inputValue(),'0');
  await p.locator('#new-limit-review-only').waitFor();
  await choose('5');assert.equal(await selected.inputValue(),'5');
  await p.locator('#settings-form[aria-busy="false"]').waitFor();
  assert.ok(await p.locator('.settings-page').isVisible());
  const stored=await snapshot(p);
  assert.equal(stored.data.library.engine.policy.newCardsPerDay,5);
  const revision=()=>p.evaluate(()=>new Promise((resolve,reject)=>{const r=indexedDB.open('lexora.local.v1',1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction('state','readonly'),record=tx.objectStore('state').get('active');tx.oncomplete=()=>{db.close();resolve(record.result.revision)};tx.onabort=()=>reject(tx.error)}}));
  const savedRevision=await revision();
  await choose('5');assert.deepEqual((await snapshot(p)).data,stored.data);assert.equal(await revision(),savedRevision);
  assert.equal(await p.locator('#new-limit-review-only').count(),0);
  await click('بازگشت');await open();assert.equal(await selected.inputValue(),'5');
  await choose('0');await save();
  await p.getByRole('heading',{name:'مرورها تمام شد',exact:true}).waitFor();
  assert.equal(await p.getByRole('button',{name:'شروع مرور',exact:true}).count(),0);
  await open();assert.equal(await selected.inputValue(),'0');
  await choose('100');await save();await p.getByRole('button',{name:'شروع مرور',exact:true}).waitFor();
  await p.reload();await open();assert.equal(await selected.inputValue(),'100');
  if(width===390){
   // Import a valid older backup with an allowance outside the new UI choices.
   const fixture=JSON.parse(await readFile(new URL('./fixtures/fsrs-v1.json',import.meta.url),'utf8'));
   fixture.data.library.engine.policy.newCardsPerDay=20;
   await seed(p,fixture);await open();
   assert.deepEqual(await radios.evaluateAll(els=>els.map(el=>el.value)),[...presets,'20']);
   assert.equal(await selected.inputValue(),'20');
   await click('بازگشت');
   await p.reload();await open();assert.equal(await selected.inputValue(),'20');
   // Saving an unrelated setting cannot silently clamp or round an imported cap.
   const old=await snapshot(p);
   assert.equal(old.data.library.engine.policy.newCardsPerDay,20);
   assert.deepEqual(old.data.library.engine.events,fixture.data.library.engine.events);
   await choose('75');await save();await open();
   assert.deepEqual(await radios.evaluateAll(els=>els.map(el=>el.value)),presets);
   assert.equal(await selected.inputValue(),'75');
   const current=await snapshot(p);
   assert.equal(current.data.library.engine.policy.newCardsPerDay,75);
   assert.deepEqual(current.data.library.engine.events,old.data.library.engine.events);

   // Import enough genuinely new vocabulary to exercise both high allowance choices.
   const at='2026-03-01T10:00:00.000Z';
   let large=newLocal();
   for(let i=0;i<110;i++){
    const id=String(i).padStart(3,'0');
    large=saveWord(large,{id,english:'Test '+id,persian:'واژه '+id},at);
   }
   await seed(p,JSON.parse(serializeBackup(large,at)));await open();
   await choose('75');await save();
   assert.equal(await p.locator('.hero .due').innerText(),'۷۵');
   await open();await choose('100');await save();
   assert.equal(await p.locator('.hero .due').innerText(),'۱۰۰');
   await click('شروع مرور');await click('نمایش پاسخ');
   await p.locator('[data-grade=good]').click();
   await p.locator('.review [role=progressbar][aria-valuenow="1"]').waitFor();
   await click('توقف و ادامه بعداً');
   assert.equal(await p.locator('.hero .due').innerText(),'۹۹');
   await p.reload();await click('ادامه تمرین');
   await p.locator('.review [role=progressbar][aria-valuenow="1"]').waitFor();
  }
  assert.deepEqual(errors,[]);
  console.log(width,'daily limit, no-new-card mode, single choice, persistence and legacy compatibility passed');
  await p.close();
 }
}finally{await browser.close()}
