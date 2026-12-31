// Production UI: cross-platform portable encrypted file, no sharing entitlement,
// no network, invalid files do not mutate data. Native picker calls are mocked.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {decryptPersonalBackup} from '../src/personal-backup.ts';
import {newLocal} from '../src/domain.ts';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
const url=process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175',password='a good private recovery passphrase';
const click=(p,name)=>p.getByRole('button',{name,exact:true}).click();
const idle=p=>p.locator('#settings-form[aria-busy=false]').waitFor();
const settings=async p=>{await click(p,'تنظیمات');await idle(p)};
const backup=async p=>{await p.locator('.backup-pane summary').click()};
function records(p){return p.evaluate(()=>new Promise((resolve,reject)=>{
 const req=indexedDB.open('lexora.local.v1',1);req.onerror=()=>reject(req.error);
 req.onsuccess=()=>{
  const db=req.result,tx=db.transaction('state','readonly'),s=tx.objectStore('state'),active=s.get('active'),previous=s.get('backup'),profile=s.get('launchProfile');
  tx.oncomplete=()=>{db.close();resolve({active:active.result,previous:previous.result,profile:profile.result,theme:localStorage.getItem('lexeno.theme.v1')})};tx.onabort=()=>reject(tx.error);
 };
}));}
async function add(p,term,meaning){
 await click(p,'افزودن واژه');await p.locator('#term').fill(term);await p.locator('#meaning').fill(meaning);await click(p,'ذخیره واژه');await p.locator('#word-form').waitFor({state:'detached'});
}
async function create(p){
 await click(p,'ساخت پشتیبان');await p.locator('#backup-password').fill(password);await p.locator('#backup-repeat').fill(password);
}
async function choose(p,bytes,secret=password,name='Personal.lexeno'){
 await p.locator('#backup-file').setInputFiles({name,mimeType:'application/octet-stream',buffer:Buffer.from(bytes)});
 await p.locator('#backup-password').fill(secret);await click(p,'بررسی فایل');
}
function mock(os){
 if(os==='android')window.androidBridge={};
 else window.webkit={messageHandlers:{bridge:{}}};
 // Force the native cryptographic fallback on iOS to cover WKWebView environments without SubtleCrypto.
 if(os==='ios')Object.defineProperty(window.crypto,'subtle',{value:undefined});
 window.nativeCalls=[];window.cacheFile=null;window.savedFile=null;window.cancelSave=false;
 const methods={App:['getInfo','addListener','removeListener','minimizeApp'],LexenoAppearance:['apply'],LocalNotifications:['checkPermissions','requestPermissions','createChannel','listChannels','schedule','getPending','cancel'],Filesystem:['writeFile','deleteFile'],LexenoBackup:['save']};
 window.Capacitor={
  PluginHeaders:Object.entries(methods).map(([name,names])=>({name,methods:names.map(name=>({name,rtype:name==='addListener'?'callback':'promise'}))})),
  nativeCallback(plugin,name,options,callback){window.nativeBack=callback;return 'listener'},
  async nativePromise(plugin,name,options){
   window.nativeCalls.push({plugin,name,options:plugin==='Filesystem'&&name==='writeFile'?{path:options.path,directory:options.directory}:options});
   if(name==='getInfo')return {version:'1.0'};
   if(name==='checkPermissions'||name==='requestPermissions')return {display:'denied'};
   if(name==='getPending')return {notifications:[]};
   if(name==='listChannels')return {channels:[]};
   if(plugin==='Filesystem'&&name==='writeFile'){window.cacheFile=options.data;return {uri:'file:///cache/Lexeno-backup.lexeno'}}
   if(plugin==='Filesystem'&&name==='deleteFile'){window.cacheFile=null;return {}}
   if(plugin==='LexenoBackup'){if(window.cancelSave)return {saved:false};window.savedFile=window.cacheFile;return {saved:true}}
  }
 };
}
let portable,sourceData;
try{
 const ctx=await browser.newContext({acceptDownloads:true,viewport:{width:320,height:568},isMobile:true,hasTouch:true});
 const p=await ctx.newPage();
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(url);await p.getByRole('heading',{name:'امروز'}).waitFor();
 await click(p,'واژه‌های من');await click(p,'دسته‌ها');await p.locator('#category-name').fill('سفر');await click(p,'افزودن');await p.locator('.category-row strong').getByText('سفر',{exact:true}).waitFor();
 await click(p,'بازگشت');await p.locator('.category-filters').getByRole('button',{name:'سفر',exact:true}).click();
 await add(p,'Ticket','بلیط');await add(p,'Train','قطار');
 await click(p,'امروز');await click(p,'شروع مرور');await click(p,'نمایش پاسخ');await p.locator('[data-grade=good]').click();await click(p,'نمایش پاسخ');await click(p,'توقف و ادامه بعداً');
 await settings(p);await p.getByRole('radio',{name:'تاریک',exact:true}).check();await p.locator('input[name=daily-limit][value="75"]').check();await idle(p);
 await p.waitForFunction(()=>navigator.serviceWorker.controller!==null);
 await ctx.setOffline(true);
 const source=await records(p);sourceData=source.active.data;
 await backup(p);await create(p);
 assert.ok(await p.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 // Submit mismatch, then correct it without losing password field or touching data.
 await p.locator('#backup-repeat').fill('mismatching password');await p.locator('dialog').getByRole('button',{name:'ساخت پشتیبان',exact:true}).click();await p.locator('dialog [role=alert]').waitFor();
 await p.locator('#backup-repeat').fill(password);
 const dl=p.waitForEvent('download');await p.locator('dialog').getByRole('button',{name:'ساخت پشتیبان',exact:true}).click();
 const file=await dl;assert.match(file.suggestedFilename(),/\.lexeno$/);portable=await readFile(await file.path());
 await p.locator('dialog').waitFor({state:'detached'});assert.deepEqual(await records(p),source);
 assert.equal((await decryptPersonalBackup(new Uint8Array(portable),password,newLocal())).theme,'dark');
 assert.deepEqual(errors,[]);await ctx.close();
 for(const os of ['web','android','ios']){
  const dest=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
  if(os!=='web')await dest.addInitScript(mock,os);
  const p=await dest.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  const external=[];await dest.route('**/*',r=>{if(r.request().url().startsWith(url+'/'))return r.continue();external.push(r.request().url());return r.abort()});
  await p.goto(url);await p.getByRole('heading',{name:'امروز'}).waitFor();
  await add(p,'Existing','فعلی');await settings(p);await backup(p);
  const before=await records(p);
  await click(p,'بازیابی پشتیبان');
  await choose(p,Buffer.from('{"format":"lexora-backup"}'),password,'raw.json');await p.locator('dialog [role=alert]').waitFor();assert.deepEqual(await records(p),before);
  await choose(p,portable,'incorrect password');await p.locator('dialog [role=alert]').waitFor();assert.deepEqual(await records(p),before);
  await choose(p,portable);await p.locator('dialog .backup-preview').waitFor();
  assert.deepEqual(await records(p),before); // authenticated preview is not consent
  if(os==='web')await p.keyboard.press('Escape');else await p.evaluate(()=>window.nativeBack());
  await p.locator('dialog').waitFor({state:'detached'});assert.deepEqual(await records(p),before);
  await click(p,'بازیابی پشتیبان');await choose(p,portable);await p.locator('dialog .backup-preview').waitFor();
  // Inject transaction failure; previous and active must both roll back.
  await p.evaluate(()=>{window.originalPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...args){if(args[1]==='active')throw new DOMException('Quota','QuotaExceededError');return window.originalPut.apply(this,args)}});
  await click(p,'جایگزینی کامل اطلاعات');await p.locator('dialog [role=alert]').waitFor();assert.deepEqual(await records(p),before);
  await p.evaluate(()=>{IDBObjectStore.prototype.put=window.originalPut});await click(p,'جایگزینی کامل اطلاعات');
  await p.locator('dialog').waitFor({state:'detached'});
  const after=await records(p),expected=sourceData;
  assert.deepEqual(after.active.data.library.words,expected.library.words);
  assert.deepEqual(after.active.data.library.categories,expected.library.categories);
  assert.deepEqual(after.active.data.library.membership,expected.library.membership);
  assert.deepEqual(after.active.data.library.engine,expected.library.engine);
  assert.deepEqual(after.active.data.session,expected.session);
  assert.deepEqual(after.profile,before.profile);assert.equal(after.theme,'dark');
  assert.deepEqual(after.previous.data,before.active.data);assert.equal(after.previous.backupTheme,'light');
  assert.equal(after.active.data.library.settings.reminderEnabled,false);
  assert.ok(await p.getByRole('radio',{name:'تاریک',exact:true}).isChecked());
  assert.ok(await p.locator('input[name=daily-limit][value="75"]').isChecked());
  if(os!=='web'){
   await backup(p);await create(p);await p.evaluate(()=>{window.cancelSave=true});
   await p.locator('dialog').getByRole('button',{name:'ساخت پشتیبان',exact:true}).click();
   await p.waitForFunction(()=>window.nativeCalls.some(c=>c.name==='deleteFile'));
   assert.ok(await p.locator('dialog').isVisible());assert.equal(await p.evaluate(()=>window.savedFile),null);
   await p.evaluate(()=>{window.cancelSave=false});await p.locator('dialog').getByRole('button',{name:'ساخت پشتیبان',exact:true}).click();
   await p.locator('dialog').waitFor({state:'detached'});
   const bytes=Buffer.from(await p.evaluate(()=>window.savedFile),'base64');
   const decoded=await decryptPersonalBackup(new Uint8Array(bytes),password,newLocal());
   assert.deepEqual(decoded.data.library.engine,expected.library.engine);
   assert.equal(await p.evaluate(()=>window.cacheFile),null);
   assert.ok(await p.evaluate(()=>!window.nativeCalls.some(c=>c.name==='requestPermissions')));
  }else await backup(p);
  // Only whole-record rollback is allowed, no merge or selective deck import.
  await click(p,'بازگردانی نسخه قبلی محلی');await click(p,'بررسی فایل');await p.locator('.backup-preview').waitFor();await click(p,'جایگزینی کامل اطلاعات');
  await p.locator('dialog').waitFor({state:'detached'});
  const rolled=await records(p);assert.deepEqual(rolled.active.data.library.words,before.active.data.library.words);assert.equal(rolled.theme,'light');
  await p.reload();await p.getByRole('heading',{name:'امروز'}).waitFor();assert.deepEqual((await records(p)).active.data,rolled.active.data);
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);await dest.close();
  console.log('Personal backup browser flow passed:',os);
 }
}finally{await browser.close()}
