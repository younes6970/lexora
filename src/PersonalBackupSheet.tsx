import {useRef,useState,type FormEvent} from 'react';
import {Sheet} from './Sheet.tsx';
import {t,formatNumber,uiMessage,LocalizedError} from './i18n.ts';
import {exportBackup,importBackupFile} from './backup.ts';
import {validNewBackupPassword,type PersonalBackup} from './personal-backup.ts';
import {getSavedTheme,normalizeTheme,type Theme} from './theme.ts';
import {loadBackup} from './storage.ts';
import {validateLocal,withDeviceSettings,type LocalData} from './domain.ts';

export type BackupMode='export'|'import'|'previous';
export function PersonalBackupSheet({mode,data,onClose,onRestore,onBusy,onDone}:{mode:BackupMode;data:LocalData;onClose:()=>void;onRestore:(next:LocalData,theme:Theme)=>Promise<void>;onBusy:(busy:boolean)=>void;onDone:(message:string)=>void}){
 const [password,setPassword]=useState(''),[repeat,setRepeat]=useState(''),[file,setFile]=useState<File|null>(null),[preview,setPreview]=useState<PersonalBackup|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const locked=useRef(false);
 const title=t(mode==='export'?'backup.export':mode==='import'?'backup.import':'backup.restorePrevious');
 function close(){if(!locked.current)onClose()}
 async function submit(e:FormEvent){
  e.preventDefault();if(locked.current)return;
  setError('');
  if(mode==='export'&&!validNewBackupPassword(password)){setError(t('backup.passwordInvalid'));return}
  if(mode==='export'&&password!==repeat){setError(t('backup.passwordMismatch'));return}
  if(mode==='import'&&!preview&&!file){setError(t('backup.fileRequired'));return}
  locked.current=true;setBusy(true);onBusy(true);
  try{
   if(mode==='export'){
    if(!await exportBackup(data,getSavedTheme(),password))return;
    setPassword('');setRepeat('');onDone(t('backup.created'));
   }else if(preview){
    await onRestore(preview.data,preview.theme);onDone(t(mode==='previous'?'backup.previousRestored':'backup.restoreSuccess'));
   }else if(mode==='import'){
    const next=await importBackupFile(file!,password,data);
    setPreview(next);setPassword('');setFile(null);
   }else{
    const previous=await loadBackup();
    if(!previous)throw new LocalizedError('backup.noPrevious');
    setPreview({data:withDeviceSettings(await validateLocal(previous.data),data),theme:previous.backupTheme===undefined?getSavedTheme():normalizeTheme(previous.backupTheme),createdAt:''});
   }
  }catch(e){setError(uiMessage(e,mode==='export'?'backup.exportFailed':'backup.restoreFailed'))}
  finally{locked.current=false;setBusy(false);onBusy(false)}
 }
 return <Sheet title={title} busy={busy} onClose={close} footer={<button type="submit" form="personal-backup-form" className={preview?'primary backup-replace':'primary'} disabled={busy||mode==='export'&&(!password||!repeat)||mode==='import'&&!preview&&(!file||!password)}>{busy?t('backup.working'):preview?t('backup.replace'):mode==='export'?t('backup.export'):t('backup.checkFile')}</button>}>
  <form id="personal-backup-form" className="personal-backup-form" onSubmit={submit}>
   {mode==='export'?<>
    <p>{t('backup.description')}</p>
    <label htmlFor="backup-password">{t('backup.password')}</label><input disabled={busy} id="backup-password" type="password" autoComplete="new-password" dir="auto" maxLength={256} value={password} onChange={e=>setPassword(e.target.value)}/>
    <label htmlFor="backup-repeat">{t('backup.passwordConfirm')}</label><input disabled={busy} id="backup-repeat" type="password" autoComplete="new-password" dir="auto" maxLength={256} value={repeat} onChange={e=>setRepeat(e.target.value)}/>
    <p className="thin">{t('backup.passwordHint')}</p>
   </>:<>
    <p>{t('backup.restoreNotice')}</p>
    <p className="thin">{t('backup.destinationAlerts')}</p>
    {preview?<div className="backup-preview" role="status"><strong>{t('backup.readyToRestore',{count:formatNumber(preview.data.library.words.length)})}</strong>
     {mode==='import'&&<button type="button" className="quiet" disabled={busy} onClick={()=>{setPreview(null);setError('')}}>{t('backup.cancelFile')}</button>}
    </div>:mode==='import'?<>
     <label htmlFor="backup-file">{t('backup.fileLabel')}</label>
     <input disabled={busy} id="backup-file" type="file" onChange={e=>setFile(e.target.files?.[0]??null)}/>
     <label htmlFor="backup-password">{t('backup.password')}</label>
     <input disabled={busy} id="backup-password" type="password" autoComplete="off" dir="auto" maxLength={256} value={password} onChange={e=>setPassword(e.target.value)}/>
    </>:<p className="thin">{t('backup.previousNotice')}</p>}
   </>}
   {error&&<p className="error" role="alert">{error}</p>}
  </form>
 </Sheet>;
}
