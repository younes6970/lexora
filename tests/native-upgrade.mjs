// Two production web bundles, the same storage origin, and isolated mock native bridges.
// This is an upgrade regression for shared app logic, NOT an APK/IPA install test.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';

const previous=process.env.LEXORA_PREVIOUS_DIST;
if(!previous)throw Error('Set LEXORA_PREVIOUS_DIST to the previous production build.');
let root=resolve(previous);
const current=resolve(process.env.LEXORA_CURRENT_DIST||'dist');
assert.notEqual(root,current);
const oldHtml=await readFile(root+'/index.html','utf8');
const newHtml=await readFile(current+'/index.html','utf8');
const entry=html=>html.match(/<script[^>]+src="([^"]+)"/)?.[1];
assert.ok(entry(oldHtml)&&entry(newHtml),'Both builds must have a production entry.');
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(!/^\/[\w./-]*$/.test(path)||path.includes('..'))return res.writeHead(400).end();
 const file=path==='/'?'/index.html':path;
 try{
  const body=await readFile(root+file);
  const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json'};
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(body);
 }catch{res.writeHead(404).end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
const at=new Date('2026-12-31T09:00:00.000Z');
function storage(page){
 return page.evaluate(()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open('lexora.local.v1',1);
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction('state','readonly'),store=tx.objectStore('state');
   const active=store.get('active'),profile=store.get('launchProfile'),backup=store.get('backup');
   tx.oncomplete=()=>{db.close();resolve({active:active.result,profile:profile.result,backup:backup.result,theme:localStorage.getItem('lexeno.theme.v1')})};
   tx.onabort=()=>{db.close();reject(tx.error)};
  };
 }));
}
function bridge(os){
 if(os==='android')window.androidBridge={};
 else window.webkit={messageHandlers:{bridge:{}}};
 const methods={App:['getInfo','addListener','removeListener','minimizeApp'],LexenoAppearance:['apply'],LocalNotifications:['checkPermissions','requestPermissions','createChannel','listChannels','schedule','getPending','cancel']};
 const read=k=>JSON.parse(localStorage.getItem('mock.native.'+k)||'[]');
 const write=(k,value)=>localStorage.setItem('mock.native.'+k,JSON.stringify(value));
 window.nativeCalls=[];
 window.Capacitor={
  PluginHeaders:Object.entries(methods).map(([name,names])=>({name,methods:names.map(name=>({name,rtype:name==='addListener'?'callback':'promise'}))})),
  nativeCallback(){return 'listener'},
  async nativePromise(plugin,name,options){
   window.nativeCalls.push({plugin,name,options});
   if(name==='getInfo')return {version:'1.0'};
   if(name==='checkPermissions'||name==='requestPermissions')return {display:'granted'};
   if(name==='getPending')return {notifications:read('pending')};
   if(name==='listChannels')return {channels:read('channels')};
   if(name==='createChannel'){write('channels',[...read('channels').filter(x=>x.id!==options.id),options]);return;}
   if(name==='cancel'){write('pending',read('pending').filter(n=>!options.notifications.some(c=>c.id===n.id)));return;}
   if(name==='schedule'){write('pending',[...read('pending').filter(n=>!options.notifications.some(c=>c.id===n.id)),...options.notifications]);return {notifications:options.notifications.map(({id})=>({id}))};}
  }
 };
}
const jobs=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('mock.native.pending')||'[]'));
try{
 for(const os of ['android','ios'])for(const method of ['fsrs:7','sm2:1','leitner:1']){
  root=resolve(previous);
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'fa-IR',serviceWorkers:'block'});
  try{
   await ctx.addInitScript(bridge,os);
   // Native assets are bundled; fail any external fetch in this mock.
   const external=[];
   await ctx.route('**/*',r=>{if(r.request().url().startsWith(url+'/'))return r.continue();external.push(r.request().url());return r.abort()});
   let p=await ctx.newPage(),errors=[];
   const setup=async()=>{p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(at);await p.goto(url);await p.getByRole('button',{name:'تنظیمات',exact:true}).waitFor();};
   const click=name=>p.getByRole('button',{name,exact:true}).click();
   const idle=()=>p.locator('#settings-form[aria-busy="false"]').waitFor();
   const radio=id=>p.locator('input[name=scheduler][value="'+id+'"]');
   await setup();
   await click('تنظیمات');
   await p.getByRole('radio',{name:'تاریک',exact:true}).check();
   if(method!=='fsrs:7'){
    p.once('dialog',d=>d.accept());
    await radio(method).check();await idle();
   }
   await p.locator('input[name=daily-limit][value="75"]').check();await idle();
   await p.getByLabel('یادآوری روزانه',{exact:true}).check();await idle();
   await p.locator('#reminder-time').fill('21:15');await idle();
   await p.getByLabel('یادآوری هوشمند مرور',{exact:true}).check();await idle();
   await click('بازگشت');await p.locator('.settings-page').waitFor({state:'hidden'});
   await click('واژه‌های من');await click('دسته‌ها');
   await p.locator('#category-name').fill('سفر');await click('افزودن');
   await p.locator('.category-row strong').getByText('سفر',{exact:true}).waitFor();
   await click('بازگشت');await p.locator('.category-filters').getByRole('button',{name:'سفر',exact:true}).click();
   for(const [term,meaning] of [['Ticket','بلیط'],['Train','قطار'],['Hotel','هتل']]){
    await click('افزودن واژه');await p.locator('#term').fill(term);await p.locator('#meaning').fill(meaning);
    await click('ذخیره واژه');await p.locator('#word-form').waitFor({state:'detached'});
   }
   await click('امروز');await click('شروع مرور');await click('نمایش پاسخ');
   await p.locator('[data-grade=good]').click();await p.getByRole('button',{name:'نمایش پاسخ',exact:true}).waitFor();
   await click('نمایش پاسخ');await p.locator('[data-grade=good]').waitFor();
   const gradeTimes=await p.locator('[data-grade] small').allTextContents();
   await click('توقف و ادامه بعداً');
   await p.waitForFunction(()=>JSON.parse(localStorage.getItem('mock.native.pending')||'[]').some(n=>n.id===77101)&&JSON.parse(localStorage.getItem('mock.native.pending')||'[]').some(n=>n.id>=77200&&n.id<77248));
   const before=await storage(p),beforeJobs=await jobs(p);
   assert.equal(before.active.data.library.words.length,3);
   assert.equal(before.active.data.library.engine.events.length,1);
   assert.equal(before.active.data.library.engine.schedulerId,method);
   assert.equal(before.active.data.library.engine.policy.newCardsPerDay,75);
   assert.ok(before.active.data.session.revealed);
   assert.ok(before.profile?.installationId);
   assert.equal(before.theme,'dark');
   assert.equal(before.active.data.library.settings.reminderTime,'21:15');
   assert.equal(before.active.data.library.settings.reminderEnabled,true);
   assert.equal(before.active.data.library.settings.reviewAlerts,true);
   // Swap the built app, close the old WebView mock, then open a fresh one.
   root=current;await p.close();p=await ctx.newPage();await setup();
   assert.equal(await p.locator('script[src]').first().getAttribute('src'),entry(newHtml));
   assert.deepEqual(await storage(p),before,'update must not rewrite persisted records');
   assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
   await click('تنظیمات');assert.ok(await radio(method).isChecked());
   assert.ok(await p.locator('input[name=daily-limit][value="75"]').isChecked());
   assert.ok(await p.getByLabel('یادآوری روزانه',{exact:true}).isChecked());
   assert.ok(await p.getByLabel('یادآوری هوشمند مرور',{exact:true}).isChecked());
   assert.equal(await p.locator('#reminder-time').inputValue(),'21:15');
   await click('بازگشت');
   await p.waitForFunction(()=>JSON.parse(localStorage.getItem('mock.native.pending')||'[]').filter(n=>n.id===77101&&n.extra?.notificationStyle==='silk-v1').length===1);
   await p.waitForFunction(()=>JSON.parse(localStorage.getItem('mock.native.pending')||'[]').some(n=>n.id>=77200&&n.id<77248&&n.extra?.notificationStyle==='silk-v1'));
   const afterJobs=await jobs(p);
   const times=a=>a.filter(n=>n.id>=77200&&n.id<77248).map(n=>n.schedule.at).sort();
   assert.deepEqual(times(afterJobs),times(beforeJobs));
   assert.equal(afterJobs.filter(n=>n.id===77101).length,1);
   assert.equal(afterJobs.find(n=>n.id===77101).schedule.on.hour,21);
   assert.equal(afterJobs.find(n=>n.id===77101).schedule.on.minute,15);
   assert.equal(await p.evaluate(()=>window.nativeCalls.filter(c=>c.name==='requestPermissions').length),0);
   await click('ادامه تمرین');await p.locator('[data-grade=good]').waitFor();
   assert.deepEqual(await p.locator('[data-grade] small').allTextContents(),gradeTimes);
   await p.locator('[data-grade=good]').click();await p.getByRole('button',{name:'نمایش پاسخ',exact:true}).waitFor();
   const after=await storage(p);
   assert.deepEqual(after.active.data.library.words,before.active.data.library.words);
   assert.deepEqual(after.active.data.library.membership,before.active.data.library.membership);
   assert.deepEqual(after.active.data.library.categories,before.active.data.library.categories);
   assert.deepEqual(after.active.data.library.engine.events.slice(0,1),before.active.data.library.engine.events);
   assert.equal(after.active.data.library.engine.events.length,2);
   assert.deepEqual(after.active.data.library.settings,before.active.data.library.settings);
   assert.deepEqual(after.profile,before.profile);
   // Unknown future/corrupt schema must fail closed instead of displaying an
   // apparently fresh library or replacing the active record with defaults.
   await p.evaluate(()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('lexora.local.v1',1);
    req.onerror=()=>reject(req.error);req.onsuccess=()=>{
     const db=req.result,tx=db.transaction('state','readwrite'),store=tx.objectStore('state'),active=store.get('active');
     active.onsuccess=()=>{const record=active.result;record.data.library.schemaVersion=999;store.put(record,'active')};
     tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>{db.close();reject(tx.error)};
    };
   }));
   const unknown=await storage(p);
   await p.reload();await p.getByRole('alert').waitFor();
   assert.equal(await p.getByRole('button',{name:'تنظیمات',exact:true}).count(),0);
   assert.deepEqual(await storage(p),unknown,'unrecognized schema must not be overwritten');
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   console.log(os,method,'previous -> current: settings, categories, history, resume, schedule, notification migration and installation marker passed');
  }finally{await ctx.close()}
 }
}finally{await browser.close();server.close()}
