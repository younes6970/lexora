import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import backup from '../tests/fixtures/fsrs-v1.json' with {type:'json'};
import expected from '../tests/fixtures/fsrs-v1-expected.json' with {type:'json'};
import {createLearningEngine} from './lexora-learning-engine.ts';
import {grade,newLocal,snapshot,startSession,validateLocal,type LocalData} from './domain.ts';
import {loadLocal,saveLocal} from './storage.ts';
import {parseBackup,serializeBackup} from './backup-format.ts';

// Captured from ts-fsrs 6.0.1 before migration. Never regenerate expectations during a test.
// The v1 portable payload and IndexedDB record share the exact same LocalData.
const record={revision:1,data:backup.data};
const at=backup.exportedAt;
const {schedulerVersion,...journal}=backup.data.library.engine;
const migrated={...backup.data,library:{...backup.data.library,schemaVersion:3,
 categories:[{id:'uncategorized',name:'بدون دسته‌بندی'}],
 membership:Object.fromEntries(backup.data.library.words.map(w=>[w.id,'uncategorized'])),engine:{...journal,schedulerId:'fsrs:7'}}};

async function checkReplay(data:LocalData){
 const engine=await createLearningEngine(data.library.engine.policy);
 const state=snapshot(engine,data);
 assert.deepEqual(state.activeReviews.map(r=>r.event.id),['r0','r1','r2']);
 assert.deepEqual(state.cards.map(c=>({id:c.seed.id,fsrs:c.fsrs})),expected.cards);
 assert.deepEqual(startSession(engine,data,at).session,record.data.session);
 for(const {now,...queue} of expected.queues){
  const {items,...counts}=engine.buildQueue(state,now);
  assert.deepEqual({...counts,items:items.map(i=>[i.card.seed.id,i.source])},queue);
 }
 for(const [id,times] of Object.entries(expected.previews)){
  assert.deepEqual(engine.preview(state,id,at),times);
 }
}

test('v1 local record preserves exact FSRS replay, undo, revealed session and queues',async()=>{
 await saveLocal(0,await validateLocal(structuredClone(record.data)));
 const saved=await loadLocal();
 assert.deepEqual(saved,{revision:1,data:migrated});
 await checkReplay(saved.data);
});

test('v1 portable backup restores the schedule while retaining destination alerts',async()=>{
 const destination=newLocal();
 destination.library.settings.reviewAlerts=false;
 const restored=await parseBackup(JSON.stringify(backup),destination);
 assert.deepEqual(restored.library.settings,{...destination.library.settings,advancedGrades:true});
 assert.deepEqual(JSON.parse(serializeBackup(await validateLocal(record.data),at)),{...backup,version:3,data:migrated});
 await checkReplay(restored);
});

test('all four grades commit the pinned due time on the resumed card',async()=>{
 const data=await validateLocal(record.data);
 const engine=await createLearningEngine(data.library.engine.policy);
 const id=data.session?.cardId;
 assert.ok(id);
 const times=Object.entries(expected.previews).find(([key])=>key===id)?.[1];
 assert.ok(times);
 for(const rating of ['again','hard','good','easy'] as const){
  const next=grade(engine,data,rating,at,'resume-'+rating);
  assert.equal(snapshot(engine,next).cards.find(c=>c.seed.id===id)?.fsrs.dueAt,times[rating]);
 }
});
