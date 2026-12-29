import {t,LocalizedError} from './i18n.ts';
import {Capacitor} from '@capacitor/core';
import {Filesystem,Directory,Encoding} from '@capacitor/filesystem';
import {Share} from '@capacitor/share';
import {serializeBackup,parseBackup,MAX_BACKUP_BYTES} from './backup-format.ts';
import type {LocalData} from './domain.ts';

export async function exportBackup(data:LocalData):Promise<void>{
 const payload=serializeBackup(data);const filename='lexora-backup.json';
 if(Capacitor.isNativePlatform()){
  const available=await Share.canShare();if(!available.value)throw new LocalizedError('backup.shareUnavailable');
  // The cache file is replaced on each explicit export. The OS sheet lets the user decide where it goes.
  const result=await Filesystem.writeFile({path:filename,data:payload,directory:Directory.Cache,encoding:Encoding.UTF8});
  await Share.share({title:t('backup.shareTitle'),files:[result.uri],dialogTitle:t('backup.shareDialog')});
 }else{
  const blob=new Blob([payload],{type:'application/json'}),url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30_000);
 }
}
export async function importBackupFile(file:File,current:LocalData):Promise<LocalData>{
 if(file.size>MAX_BACKUP_BYTES)throw new LocalizedError('backup.tooLarge');
 return parseBackup(await file.text(),current);
}
