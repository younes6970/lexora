import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import legacy from '../tests/fixtures/fsrs-v1.json' with {type:'json'};
import {createCategory,renameCategory,reorderCategory,moveWords,deleteCategory,FALLBACK_ID} from './categories.ts';
import {newLocal,validateLocal,prepareEngine,currentQueue,saveWord,deleteWord,snapshot,withDeviceSettings} from './domain.ts';
import {parseBackup,serializeBackup} from './backup-format.ts';
import {saveLocal,loadLocal,loadBackup,LocalConflict} from './storage.ts';

const at=legacy.exportedAt;
const {schedulerVersion,...journal}=legacy.data.library.engine;
for(const schedulerId of ['fsrs:7','sm2:1','leitner:1'] as const){
 test(schedulerId+' v2 migration and category edits preserve exact replay, reminders and pending session',async()=>{
  const library={...legacy.data.library,schemaVersion:2,engine:{...journal,schedulerId}};
  const data={...legacy.data,library};
  const source=await validateLocal(data);
  const dest=newLocal();
  dest.library.settings.reminderTime='07:10';
  dest.library.settings.reviewAlerts=false;
  const imported=await parseBackup(JSON.stringify({...legacy,version:2,data}),dest);
  assert.deepEqual(imported,withDeviceSettings(source,dest));
  assert.deepEqual(source.library.engine,library.engine);
  assert.deepEqual(source.session,data.session);
  assert.deepEqual(source.library.words,library.words);
  assert.deepEqual(source.library.settings,library.settings);
  const ids=library.words.map(w=>w.id);
  assert.deepEqual(source.library.membership,Object.fromEntries(ids.map(id=>[id,FALLBACK_ID])));
  const engine=await prepareEngine(source,undefined,at);
  const first=createCategory(source,'a1','خانه');
  const second=createCategory(first,'a2','سفر');
  const ordered=reorderCategory(renameCategory(second,'a2','مسافرت'),'a2',0);
  assert.deepEqual(ordered.library.categories.map(c=>c.id),['a2',FALLBACK_ID,'a1']);
  const bulk=moveWords(ordered,ids,'a1');
  const moved=moveWords(bulk,[ids[0]!],'a2');
  const restored=await parseBackup(serializeBackup(moved,at),dest);
  assert.deepEqual(restored,withDeviceSettings(moved,dest));
  const removed=deleteCategory(moved,'a1',true);
  assert.equal(removed.library.membership[ids[0]!],'a2');
  for(const id of ids.slice(1))assert.equal(removed.library.membership[id],FALLBACK_ID);
  const baseline=snapshot(engine,source),queue=currentQueue(engine,source,at);
  for(const d of [first,second,ordered,bulk,moved,restored,removed]){
   assert.deepEqual(d.session,data.session);
   assert.deepEqual(d.library.engine,library.engine);
   assert.deepEqual(d.library.words,library.words);
   assert.deepEqual(snapshot(engine,d),baseline);
   const actual=currentQueue(engine,d,at);
   assert.deepEqual(actual.reviewTimes,queue.reviewTimes);
   assert.deepEqual(actual.items.filter(i=>i.source==='due'),queue.items.filter(i=>i.source==='due'));
   assert.equal(actual.remainingNewBudget,queue.remainingNewBudget);
  }
 });
}

test('word lifecycle and category validation are atomic',async()=>{
 const word={id:'__proto__',english:'rain',persian:'باران'};
 const data=createCategory(saveWord(newLocal(),word,at),'weather','آب و هوا');
 const moved=moveWords(data,[word.id],'weather');
 const edited=saveWord(moved,{...word,example:'rain falls'},at);
 assert.equal(edited.library.membership[word.id],'weather');
 assert.deepEqual(deleteWord(edited,word.id).library.membership,{});
 assert.throws(()=>deleteCategory(data,FALLBACK_ID,true));
 assert.throws(()=>deleteCategory(data,'weather'));
 assert.throws(()=>renameCategory(data,'weather','  '));
 assert.throws(()=>createCategory(data,'weather','تکراری'));
 assert.throws(()=>createCategory(data,'','a'));
 assert.throws(()=>createCategory(data,'long','x'.repeat(121)));
 assert.throws(()=>reorderCategory(data,'weather',-1));
 assert.throws(()=>moveWords(data,[word.id,'missing'],'weather'));
 assert.throws(()=>moveWords(data,[word.id],'missing'));
 assert.equal(data.library.membership[word.id],FALLBACK_ID);
 assert.deepEqual(await validateLocal(edited),edited);
});

test('bad imports and stale writes preserve current and previous IndexedDB records',async()=>{
 const original=await validateLocal(legacy.data);
 const first=await saveLocal(0,original);
 const next=moveWords(createCategory(original,'x','خانه'),['a'],'x');
 const current=await saveLocal(first.revision,next,true);
 const {membership,categories}=next.library;
 for(const invalid of [
  {membership:{}},{membership:{...membership,a:'missing'}},{membership:{...membership,extra:'x'}},
  {categories:categories.slice(1)},{categories:[...categories,categories[1]]},
  {categories:[...categories,{id:'y',name:' '}]},{categories:undefined},{schemaVersion:4},
 ]){
  const payload={...next,library:{...next.library,...invalid}};
  await assert.rejects(parseBackup(JSON.stringify({...legacy,version:3,data:payload}),next));
 }
 await assert.rejects(saveLocal(first.revision,original,true),LocalConflict);
 assert.deepEqual(await loadLocal(),current);
 assert.deepEqual(await loadBackup(),first);
 const restored=await validateLocal((await loadBackup())!.data);
 await saveLocal(current.revision,restored,true);
 assert.deepEqual((await loadLocal()).data,original);
 assert.deepEqual(await loadBackup(),current);
});
