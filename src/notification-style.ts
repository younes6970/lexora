import {Capacitor} from '@capacitor/core';
import {LocalNotifications,type Channel,type LocalNotificationSchema} from '@capacitor/local-notifications';
import {BRAND_NAME} from './brand.ts';
import {t} from './i18n.ts';

export const NOTIFICATION_SOUND='lexeno_silk.wav';
export const NOTIFICATION_STYLE='silk-v1';
export const NOTIFICATION_ICON='ic_lexeno_notification';
export type NativeNotificationKind='review'|'daily';
const channels={
 review:{id:'lexeno_reviews_silk_v1',legacy:'reviews',name:'alerts.channel',importance:5,vibration:true},
 daily:{id:'lexeno_daily_silk_v1',legacy:'default',name:'reminders.channel',importance:3,vibration:false},
} as const;

// Android channel sound is immutable. New IDs are stable, and existing user-muted,
// blocked or explicitly customized legacy channels are not bypassed by upgrading.
export function planAndroidChannel(kind:NativeNotificationKind,existing:readonly Channel[]):{id:string;create?:Channel}{
 const spec=channels[kind];
 if(existing.some(c=>c.id===spec.id))return {id:spec.id};
 const old=existing.find(c=>c.id===spec.legacy);
 if(old){
  const defaultSound=String(old.sound??'')==='content://settings/system/notification_sound';
  if((old.importance??3)<3||!defaultSound)return {id:old.id};
 }
 return {id:spec.id,create:{id:spec.id,name:t(spec.name),sound:NOTIFICATION_SOUND,
  importance:old?.importance??spec.importance,vibration:old?.vibration??spec.vibration,
  visibility:old?.visibility??0}};
}
export async function notificationStyle(kind:NativeNotificationKind):Promise<Pick<LocalNotificationSchema,'title'|'body'|'channelId'|'sound'|'smallIcon'|'iconColor'|'threadIdentifier'|'extra'>>{
 const base={title:BRAND_NAME,body:t(kind==='review'?'alerts.reviewBody':'reminders.body'),
  extra:{notificationStyle:NOTIFICATION_STYLE}};
 if(Capacitor.getPlatform()==='ios')return {...base,sound:NOTIFICATION_SOUND,threadIdentifier:'lexeno-'+kind};
 const {id,create}=planAndroidChannel(kind,(await LocalNotifications.listChannels()).channels);
 if(create)await LocalNotifications.createChannel(create);
 // The system owns the notification layout/background; tint only the supported icon.
 const color=getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim();
 return {...base,channelId:id,smallIcon:NOTIFICATION_ICON,...(/^#[0-9a-f]{6}$/i.test(color)?{iconColor:color}:{})};
}
