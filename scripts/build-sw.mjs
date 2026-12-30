import {readdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
async function walk(dir){const entries=await readdir(dir,{withFileTypes:true});return (await Promise.all(entries.map(e=>e.isDirectory()?walk(path.join(dir,e.name)):path.join(dir,e.name)))).flat()}
const files=(await walk('dist')).filter(p=>!p.endsWith('/sw.js')).sort();
const hash=createHash('sha256');for(const file of files)hash.update(await readFile(file));
const urls=files.map(f=>'/'+path.relative('dist',f).replaceAll(path.sep,'/'));
// Keep the old cache namespace so installed PWAs can update and clean up correctly.
await writeFile('dist/sw.js',`const CACHE='lexora-${hash.digest('hex').slice(0,16)}',URLS=${JSON.stringify(urls)};
self.addEventListener('install',event=>event.waitUntil(Promise.all([
 self.skipWaiting(),
 caches.open(CACHE).then(cache=>cache.addAll(URLS)),
])));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 // A document already open during activation can still request its hashed chunks.
 const old=(await caches.keys()).filter(key=>/^lexora-[a-f0-9]{16}$/.test(key)&&key!==CACHE);
 await self.clients.claim();
 await Promise.all(old.slice(0,-1).map(key=>caches.delete(key)));
})()));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin)return;
 const path=request.mode==='navigate'?'/index.html':url.pathname;
 if(URLS.includes(path)){
  event.respondWith(caches.match(path,{cacheName:CACHE}).then(hit=>hit||fetch(request)));
 }else if(path.startsWith('/assets/')||['/fonts/noto-arabic-regular.woff','/fonts/noto-arabic-bold.woff'].includes(path)){
  // An older open document may still use the former public font URLs during
  // activation. Only serve those specific legacy files from the retained cache.
  event.respondWith((async()=>{
   for(const key of await caches.keys()){
    if(key===CACHE||!/^lexora-[a-f0-9]{16}$/.test(key))continue;
    const hit=await caches.match(path,{cacheName:key});
    if(hit)return hit;
   }
   return fetch(request);
  })());
 }
});
`);
const locale=JSON.parse(await readFile('src/locales/fa.json','utf8'));
const alerts=(await readFile('scripts/alerts-sw.js','utf8')).replace('__LEXORA_REVIEW_BODY__',()=>JSON.stringify(locale.messages['alerts.reviewBody']));
await writeFile('dist/sw.js',alerts,{flag:'a'});
