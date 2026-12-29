import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCategory,moveWords} from './categories.ts';
import {newLocal,saveWord,applyPreferences,currentQueue,startSession,reveal,grade,endSession,snapshot,prepareEngine,localCount,validateLocal} from './domain.ts';
import type {SchedulerId} from './lexora-learning-engine.ts';

const at='2026-03-01T10:00:00.000Z';
const after3Days='2026-03-04T10:01:00.000Z';
function deck(id:SchedulerId,limit:number){
 let data=newLocal();
 data=applyPreferences(data,data.library.settings,limit,id);
 for(const category of ['first','second'])data=createCategory(data,category,category);
 for(let i=0;i<210;i++){
  const key=String(i).padStart(3,'0');
  data=saveWord(data,{id:key,english:'word '+key,persian:'واژه '+key},at);
  data=moveWords(data,[key],i<40?'first':'second');
 }
 return data;
}

for(const id of ['fsrs:7','sm2:1','leitner:1'] as const){
 for(const limit of [75,100]){
  test(id+' supports '+limit+' real introductions, session progress, resume and review-only',async()=>{
   let data=deck(id,limit),engine=await prepareEngine(data,undefined,at);
   const initial=currentQueue(engine,data,at);
   assert.equal(initial.items.length,limit);
   assert.equal(localCount(engine,data,at).q.items.length,limit);
   assert.equal(initial.remainingNewBudget,limit);
   assert.ok(initial.items.every(item=>item.source==='new'&&item.card.seed.kind==='recognition'));
   assert.deepEqual(initial.items.map(item=>item.card.seed.wordId),Array.from({length:limit},(_,i)=>String(i).padStart(3,'0')));
   data=startSession(engine,data,at);
   assert.equal(data.session?.initialCount,limit);
   const seen=new Set<string>();
   for(let i=0;i<limit;i++){
    const current=data.session?.cardId;
    assert.ok(current);assert.ok(!seen.has(current));seen.add(current);
    data=grade(engine,reveal(data),'good',at,'review-'+i);
    if(i===49){
     // Cross the old 50-card preview boundary and restore the actual paused session.
     assert.equal(data.session?.finished,false);
     assert.equal(data.session?.reviewIds.length,50);
     assert.equal(currentQueue(engine,data,at).remainingNewBudget,limit-50);
     const persisted=await validateLocal(JSON.parse(JSON.stringify(data)));
     engine=await prepareEngine(persisted,undefined,at);
     assert.deepEqual(startSession(engine,persisted,at).session,data.session);
     data=persisted;
    }
   }
   assert.equal(seen.size,limit);
   assert.equal(data.session?.finished,true);
   assert.equal(data.session?.reviewIds.length,limit);
   assert.equal(localCount(engine,data,at).reviewed,limit);
   assert.equal(currentQueue(engine,data,at).introducedToday,limit);
   assert.equal(currentQueue(engine,data,at).remainingNewBudget,0);
   assert.equal(currentQueue(engine,data,at).items.length,0);
   data=endSession(data);
   assert.equal(startSession(engine,data,at).session,null);
   const history=data.library.engine.events;
   const mixed=currentQueue(engine,data,after3Days);
   assert.equal(mixed.items.filter(i=>i.source==='due').length,limit);
   assert.equal(mixed.items.filter(i=>i.source==='new').length,limit);
   assert.equal(mixed.items.length,2*limit);
   assert.ok(mixed.items.slice(0,limit).every(i=>i.source==='due'));
   assert.equal(mixed.remainingNewBudget,limit);
   const zero=applyPreferences(data,data.library.settings,0,id);
   const locked=await prepareEngine(zero,engine,after3Days);
   const reviews=currentQueue(locked,zero,after3Days);
   assert.equal(reviews.items.length,limit);
   assert.ok(reviews.items.every(i=>i.source==='due'));
   assert.equal(reviews.remainingNewBudget,0);
   assert.deepEqual(zero.library.engine.events,history);
   assert.deepEqual(snapshot(locked,zero).activeReviews,snapshot(engine,data).activeReviews);
  });
 }
}
