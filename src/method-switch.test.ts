import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import legacy from '../tests/fixtures/fsrs-v1.json' with {type:'json'};
import {applyPreferences,grade,newLocal,prepareEngine,reveal,snapshot,startSession,validateLocal,withDeviceSettings,type LocalData} from './domain.ts';
import {parseBackup,serializeBackup} from './backup-format.ts';
import {loadLocal,loadBackup,saveLocal,LocalConflict} from './storage.ts';
import type {SchedulerId} from './lexora-learning-engine.ts';

const at=legacy.exportedAt;
const change=(d:LocalData,id:SchedulerId)=>applyPreferences(d,d.library.settings,d.library.engine.policy.newCardsPerDay,id);

test('switch rebuilds from actual history, invalidates the session and restores precise FSRS dates',async()=>{
 const original=await validateLocal(legacy.data);
 const fsrs=await prepareEngine(original,undefined,at);
 const baseline=snapshot(fsrs,original);
 assert.equal(newLocal().library.engine.schedulerId,'fsrs:7');
 assert.deepEqual(change(original,'fsrs:7'),original);
 assert.equal(await prepareEngine(original,fsrs,at),fsrs);
 const limited=applyPreferences(original,original.library.settings,1,'fsrs:7');
 assert.notEqual(await prepareEngine(limited,fsrs,at),fsrs);
 for(const id of ['sm2:1','leitner:1'] as const){
  const next=change(original,id);
  assert.equal(next.session,null);
  assert.deepEqual(original.session,legacy.data.session);
  assert.throws(()=>snapshot(fsrs,next),/mismatch/);
  const engine=await prepareEngine(next,fsrs,at);
  const rebuilt=snapshot(engine,next);
  assert.deepEqual(rebuilt.events,baseline.events);
  assert.notDeepEqual(rebuilt.cards[0]!.schedule.dueAt,baseline.cards[0]!.schedule.dueAt);
  assert.deepEqual(snapshot(fsrs,change(next,'fsrs:7')),baseline);
  const active=reveal(startSession(engine,next,at));
  const card=active.session!.cardId!;
  const preview=engine.preview(rebuilt,card,at);
  const graded=grade(engine,active,'good',at,'additional');
  assert.equal(snapshot(engine,graded).cards.find(c=>c.seed.id===card)!.schedule.dueAt,preview.good);
  const back=snapshot(fsrs,change(graded,'fsrs:7'));
  assert.equal(back.activeReviews.at(-1)!.event.id,'additional');
  assert.deepEqual(back,fsrs.replay(original.library.engine.seeds,graded.library.engine.events));
 }
});

test('current backup round trips all methods, retains destination alerts and rejects mixed or unknown formats',async()=>{
 const original=await validateLocal(legacy.data),dest=newLocal();
 dest.library.settings.reviewAlerts=false;
 for(const id of ['fsrs:7','sm2:1','leitner:1'] as const){
  const next=change(original,id);
  assert.deepEqual(await parseBackup(serializeBackup(next,at),dest),withDeviceSettings(next,dest));
 }
 const raw=JSON.parse(serializeBackup(original,at));
 for(const invalid of [{...raw,version:1},{...raw,version:4},{...legacy,version:2}]){
  await assert.rejects(parseBackup(JSON.stringify(invalid),dest));
 }
 for(const id of ['fsrs:8','sm2:0','leitner:2',null,undefined]){
  raw.data.library.engine.schedulerId=id;
  await assert.rejects(parseBackup(JSON.stringify(raw),dest));
 }
 const mixed=structuredClone(legacy.data);
 await assert.rejects(validateLocal({...mixed,library:{...mixed.library,engine:{...mixed.library.engine,schedulerId:'sm2:1'}}}));
});

test('stale switch and failed replay leave active and previous records intact',async()=>{
 const original=await validateLocal(legacy.data);
 const first=await saveLocal(0,original);
 const active=await saveLocal(first.revision,change(original,'sm2:1'),true);
 await assert.rejects(saveLocal(first.revision,change(original,'leitner:1'),true),LocalConflict);
 const broken=structuredClone(active.data);
 broken.library.engine.events[0]={...broken.library.engine.events[0]!,at:'invalid'};
 await assert.rejects(prepareEngine(broken,undefined,at));
 assert.deepEqual(await loadLocal(),active);
 assert.deepEqual(await loadBackup(),first);
 const restored=await validateLocal((await loadBackup())!.data);
 await saveLocal(active.revision,restored,true);
 assert.deepEqual((await loadLocal()).data,original);
 assert.deepEqual(await loadBackup(),active);
});
