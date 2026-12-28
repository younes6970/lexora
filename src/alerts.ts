import {Capacitor} from '@capacitor/core';
import {LocalNotifications as local} from '@capacitor/local-notifications';

import {replaceNativeReviews,reviewBase as base,upcoming} from './review-alerts.ts';

const native=Capacitor.isNativePlatform();
const channelId='reviews';
const sound=Capacitor.getPlatform()==='ios'?'default':undefined;
const body='وقت مرور کارت‌هاست.';
const denied='اجازهٔ اعلان داده نشد. در تنظیمات برنامه یا سایت، اعلان‌ها را مجاز کن.';
const unsupported='اعلان در دسترس نیست. از HTTPS و در آیفون از نسخهٔ نصب‌شده روی صفحهٔ اصلی استفاده کن.';

export async function prepareAlerts(){
 if(native){
  if((await local.requestPermissions()).display!=='granted')throw Error(denied);
  if(Capacitor.getPlatform()==='android')
   await local.createChannel({id:channelId,name:'مرور کارت‌ها',importance:5,vibration:true});
 }else{
  if(!isSecureContext||!('Notification' in window))throw Error(unsupported);
  if(await Notification.requestPermission()!=='granted')throw Error(denied);
 }
}
async function registration(){
 return navigator.serviceWorker?.getRegistration();
}
async function display(message:string){
 const options={body:message,icon:'/icon-192.png',tag:'review',silent:false,renotify:true};
 const reg=await registration();
 if(reg?.active)await reg.showNotification('Lexora',options);
 else new Notification('Lexora',options);
}
export async function testAlert(){
 await prepareAlerts();
 if(native)await local.schedule({notifications:[{id:base-1,title:'Lexora',body:'آزمایش اعلان مرور',sound,channelId}]});
 else await display('آزمایش اعلان مرور');
}

async function syncPush(times:readonly number[],enabled:boolean,stopped:()=>boolean){
 const reg=await registration();
 if(!reg?.active||!reg.pushManager)return false;
 let subscription=await reg.pushManager.getSubscription();
 if(!subscription&&(!enabled||!times.length))return true;
 if(stopped()||navigator.onLine===false)return false;
 if(!subscription){
  const res=await fetch('/push/key',{signal:AbortSignal.timeout(6000)});
  if(stopped()||!res.ok)return false;
  const key=await res.text();
  if(!/^[\w-]{87}$/.test(key))return false;
  subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 }
 if(stopped())return false;
 const result=await fetch('/push/schedule',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({subscription,times:upcoming(times,Date.now())}),signal:AbortSignal.timeout(6000)});
 if(result.status===204&&!enabled&&!stopped())await subscription.unsubscribe();
 return result.status===204;
}

// Serialize replacements: an older in-flight write must finish before the newest one.
let pending=Promise.resolve();
export function watchAlerts(enabled:boolean,times:readonly number[],notify:(s:string)=>void,refresh:()=>void){
 let stopped=false,timer:number|undefined,retry:number|undefined;
 const future=enabled?upcoming(times,Date.now()):[];
 const obsolete=()=>stopped;
 function arm(){
  if(stopped||!future.length||timer!==undefined)return;
  const due=future[0]!;
  timer=window.setTimeout(()=>{
   timer=undefined;
   if(stopped)return;
   if(Date.now()<due){arm();return}
   void display(body).catch(()=>{if(!stopped)notify(denied)});
   notify(body);
   refresh();
   while(future.length&&future[0]!<=Date.now())future.shift();
   arm();
  },Math.min(2147483647,Math.max(0,due-Date.now())));
 }
 async function sync(){
  if(stopped)return;
  if(native){
   await replaceNativeReviews({
    pending:async()=>(await local.getPending()).notifications,
    cancel:notifications=>local.cancel({notifications}),
    schedule:async entries=>{
     await local.schedule({notifications:entries.map(({id,at})=>({id,title:'Lexora',body,sound,channelId,
      schedule:{at,allowWhileIdle:true},isExactNotification:false,autoCancel:true}))});
    },
   },future,obsolete);
   return;
  }
  if(enabled&&(!('Notification' in window)||Notification.permission!=='granted')){notify(denied);return}
  const ok=await syncPush(future,enabled,obsolete).catch(()=>false);
  if(stopped)return;
  clearTimeout(retry);
  if(ok){clearTimeout(timer);timer=undefined;return}
  arm();
  if(!warned){
   notify(enabled?'زمان‌های جدید روی سرور تأیید نشدند. برای اعلان مرور برنامه را باز نگه دار.':'لغو اعلان سرور تأیید نشد. اتصال را بررسی کن.');
   warned=true;
  }
  if(navigator.onLine!==false&&navigator.serviceWorker)retry=window.setTimeout(enqueue,delay);
  delay=Math.min(delay*2,300_000);
 }
 let warned=false,delay=30_000;
 function enqueue(){
  clearTimeout(retry);
  pending=pending.then(sync).catch(()=>{if(!stopped)notify('زمان‌بندی اعلان انجام نشد. مجوز اعلان را بررسی کن.')});
 }
 if(!native){window.addEventListener('online',enqueue);window.addEventListener('offline',enqueue)}
 enqueue();
 return ()=>{
  stopped=true;clearTimeout(timer);clearTimeout(retry);
  if(!native){window.removeEventListener('online',enqueue);window.removeEventListener('offline',enqueue)}
 };
}
