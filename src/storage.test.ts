import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newLocal,saveWord} from './domain.ts';
import {loadLocal,saveLocal,loadBackup,LocalConflict} from './storage.ts';
test('IndexedDB roundtrip, transactional revision check and backup restore source',async()=>{
 const base=await loadLocal();
 assert.equal(base.revision,0);
 const d=saveWord(newLocal(),{id:'one',english:'book',persian:'کتاب'},'2026-12-28T00:00:00.000Z');
 const written=await saveLocal(base.revision,d);
 assert.equal(written.revision,1);assert.deepEqual(await loadLocal(),written);
 await assert.rejects(()=>saveLocal(0,newLocal()),LocalConflict);
 await saveLocal(1,newLocal(),true);
 assert.deepEqual(await loadBackup(),written);
 assert.equal((await loadLocal()).data.library.words.length,0);
});

test('synchronous IndexedDB write exception aborts and leaves the record intact',async()=>{
 const before=await loadLocal();
 const next=saveWord(before.data,{id:'retry',english:'Retry',persian:'تلاش مجدد'},'2026-12-28T00:00:00.000Z');
 const original=IDBObjectStore.prototype.put;
 IDBObjectStore.prototype.put=function(...args){
  if(args[1]==='active')throw new DOMException('Quota test','QuotaExceededError');
  return original.apply(this,args);
 };
 try{
  await assert.rejects(saveLocal(before.revision,next,true),{name:'QuotaExceededError'});
 }finally{IDBObjectStore.prototype.put=original}
 assert.deepEqual(await loadLocal(),before);
 const saved=await saveLocal(before.revision,next);
 assert.deepEqual(await loadLocal(),saved);
});

test('recovery atomically retains the previous record and its appearance, including failure and revision guard',async()=>{
 const current=await loadLocal(),previous=await loadBackup(),replacement=newLocal();
 const put=IDBObjectStore.prototype.put;
 IDBObjectStore.prototype.put=function(...args){
  if(args[1]==='active')throw new DOMException('Quota test','QuotaExceededError');
  return put.apply(this,args);
 };
 try{await assert.rejects(saveLocal(current.revision,replacement,true,'dark'),{name:'QuotaExceededError'})}
 finally{IDBObjectStore.prototype.put=put}
 assert.deepEqual(await loadLocal(),current);assert.deepEqual(await loadBackup(),previous);
 await assert.rejects(saveLocal(current.revision-1,replacement,true,'dark'),LocalConflict);
 assert.deepEqual(await loadBackup(),previous);
 await saveLocal(current.revision,replacement,true,'dark');
 assert.deepEqual(await loadBackup(),{...current,backupTheme:'dark'});
 assert.deepEqual((await loadLocal()).data,replacement);
});
