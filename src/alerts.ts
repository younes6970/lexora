import {Capacitor} from '@capacitor/core';
import {LocalNotifications as local} from '@capacitor/local-notifications';

const native=Capacitor.isNativePlatform();
const channelId='reviews',base=77200;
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

async function syncPush(times:number[],enabled:boolean){
 const reg=await registration();
 if(!reg?.active||!reg.pushManager)return false;
 let subscription=await reg.pushManager.getSubscription();
 if(!enabled&&!subscription)return true;
 if(!subscription){
  const res=await fetch('/push/key',{signal:AbortSignal.timeout(6000)});
  if(!res.ok)return false;
  const key=await res.text();
  if(!/^[\w-]{87}$/.test(key))return false;
  subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 }
 const result=await fetch('/push/schedule',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({subscription,times}),signal:AbortSignal.timeout(6000)});
 if(!enabled&&subscription)await subscription.unsubscribe();
 return result.status===204;
}

let pending=Promise.resolve();
export function watchAlerts(enabled:boolean,times:number[],notify:(s:string)=>void,refresh:()=>void){
 let stopped=false,timer:number|undefined;
 const future=enabled?times:[];
 function arm(){
  if(stopped||!future.length)return;
  const due=future[0]!;
  timer=window.setTimeout(()=>{
   if(Date.now()<due){arm();return}
   void display(body).catch(()=>notify(denied));
   notify(body);
   refresh();
   while(future.length&&future[0]!<=Date.now())future.shift();
   arm();
  },Math.min(2147483647,Math.max(0,due-Date.now())));
 }
 pending=pending.then(async()=>{
  if(stopped)return;
  if(native){
   const {notifications}=await local.getPending();
   const old=notifications.filter(n=>n.id>=base&&n.id<base+48);
   if(old.length)await local.cancel({notifications:old});
   const next=future.filter(t=>t>Date.now()).map((t,i)=>({id:base+i,title:'Lexora',body,sound,channelId,
    schedule:{at:new Date(t),allowWhileIdle:true},isExactNotification:false,autoCancel:true}));
   if(next.length)await local.schedule({notifications:next});
   return;
  }
  if(enabled&&(!('Notification' in window)||Notification.permission!=='granted')){notify(denied);return}
  if(!await syncPush(future,enabled).catch(()=>false)&&!stopped){
   notify(enabled?'برای اعلان مرور، برنامه را باز نگه دار. ارسال پس‌زمینه در دسترس نیست.':'لغو اعلان سرور تأیید نشد. اتصال را بررسی کن.');
   arm();
  }
 }).catch(()=>notify('زمان‌بندی اعلان انجام نشد. مجوز اعلان را بررسی کن.'));
 return ()=>{stopped=true;clearTimeout(timer)};
}
