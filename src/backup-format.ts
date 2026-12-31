import {LocalizedError} from './i18n.ts';
import {withDeviceSettings,validateLocal, type LocalData} from './domain.ts';
// Stable wire-format marker for legacy backups and readers.
export const BACKUP_FORMAT='lexora-backup' as const;
export const MAX_BACKUP_BYTES=50*1024*1024;
/** Legacy internal serializer for compatibility fixtures and migration tests; never a public plaintext export. */
export function serializeBackup(data:LocalData,at=new Date().toISOString()):string{
 return JSON.stringify({format:BACKUP_FORMAT,version:3,exportedAt:at,data},null,2);
}
export async function parseBackup(text:string,current:LocalData):Promise<LocalData>{
 if(new TextEncoder().encode(text).byteLength>MAX_BACKUP_BYTES)throw new LocalizedError('backup.tooLarge');
 let raw:unknown;try{raw=JSON.parse(text)}catch{throw new LocalizedError('backup.invalidJson')}
 if(!raw||typeof raw!=='object')throw new LocalizedError('backup.invalidFormat');
 const wrapper=raw as {format?:unknown;version?:unknown;data?:unknown};
 if(wrapper.format!==BACKUP_FORMAT||(wrapper.version!==1&&wrapper.version!==2&&wrapper.version!==3))throw new LocalizedError('backup.unsupportedVersion');
 const payload=wrapper.data;
 if(!payload||typeof payload!=='object')throw new LocalizedError('backup.invalidContent');
 const library='library' in payload?payload.library:wrapper.version===1&&'cloud' in payload?payload.cloud:null;
 if(!library||typeof library!=='object'||!('schemaVersion' in library)||library.schemaVersion!==wrapper.version)
  throw new LocalizedError('backup.invalidVersion');
 let next:LocalData;try{next=await validateLocal(wrapper.data)}catch{throw new LocalizedError('backup.invalidHistory')}
 // Reminder authorization and recurring schedule are local to the destination device.
 return withDeviceSettings(next,current);
}
