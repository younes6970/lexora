import {newLocal,type LocalData} from './domain.ts';
export type RecordData={revision:number;data:LocalData};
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
export async function saveLocal(expectedRevision:number,data:LocalData,backupCurrent=false):Promise<RecordData>{
 const db=await open();return new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),req=store.get(ACTIVE);
  let result:RecordData|undefined,problem:unknown;
  req.onsuccess=()=>{const current=req.result as RecordData|undefined;
   if((current?.revision??0)!==expectedRevision){problem=new LocalConflict();tx.abort();return}
   result={revision:expectedRevision+1,data:structuredClone(data)};
   if(backupCurrent&&current)store.put(current,BACKUP);
   store.put(result,ACTIVE);
  };
  tx.oncomplete=()=>resolve(result!);tx.onabort=()=>reject(problem??tx.error??new Error('Storage write aborted'));tx.onerror=()=>reject(tx.error??new Error('Storage write failed'));
 });
}
