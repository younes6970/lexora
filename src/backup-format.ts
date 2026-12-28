import {withDeviceSettings,validateLocal, type LocalData} from './domain.ts';
export const BACKUP_FORMAT='lexora-backup' as const;
export const MAX_BACKUP_BYTES=50*1024*1024;
/** Portable plain JSON, explicitly exported by the user. No credentials. */
export function serializeBackup(data:LocalData,at=new Date().toISOString()):string{
 return JSON.stringify({format:BACKUP_FORMAT,version:3,exportedAt:at,data},null,2);
}
export async function parseBackup(text:string,current:LocalData):Promise<LocalData>{
 if(new TextEncoder().encode(text).byteLength>MAX_BACKUP_BYTES)throw new Error('حجم فایل پشتیبان بیشتر از حد پشتیبانی‌شده است.');
 let raw:unknown;try{raw=JSON.parse(text)}catch{throw new Error('فایل JSON معتبر نیست.')}
 if(!raw||typeof raw!=='object')throw new Error('فرمت فایل پشتیبان معتبر نیست.');
 const wrapper=raw as {format?:unknown;version?:unknown;data?:unknown};
 if(wrapper.format!==BACKUP_FORMAT||(wrapper.version!==1&&wrapper.version!==2&&wrapper.version!==3))throw new Error('نسخه فایل پشتیبان پشتیبانی نمی‌شود.');
 const payload=wrapper.data;
 if(!payload||typeof payload!=='object')throw new Error('محتوای پشتیبان معتبر نیست.');
 const library='library' in payload?payload.library:wrapper.version===1&&'cloud' in payload?payload.cloud:null;
 if(!library||typeof library!=='object'||!('schemaVersion' in library)||library.schemaVersion!==wrapper.version)
  throw new Error('نسخه فایل پشتیبان معتبر نیست.');
 let next:LocalData;try{next=await validateLocal(wrapper.data)}catch{throw new Error('محتوا یا سابقه تمرین فایل پشتیبان معتبر نیست.')}
 // Reminder authorization and recurring schedule are local to the destination device.
 return withDeviceSettings(next,current);
}
