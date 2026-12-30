import {t,LocalizedError} from './i18n.ts';
import {Capacitor} from '@capacitor/core';
import {LocalNotifications} from '@capacitor/local-notifications';
import {notificationStyle,NOTIFICATION_STYLE} from './notification-style.ts';
const ID=77101;

// Serialize migration and user changes so an older reminder cannot overwrite a newer choice.
let job=Promise.resolve();
function serial(change:()=>Promise<void>){
 const result=job.then(change);
 job=result.catch(()=>{});
 return result;
}
async function setReminder(time:string){
 if(!Capacitor.isNativePlatform())throw new LocalizedError('reminders.nativeOnly');
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new LocalizedError('reminders.invalidTime');
 if((await LocalNotifications.checkPermissions()).display!=='granted')throw new LocalizedError('reminders.denied');
 const style=await notificationStyle('daily');
 const [hour,minute]=time.split(':').map(Number);
 // The native scheduler replaces an existing request with the same ID.
 await LocalNotifications.schedule({notifications:[{id:ID,...style,
  extra:{...style.extra,reminderTime:time},schedule:{on:{hour,minute},repeats:true,allowWhileIdle:true},
  isExactNotification:false,autoCancel:true}]});
}
export function scheduleReminder(time:string){return serial(()=>setReminder(time))}
export function cancelReminder(){return serial(async()=>{if(Capacitor.isNativePlatform())await LocalNotifications.cancel({notifications:[{id:ID}]})})}

// Only users who already opted in are migrated. Never prompt for permission at launch.
export function reconcileDailyReminder(enabled:boolean,time:string){return serial(async()=>{
 if(!enabled||!Capacitor.isNativePlatform()||!Capacitor.isPluginAvailable('LocalNotifications'))return;
 if((await LocalNotifications.checkPermissions()).display!=='granted')return;
 const old=(await LocalNotifications.getPending()).notifications.find(n=>n.id===ID);
 if(old?.extra?.notificationStyle===NOTIFICATION_STYLE&&old.extra.reminderTime===time)return;
 await setReminder(time);
})}
