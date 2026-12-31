import {newLocal,type LocalData} from './domain.ts';
import type {Theme} from './theme.ts';
export type RecordData={revision:number;data:LocalData;backupTheme?:Theme};
// Legacy on-disk database name: keep it across the Lexeno rebrand.
const DB='lexora.local.v1', STORE='state', ACTIVE='active',BACKUP='backup';
let connection:Promise<IDBDatabase>|undefined;
function open():Promise<IDBDatabase>{return connection??=(new Promise((resolve,reject)=>{
 const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE)};
 req.onsuccess=()=>{req.result.onversionchange=()=>{req.result.close();connection=undefined};resolve(req.result)};
 req.onerror=()=>{connection=undefined;reject(req.error)};
}));}
async function readKey(key:string):Promise<RecordData|undefined>{const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readonly'),req=tx.objectStore(STORE).get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
export async function loadLocal():Promise<RecordData>{return (await readKey(ACTIVE))??{revision:0,data:newLocal()}}
export async function loadBackup():Promise<RecordData|undefined>{return readKey(BACKUP)}
export class LocalConflict extends Error{constructor(){super('Local state changed in another tab. Reload before continuing.');this.name='LocalConflict'}}
export async function saveLocal(expectedRevision:number,data:LocalData,backupCurrent=false,backupTheme?:Theme):Promise<RecordData>{
 const db=await open();return new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),req=store.get(ACTIVE);
  let result:RecordData|undefined,problem:unknown;
  req.onsuccess=()=>{const current=req.result as RecordData|undefined;
   if((current?.revision??0)!==expectedRevision){problem=new LocalConflict();tx.abort();return}
   try{
    result={revision:expectedRevision+1,data:structuredClone(data)};
    if(backupCurrent&&current)store.put(backupTheme?{...current,backupTheme}:current,BACKUP);
    store.put(result,ACTIVE);
   }catch(error){problem=error;tx.abort()}
  };
  tx.oncomplete=()=>resolve(result!);tx.onabort=()=>reject(problem??tx.error??new Error('Storage write aborted'));tx.onerror=event=>{problem??=(event.target as IDBRequest).error??tx.error};
 });
}

/** Local installation evidence only; never included in personal backup payloads. */
export type LaunchProfile=Readonly<{schemaVersion:1;installationId:string;firstSeenRelease:string}>;
const LAUNCH_PROFILE='launchProfile';
const UUID_V4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isLaunchProfile(value:unknown):value is LaunchProfile{
 if(typeof value!=='object'||value===null)return false;
 const profile=value as Partial<LaunchProfile>;
 return profile.schemaVersion===1&&typeof profile.installationId==='string'&&UUID_V4.test(profile.installationId)
  &&typeof profile.firstSeenRelease==='string'&&profile.firstSeenRelease.trim().length>0;
}
function installationId():string{
 // getRandomValues also works on local development origins without randomUUID.
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 bytes[6]=(bytes[6]!&0x0f)|0x40;bytes[8]=(bytes[8]!&0x3f)|0x80;
 const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
/** The first release observed by this marker, not a verified installation date or entitlement. */
export async function ensureLaunchProfile(release:string):Promise<LaunchProfile>{
 if(!release.trim())throw new Error('Missing launch release');
 const db=await open();
 return new Promise((resolve,reject)=>{
  // Read and create within one transaction to avoid two IDs on concurrent startup.
  const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),req=store.get(LAUNCH_PROFILE);
  let profile:LaunchProfile|undefined,problem:unknown;
  req.onsuccess=()=>{
   try{
    const existing:unknown=req.result;
    if(existing!==undefined){
     if(!isLaunchProfile(existing))throw new Error('Unsupported or invalid launch profile');
     profile=existing;return;
    }
    profile={schemaVersion:1,installationId:installationId(),firstSeenRelease:release};
    store.add(profile,LAUNCH_PROFILE);
   }catch(error){problem=error;tx.abort()}
  };
  tx.oncomplete=()=>resolve(profile!);
  tx.onabort=()=>reject(problem??tx.error??new Error('Launch profile write aborted'));
  tx.onerror=()=>reject(tx.error??new Error('Launch profile storage failed'));
 });
}
