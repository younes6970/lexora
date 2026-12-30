import {chromium} from 'playwright';
import {snapshot} from './local-fixture.mjs';
import {BRAND_NAME,BRAND_TAGLINE} from '../src/brand.ts';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
// Serve two real builds from the same origin, with a temporary Chromium profile.
let root=process.env.LEXORA_PREVIOUS_DIST;
if(!root)throw new Error('Set LEXORA_PREVIOUS_DIST to the previous production build directory');
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(!/^\/[\w./-]*$/.test(path)||path.includes('..'))return res.writeHead(400).end();
 try{
 const file=path==='/'?'/index.html':path;
 const body=await readFile(root+file);
 const mime={js:'application/javascript',css:'text/css',html:'text/html',webmanifest:'application/manifest+json',png:'image/png',woff2:'font/woff2',svg:'image/svg+xml'};
 res.writeHead(200,{'Content-Type':mime[file.split('.').pop()]||'application/octet-stream','Cache-Control':'no-store'}).end(body);
 }catch{res.writeHead(404).end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const ctx=await chromium.launchPersistentContext('',{executablePath:process.env.LEXORA_BROWSER_PATH,viewport:{width:390,height:844},args:['--app='+url]});
try{

 let p=ctx.pages()[0]||await ctx.newPage();p.setDefaultTimeout(7500);
 const cdp=await ctx.newCDPSession(p);

 await p.goto(url);
 await p.getByText(/^(?:شروع با ۳ واژه نمونه|واژه‌های نمونه)$/).click();
 await p.locator('.hero button:enabled').waitFor();
 await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
 await p.reload();await p.waitForFunction(()=>navigator.serviceWorker.controller);
 console.log('standalone media:',await p.evaluate(()=>matchMedia('(display-mode: standalone)').matches),'installability:',await cdp.send('Page.getInstallabilityErrors'));
 assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors,[]);
 // Establish real review history before updating, rather than only testing an empty database.
 await p.getByRole('button',{name:'شروع مرور',exact:true}).click();
 await p.getByRole('button',{name:'نمایش پاسخ',exact:true}).click();
 await p.locator('[data-grade=good]').click();
 await p.locator('.review-heading small').getByText(/۲/).waitFor();
 await p.locator('.review-head button').first().click();
 await p.locator('.hero button:enabled').waitFor();
 // Previous versions with the appearance picker must carry its saved choice across the update.
 await p.getByRole('button',{name:'تنظیمات',exact:true}).click();
 const canSetTheme=await p.getByRole('radio',{name:'تاریک',exact:true}).count()>0;
 if(canSetTheme){
  await p.getByRole('radio',{name:'تاریک',exact:true}).check();
  const save=p.getByRole('button',{name:'ذخیره تنظیمات',exact:true});
  if(await save.count())await save.click();else await p.locator('.settings-page header button').first().click();
 }else await p.locator('.settings-page header button').first().click();
 await p.locator('.settings-page').waitFor({state:'hidden'});
 const storedBefore=(await snapshot(p)).data;
 const before=await p.evaluate(()=>caches.keys());
 root='dist';
 const activated=ctx.waitForEvent('serviceworker',{timeout:10000});
 await p.evaluate(async()=>{const reg=await navigator.serviceWorker.ready;await reg.update()});
 const worker=await activated;
 const keep=await ctx.newPage();await p.close();p=keep;p.setDefaultTimeout(10000);
 const failures=[];
 p.on("requestfailed",r=>console.log("request failure",r.url(),r.failure()));
 p.on('response',r=>{if(r.status()>=400)failures.push(r.url())});
 await p.goto(url);
 await p.locator('.hero button:enabled').waitFor();
 await worker.evaluate(async()=>{
  const reg=self.registration;
  const sw=reg.installing||reg.waiting||reg.active;
  if(sw.state!=='activated')await new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(Error('Update activation timed out: '+sw.state+' active '+reg.active?.state+' waiting '+reg.waiting?.state+' installing '+reg.installing?.state)),10000);
   sw.addEventListener('statechange',()=>{if(sw.state==='activated'){clearTimeout(timeout);resolve()}});
  });
 });
 const after=await p.evaluate(()=>caches.keys());
 assert.ok(after.length<=2&&after.some(key=>!before.includes(key)));
 assert.deepEqual(failures,[]);
 await p.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated');await ctx.setOffline(true);
 await p.goto(url+'?reopen=offline',{timeout:10000,waitUntil:'domcontentloaded'});
 await p.locator('header .brand img:visible').waitFor();
 assert.equal(await p.locator('header .brand').getAttribute('aria-label'),BRAND_NAME);
 assert.equal(await p.locator('header .brand img:visible').getAttribute('src'),'/brand/wordmark-'+(canSetTheme?'dark':'light')+'.svg');
 assert.ok(await p.locator('header .brand img:visible').evaluate(img=>img.complete&&img.naturalWidth>0));
 assert.ok((await p.title()).startsWith(BRAND_NAME));
 assert.equal(await p.locator('html').getAttribute('data-theme'),canSetTheme?'dark':'light');
 assert.equal(await p.locator('html').evaluate(e=>getComputedStyle(e).getPropertyValue('--color-primary').trim().toUpperCase()),canSetTheme?'#A6B1FF':'#4054D6');
 assert.deepEqual((await snapshot(p)).data,storedBefore);
 await p.getByRole('button',{name:'تنظیمات',exact:true}).click();
 assert.equal(await p.locator('.brand-tagline').innerText(),BRAND_TAGLINE);
 await p.locator('.settings-page header button').first().click();
 await p.locator('.hero button:enabled').click();await p.locator('.flash').waitFor();
 const script=await p.locator('script[src]').first().getAttribute('src');
 assert.ok((await readFile('dist/index.html','utf8')).includes(script));
 console.log('cache replacement and offline study',before,after);
}finally{await ctx.close();server.close()}
