import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCategory,moveWords,reorderCategory} from './categories.ts';
import {newLocal,saveWord,applyPreferences,currentQueue,startSession,reveal,grade,undo,snapshot,prepareEngine} from './domain.ts';
import type {SchedulerId} from './lexora-learning-engine.ts';

const at='2026-03-01T10:00:00.000Z';
const later=(minutes:number)=>new Date(Date.parse(at)+minutes*60000).toISOString();
function deck(id:SchedulerId,limit:number,size:number){
 let data=newLocal();
 data=applyPreferences(data,data.library.settings,limit,id);
 for(const name of ['empty','a','b'])data=createCategory(data,name,name);
 for(let i=0;i<size;i++){
  const key=String(i).padStart(2,'0');
  data=saveWord(data,{id:key,english:'word '+key,persian:'واژه '+key},at);
  data=moveWords(data,[key],i>=size-5?'a':'b');
 }
 return data;
}

for(const id of ['fsrs:7','sm2:1','leitner:1'] as const){
 test(id+' skips empty groups and fills one global budget with 5 + 15 eligible cards',async()=>{
  const data=deck(id,20,35),engine=await prepareEngine(data,undefined,at);
  const q=currentQueue(engine,data,at);
  assert.deepEqual(q.items.map(i=>i.card.seed.wordId),[...Array.from({length:5},(_,i)=>String(30+i)),
   ...Array.from({length:15},(_,i)=>String(i).padStart(2,'0'))]);
  assert.ok(q.items.every(i=>i.card.seed.kind==='recognition'));
  const graded=grade(engine,reveal(startSession(engine,data,at)),'good',at,'r');
  const next=currentQueue(engine,graded,at);
  assert.equal(next.remainingNewBudget,19);
  assert.equal(next.items.length,19);
  assert.ok(!next.items.some(i=>i.card.seed.wordId==='30'));
 });

 test(id+' preserves revealed card across cutoff, undo and global due order with no allowance',async()=>{
  const data=deck(id,1,7),engine=await prepareEngine(data,undefined,at);
  const paused=reveal(startSession(engine,data,at));
  const moved=reorderCategory(moveWords(paused,['02'],'b'),'a',0);
  assert.deepEqual(startSession(engine,moved,at).session,paused.session);
  const reviewed=grade(engine,moved,'again',at,'first');
  assert.equal(currentQueue(engine,reviewed,at).remainingNewBudget,0);
  const restored=undo(engine,reviewed,later(1),'undo');
  assert.equal(restored.session?.cardId,paused.session?.cardId);
  assert.equal(restored.session?.revealed,true);
  const again=grade(engine,restored,'again',later(1),'second');
  const zero=applyPreferences(again,again.library.settings,0,id);
  const locked=await prepareEngine(zero,engine,later(1));
  const changed=moveWords(reorderCategory(zero,'b',0),['02'],'a');
  assert.deepEqual(snapshot(locked,changed),snapshot(locked,zero));
  assert.deepEqual(currentQueue(locked,changed,later(1)).reviewTimes,currentQueue(locked,zero,later(1)).reviewTimes);
  const due=currentQueue(locked,changed,later(1441));
  assert.deepEqual(due.items.map(i=>[i.source,i.card.seed.id]),[['due',paused.session?.cardId]]);
 });
}

test('blocked siblings do not prevent the following category filling the budget',async()=>{
 const data=deck('sm2:1',2,6);
 data.library.engine.policy={...data.library.engine.policy,secondaryUnlockMinutes:0};
 const engine=await prepareEngine(data,undefined,at);
 const one=moveWords(data,['02','03','04','05'],'b');
 const graded=grade(engine,reveal(startSession(engine,one,at)),'good',at,'first');
 const q=currentQueue(engine,graded,later(1));
 assert.equal(q.blockedBySiblingCount,1);
 assert.deepEqual(q.items.map(i=>i.card.seed.wordId),['00']);
});

test('two categories keep chronological due priority after reversal with zero new cards',async()=>{
 const data=deck('sm2:1',2,6);
 const engine=await prepareEngine(data,undefined,at);
 const first=grade(engine,reveal(startSession(engine,data,at)),'good',at,'first');
 const second=grade(engine,reveal(first),'good',later(1),'second');
 const moved=moveWords(second,['02'],'b');
 const zero=applyPreferences(moved,moved.library.settings,0,'sm2:1');
 const locked=await prepareEngine(zero,engine,later(1442));
 const reversed=reorderCategory(zero,'b',0);
 const q=currentQueue(locked,reversed,later(1442));
 assert.deepEqual(q.items.map(i=>i.card.seed.wordId),['01','02']);
 assert.deepEqual(q,currentQueue(locked,zero,later(1442)));
});
