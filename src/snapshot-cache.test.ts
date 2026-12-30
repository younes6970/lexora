import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newLocal,saveWord,prepareEngine,snapshot,startSession,reveal,grade,undo,applyPreferences} from './domain.ts';
import {createCategory,moveWords} from './categories.ts';
const at='2026-03-01T10:00:00.000Z';
for(const method of ['fsrs:7','sm2:1','leitner:1'] as const){
 test(`${method}: cached snapshots match replay after session edits, grade, undo, category and seed changes`,async()=>{
  let d=saveWord(newLocal(),{id:'a',english:'rain',persian:'باران'},at);
  d=applyPreferences(d,d.library.settings,10,method);
  const e=await prepareEngine(d,undefined,at),initial=snapshot(e,d);
  assert.ok(Object.isFrozen(d.library.engine.seeds)&&Object.isFrozen(d.library.engine.events));
  assert.ok(Object.isFrozen(d.library.engine.seeds[0]));
  d=reveal(startSession(e,d,at));
  assert.strictEqual(snapshot(e,d),initial);
  d=grade(e,d,'good',at,'r1');
  const graded=snapshot(e,d);
  assert.notStrictEqual(graded,initial);
  assert.deepEqual(graded,e.replay(d.library.engine.seeds,d.library.engine.events));
  assert.strictEqual(snapshot(await prepareEngine(d,e,at),d),graded);
  d=undo(e,d,at,'u1');
  const undone=snapshot(e,d);
  assert.notStrictEqual(undone,graded);
  assert.deepEqual(undone,e.replay(d.library.engine.seeds,d.library.engine.events));
  d=moveWords(createCategory(d,'weather','آب و هوا'),['a'],'weather');
  assert.strictEqual(snapshot(e,d),undone);
  d=saveWord(d,{id:'b',english:'cloud',persian:'ابر'},at);
  await prepareEngine(d,e,at);
  assert.notStrictEqual(snapshot(e,d),undone);
  assert.deepEqual(snapshot(e,d),e.replay(d.library.engine.seeds,d.library.engine.events));
  const other=method==='fsrs:7'?'sm2:1':'fsrs:7';
  const changed=applyPreferences(d,d.library.settings,10,other),otherEngine=await prepareEngine(changed,e,at);
  assert.deepEqual(snapshot(otherEngine,changed),otherEngine.replay(changed.library.engine.seeds,changed.library.engine.events));
 });
}
