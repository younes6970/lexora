import {test} from 'node:test';
import assert from 'node:assert/strict';
import {replaceNativeReviews,reviewBase,upcoming} from './review-alerts.ts';
import {createCardSeeds,createLearningEngine,type LearningEngine} from './lexora-learning-engine.ts';

test('native review replacements follow each selected queue; undo clears only review IDs',async t=>{
 const now=Date.parse('2026-03-07T12:00:00.000Z'),at=new Date(now).toISOString();
 t.mock.timers.enable({apis:['Date'],now});
 const seeds=createCardSeeds({id:'a',english:'rain',persian:'باران'},at);
 const answer={id:'r',type:'review',cardId:seeds[0]!.id,at,rating:'good',assessment:'self'} as const;
 const jobs=new Map([[77101,1],[reviewBase-1,2],[reviewBase+47,3]]);
 const port={
  pending:async()=>[...jobs.keys()].map(id=>({id})),
  cancel:async(ids:{id:number}[])=>{for(const {id} of ids)jobs.delete(id)},
  schedule:async(entries:{id:number;at:Date}[])=>{for(const e of entries)jobs.set(e.id,e.at.getTime())},
 };
 for(const [id,minutes] of [['fsrs:7',10],['sm2:1',1440],['leitner:1',4320]] as const){
  const engine:LearningEngine=await createLearningEngine({},id);
  const state=engine.replay(seeds,[answer]);
  await replaceNativeReviews(port,engine.buildQueue(state,at).reviewTimes,()=>false);
  assert.deepEqual([...jobs],[[77101,1],[reviewBase-1,2],[reviewBase,now+minutes*60_000]]);
  const undone=engine.append(state,{type:'undo',at,id:'undo',targetReviewId:answer.id});
  await replaceNativeReviews(port,engine.buildQueue(undone,at).reviewTimes,()=>false);
  assert.deepEqual([...jobs],[[77101,1],[reviewBase-1,2]]);
 }
});

test('obsolete native request cannot install stale dates after cancellation',async()=>{
 let stopped=false;
 await replaceNativeReviews({
  pending:async()=>[{id:reviewBase}],
  cancel:async()=>{stopped=true},
  schedule:async()=>assert.fail('stale schedule'),
 },[Date.now()+60_000],()=>stopped);
 assert.ok(stopped);
 assert.deepEqual(upcoming([1,0,3,2,2,NaN],1),[2,3]);
 assert.equal(upcoming(Array.from({length:60},(_,i)=>i),0).length,48);
});
