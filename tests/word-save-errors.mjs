import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {seed,snapshot} from './local-fixture.mjs';

const url=process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175';
const fixture=JSON.parse(await readFile(new URL('./fixtures/fsrs-v1.json',import.meta.url),'utf8'));
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'fa-IR'});
const page=await context.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
const click=name=>page.getByRole('button',{name,exact:true}).click();
const fill=(id,value)=>page.locator('#'+id).fill(value);
const alert=page.locator('#word-form [role=alert]');
try{
 await page.clock.setFixedTime(new Date('2026-12-28T10:12:00.000Z'));
 await page.goto(url);await seed(page,fixture);
 const before=await snapshot(page);
 await click('افزودن واژه');
 await fill('term','Refine');await fill('meaning','بهبود دادن');
 await page.getByText('جزئیات اختیاری',{exact:true}).click();
 await fill('example','I refine my skills.');await fill('translation','مهارت‌هایم را بهتر می‌کنم.');
 await fill('ipa','/rɪˈfaɪn/');await fill('enAliases','improve، polish');await fill('faAliases','اصلاح کردن، بهتر کردن');
 await page.getByLabel('تمرین شنیداری',{exact:true}).check();
 await fill('cloze','I refine my skills.');await fill('clozeAnswers','refine');
 await click('ذخیره واژه');
 await alert.filter({hasText:'سه زیرخط انگلیسی'}).waitFor();
 assert.equal(await page.locator('#term').inputValue(),'Refine');
 assert.equal(await page.locator('#cloze').inputValue(),'I refine my skills.');
 assert.deepEqual((await snapshot(page)).data,before.data);
 await fill('cloze','I ___ my ___ skills.');
 await click('ذخیره واژه');await alert.filter({hasText:'سه زیرخط انگلیسی'}).waitFor();
 await fill('cloze','I ___ my skills.');
 // Only recognized separators; use no actual answers.
 await fill('clozeAnswers','، ; ،');await click('ذخیره واژه');
 await alert.filter({hasText:'حداقل یک پاسخ واقعی'}).waitFor();
 await fill('clozeAnswers','refine');
 await fill('enAliases',Array(51).fill('a').join('،'));await click('ذخیره واژه');
 await alert.filter({hasText:'حداکثر ۵۰ پاسخ دیگر انگلیسی'}).waitFor();
 await fill('enAliases','improve، polish');
 // Force the underlying IndexedDB synchronous write exception, not the UI.
 await page.evaluate(()=>{
  window.originalPut=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(value,key){
   if(key==='active')throw new DOMException('Test quota','QuotaExceededError');
   return window.originalPut.call(this,value,key);
  }
 });
 await click('ذخیره واژه');await alert.filter({hasText:'فضای ذخیره‌سازی دستگاه کافی نیست'}).waitFor();
 assert.deepEqual((await snapshot(page)).data,before.data);
 assert.equal(await page.locator('#translation').inputValue(),'مهارت‌هایم را بهتر می‌کنم.');
 assert.equal(await page.locator('#ipa').inputValue(),'/rɪˈfaɪn/');
 await page.evaluate(()=>{IDBObjectStore.prototype.put=window.originalPut});
 await context.setOffline(true);
 await click('ذخیره واژه');await page.locator('#word-form').waitFor({state:'detached'});
 const after=await snapshot(page),word=after.data.library.words.find(w=>w.english==='Refine');
 assert.ok(word);assert.deepEqual(word.cloze,{sentence:'I ___ my skills.',answers:['refine']});
 assert.deepEqual(word.englishAlternatives,['improve','polish']);
 assert.deepEqual(word.persianAlternatives,['اصلاح کردن','بهتر کردن']);
 assert.equal(word.ipa,'/rɪˈfaɪn/');assert.equal(word.audioRef,'tts://en-US');
 assert.deepEqual(after.data.library.engine.seeds.filter(s=>s.wordId===word.id).map(s=>s.kind),['recognition','production','listening','context']);
 assert.deepEqual(after.data.library.engine.events,before.data.library.engine.events);
 // Concurrent edit must not overwrite data or close the draft.
 await click('افزودن واژه');await fill('term','Conflict');await fill('meaning','تعارض');
 await page.evaluate(()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open('lexora.local.v1',1);
  req.onsuccess=()=>{const db=req.result,tx=db.transaction('state','readwrite'),store=tx.objectStore('state'),r=store.get('active');r.onsuccess=()=>store.put({...r.result,revision:r.result.revision+1},'active');tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>reject(tx.error)};
 }));
 await click('ذخیره واژه');await alert.filter({hasText:'داده‌ها در پنجره دیگری تغییر کرده‌اند'}).waitFor();
 assert.equal(await page.locator('#term').inputValue(),'Conflict');
 assert.deepEqual((await snapshot(page)).data,after.data);
 assert.deepEqual(errors,[]);
 console.log('Full-field word save, invalid cloze and alias limits, quota rollback/retry offline, journal retention and conflict draft passed');
}finally{await browser.close()}
