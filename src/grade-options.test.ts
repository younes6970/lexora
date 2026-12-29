import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCardSeeds,createLearningEngine,type GradeName,type ReviewEvent,type LearningEngine} from './lexora-learning-engine.ts';

const at='2026-03-01T10:00:00.000Z';
const seeds=createCardSeeds({id:'a',english:'rain',persian:'باران'},at);
const all=['again','hard','good','easy'] as const;
for(const id of ['fsrs:7','sm2:1','leitner:1'] as const){
 test(id+' exposes exactly the live grades it accepts',async()=>{
  const engine:LearningEngine=await createLearningEngine({},id);
  const supported:readonly GradeName[]=id==='leitner:1'?['again','good']:all;
  assert.deepEqual(engine.liveGrades,supported);
  assert.ok(Object.isFrozen(engine.liveGrades));
  const initial=engine.replay(seeds),card=seeds[0]!.id;
  const preview=engine.preview(initial,card,at);
  for(const rating of all){
   const event:ReviewEvent={id:'review-'+rating,type:'review',cardId:card,at,rating,assessment:'self'};
   if(supported.includes(rating)){
    const after=engine.append(initial,event);
    assert.deepEqual(after.events[0],after.activeReviews[0]?.event);
    assert.deepEqual(after.events,[event]);
    assert.equal(after.cards[0]!.schedule.dueAt,preview[rating]);
   }else{
    assert.throws(()=>engine.append(initial,event),/Unsupported live grade/);
    // Historical grades from a former method remain valid during replay.
    assert.deepEqual(engine.replay(seeds,[event]).events,[event]);
   }
  }
 });
}
