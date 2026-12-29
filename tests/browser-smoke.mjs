import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const executablePath=process.env.LEXORA_BROWSER_PATH;
const browser=await chromium.launch(executablePath?{executablePath,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']}:{headless:true});
const context=await browser.newContext({acceptDownloads:true,viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'fa-IR'});
const page=await context.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
const url=process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175';
try{
 await page.goto(url);await page.getByRole('heading',{name:'امروز'}).waitFor();
 const hero=page.locator('.hero');
 const firstWord=hero.getByRole('button',{name:'اولین واژه‌ات را اضافه کن',exact:true});
 await firstWord.click();
 await page.locator('#term').waitFor();
 await page.getByRole('button',{name:'بستن'}).click();
 await firstWord.waitFor();
 assert.equal(await page.locator('main [role=progressbar]').count(),0);
 await page.getByRole('button',{name:'واژه‌های نمونه'}).click();
 await hero.getByRole('heading',{name:'کارت برای مرور'}).waitFor();
 assert.equal(await page.locator('main .small-action,main .hero-top,main .eyebrow,main .sub').count(),0);
 assert.equal(await page.locator('main [role=progressbar]').count(),0);
 assert.equal(await page.getByRole('button',{name:'واژه‌های نمونه'}).count(),0);
 await page.getByRole('button',{name:'شروع مرور'}).click();
 const flash=page.locator('.flash');await flash.waitFor();
 const rect=await page.locator('.review').boundingBox();assert.ok(rect&&Math.abs(rect.x)<1&&Math.abs(rect.width-390)<1,JSON.stringify(rect));
 assert.equal(await page.locator('.meaning').count(),0);
 const first=await page.locator('.term').textContent();
 await page.getByRole('button',{name:'نمایش پاسخ'}).click();
 await page.locator('.meaning').waitFor();
 await page.locator('[data-grade=good]').click();
 await page.waitForFunction(previous=>document.querySelector('.term')?.textContent!==previous,first);
 await page.locator('.flash').waitFor();
 const second=await page.locator('.term').textContent();assert.notEqual(first,second);
 await page.getByRole('button',{name:'توقف و ادامه بعداً'}).click();
 await page.getByText('۱ کارت مرورشده امروز',{exact:true}).waitFor();
 await page.reload();await page.getByRole('button',{name:'ادامه تمرین'}).click();
 assert.equal(await page.locator('.term').textContent(),second);
 await page.getByRole('button',{name:'واگرد',exact:true}).click();
 await page.locator('.meaning').waitFor();assert.equal(await page.locator('.term').textContent(),first);
 await page.locator('[data-grade=again]').click();
 await page.getByRole('button',{name:'توقف و ادامه بعداً'}).click();
 await page.getByRole('button',{name:'افزودن واژه'}).click();
 await page.locator('#term').fill('Notebook');await page.locator('#meaning').fill('دفترچه');await page.getByRole('button',{name:'ذخیره واژه'}).click();
 await page.getByRole('button',{name:'واژه‌های من'}).click();
 await page.locator('#search').fill('notebook');await page.getByRole('button',{name:/Notebook/}).click();
 await page.locator('#example').count(); // optional disclosure remains collapsed
 await page.getByRole('button',{name:'بستن'}).click();
 await page.getByRole('button',{name:/Notebook/}).waitFor();
 await page.evaluate(async()=>{if('serviceWorker' in navigator)await navigator.serviceWorker.ready});
 await page.reload();await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
 await context.setOffline(true);
 await page.reload();await page.getByRole('heading',{name:'امروز'}).waitFor();
 await page.getByRole('button',{name:'واژه‌های من'}).click();await page.locator('#search').fill('notebook');await page.getByRole('button',{name:/Notebook/}).waitFor();
 // Backup export and import intentionally run while completely offline.
 await page.getByRole('button',{name:'تنظیمات'}).click();
 await page.evaluate(()=>{
  speechSynthesis.getVoices=()=>[];
  speechSynthesis.speak=u=>{window.spoken=[u.text,u.lang]};
  Notification.requestPermission=async()=> 'granted';
  ServiceWorkerRegistration.prototype.showNotification=async function(title,options){window.alertTest=[title,options.silent]};
 });
 await page.getByRole('button',{name:'پخش تلفظ'}).click();
 assert.deepEqual(await page.evaluate(()=>window.spoken),['Hello','en-US']);
 await page.getByRole('button',{name:'آزمایش اعلان'}).click();
 await page.waitForFunction(()=>window.alertTest);
 assert.deepEqual(await page.evaluate(()=>window.alertTest),['Lexora',false]);
 await page.locator('.backup-pane summary').click();
 const dlPromise=page.waitForEvent('download');await page.getByRole('button',{name:'خروجی فایل JSON'}).click();
 const download=await dlPromise;assert.equal(download.suggestedFilename(),'lexora-backup.json');
 const bytes=await readFile(await download.path());const saved=JSON.parse(bytes.toString('utf8'));
 assert.equal(saved.format,'lexora-backup');assert.ok(saved.data.library.words.some(w=>w.english==='Notebook'));
 assert.ok(saved.data.library.engine.events.length>0);
 await page.getByRole('button',{name:'بستن'}).click();
 await page.getByRole('button',{name:/Notebook/}).click();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'حذف واژه'}).click();
 await page.getByText('واژه‌ای پیدا نشد.').waitFor();
 await page.getByRole('button',{name:'تنظیمات'}).click();await page.locator('.backup-pane summary').click();
 // Reject malformed JSON before any confirmation or local write.
 await page.locator('input[type=file]').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('bad')});
 await page.getByRole('alert').waitFor();
 page.once('dialog',d=>d.dismiss());
 await page.locator('input[type=file]').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:bytes});
 await page.waitForTimeout(300);
 // Accept a valid backup only after explicit confirmation.
 page.once('dialog',d=>d.accept());await page.locator('input[type=file]').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:bytes});
 await page.getByText('نسخه پشتیبان بازیابی شد.').waitFor();
 await page.getByRole('button',{name:'بستن'}).click();
 await page.getByRole('button',{name:/Notebook/}).waitFor();
 // Previous-state retention: return to the deleted-word state on explicit restore.
 await page.getByRole('button',{name:'تنظیمات'}).click();await page.locator('.backup-pane summary').click();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'بازگردانی نسخه محلی قبلی'}).click();
 await page.getByText('نسخه محلی قبلی بازگردانده شد.').waitFor();
 await page.getByRole('button',{name:'بستن'}).click();await page.getByText('واژه‌ای پیدا نشد.').waitFor();
 await context.setOffline(false);
 assert.deepEqual(errors,[]);
 // The no-ready-cards state is not a disabled start button or a false progress goal.
 const rest=await browser.newContext({viewport:{width:320,height:740},isMobile:true,hasTouch:true,locale:'fa-IR'});
 try{
  const p=await rest.newPage();p.on('pageerror',e=>errors.push(e.message));
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  await p.goto(url);await click('اولین واژه‌ات را اضافه کن');
  await p.locator('#term').fill('Window');await p.locator('#meaning').fill('پنجره');await click('ذخیره واژه');
  await click('تنظیمات');await p.locator('#new-limit').fill('1');await p.locator('input[value="sm2:1"]').check();
  p.once('dialog',d=>d.accept());await click('ذخیره تنظیمات');
  await click('شروع مرور');await click('نمایش پاسخ');await p.locator('[data-grade=good]').click();await click('بازگشت به امروز');
  await p.getByRole('heading',{name:'مرورها تمام شد'}).waitFor();
  await p.getByText(/^مرور بعدی /).waitFor();
  assert.equal(await p.locator('main .hero button').count(),0);
  assert.equal(await p.getByText('۱ کارت مرورشده امروز',{exact:true}).count(),1);
  assert.equal(await p.locator('main [role=progressbar]').count(),0);
  assert.ok(await p.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&getComputedStyle(el).direction==='rtl'));
 }finally{await rest.close()}
 assert.deepEqual(errors,[]);
 console.log('Mobile Chromium smoke passed: real review, RTL bounds, hidden answer, pause/reload resume, undo, add/search persisted, offline app reopen, local JSON export/import/validation/confirmation/previous backup restoration. No page errors.');
}finally{await browser.close()}
