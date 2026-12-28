import {validateLocal, type LocalData} from './domain.ts';
export const BACKUP_FORMAT='lexora-backup' as const;
export const MAX_BACKUP_BYTES=50*1024*1024;
/** Portable plain JSON, explicitly exported by the user. No credentials. */
export function serializeBackup(data:LocalData,at=new Date().toISOString()):string{
 return JSON.stringify({format:BACKUP_FORMAT,version:1,exportedAt:at,data},null,2);
}
export async function parseBackup(text:string,current:LocalData):Promise<LocalData>{
 if(new TextEncoder().encode(text).byteLength>MAX_BACKUP_BYTES)throw new Error('حجم فایل پشتیبان بیشتر از حد پشتیبانی‌شده است.');
 let raw:unknown;try{raw=JSON.parse(text)}catch{throw new Error('فایل JSON معتبر نیست.')}
 if(!raw||typeof raw!=='object')throw new Error('فرمت فایل پشتیبان معتبر نیست.');
 const wrapper=raw as {format?:unknown;version?:unknown;data?:unknown};
 if(wrapper.format!==BACKUP_FORMAT||wrapper.version!==1)throw new Error('نسخه فایل پشتیبان پشتیبانی نمی‌شود.');
 let next:LocalData;try{next=await validateLocal(wrapper.data)}catch{throw new Error('محتوا یا سابقه تمرین فایل پشتیبان معتبر نیست.')}
 // Reminder authorization and recurring schedule are local to the destination device.
 return {...next,library:{...next.library,settings:{...next.library.settings,
  reviewAlerts:current.library.settings.reviewAlerts,reminderEnabled:current.library.settings.reminderEnabled,reminderTime:current.library.settings.reminderTime}}};
}
