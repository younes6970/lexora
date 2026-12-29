import {t,LocalizedError} from './i18n.ts';
import {Capacitor} from '@capacitor/core';
import {LocalNotifications} from '@capacitor/local-notifications';
const ID=77101;
export async function scheduleReminder(time:string):Promise<void>{
 if(!Capacitor.isNativePlatform())throw new LocalizedError('reminders.nativeOnly');
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new LocalizedError('reminders.invalidTime');
 let permission=await LocalNotifications.checkPermissions();
 if(permission.display!=='granted')permission=await LocalNotifications.requestPermissions();
 if(permission.display!=='granted')throw new LocalizedError('reminders.denied');
 const [hour,minute]=time.split(':').map(Number);
 await LocalNotifications.cancel({notifications:[{id:ID}]});
 try{await LocalNotifications.schedule({notifications:[{id:ID,sound:Capacitor.getPlatform()==='ios'?'default':undefined,title:'Lexora',body:t('reminders.body'),schedule:{on:{hour,minute},repeats:true,allowWhileIdle:true},isExactNotification:false,autoCancel:true}]})}
 catch(error){await LocalNotifications.cancel({notifications:[{id:ID}]});throw error}
}
export async function cancelReminder(){if(Capacitor.isNativePlatform())await LocalNotifications.cancel({notifications:[{id:ID}]})}
