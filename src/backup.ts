import {LocalizedError} from './i18n.ts';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {Filesystem,Directory} from '@capacitor/filesystem';
import {encryptPersonalBackup,decryptPersonalBackup,MAX_PERSONAL_BACKUP_BYTES} from './personal-backup.ts';
import type {LocalData} from './domain.ts';
import type {Theme} from './theme.ts';

const filename='Lexeno-backup.lexeno';
const nativeBackup=registerPlugin<{save:()=>Promise<{saved:boolean}>}>('LexenoBackup');
function base64(bytes:Uint8Array){
 const chunks:string[]=[];
 for(let offset=0;offset<bytes.length;offset+=0x6000)chunks.push(btoa(String.fromCharCode(...bytes.subarray(offset,offset+0x6000))));
 return chunks.join('');
}
export async function exportBackup(data:LocalData,theme:Theme,password:string):Promise<boolean>{
 const native=Capacitor.isNativePlatform();
 if(native&&!Capacitor.isPluginAvailable('LexenoBackup'))throw new LocalizedError('backup.shareUnavailable');
 const payload=await encryptPersonalBackup(data,theme,password,native);
 if(native){
  // Only ciphertext enters the cache and OS file chooser. Never write plaintext.
  await Filesystem.writeFile({path:filename,data:base64(payload),directory:Directory.Cache});
  try{return (await nativeBackup.save()).saved}
  finally{await Filesystem.deleteFile({path:filename,directory:Directory.Cache}).catch(()=>{/* Ciphertext only; the next export overwrites it. */})}
 }else{
  const blob=new Blob([payload],{type:'application/octet-stream'}),url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30_000);return true;
 }
}
export async function importBackupFile(file:File,password:string,current:LocalData){
 if(file.size>MAX_PERSONAL_BACKUP_BYTES)throw new LocalizedError('backup.tooLarge');
 // File chooser accepts arbitrary providers; the authenticated format, not the filename, decides.
 return decryptPersonalBackup(new Uint8Array(await file.arrayBuffer()),password,current,Capacitor.isNativePlatform());
}
