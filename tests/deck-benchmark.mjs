import {createCardSeeds,createLearningEngine} from '../src/lexora-learning-engine.ts';
import assert from 'node:assert/strict';
// Synthetic decks only. Times exclude engine initialization and deck generation.
console.log('words method median-replay-ms median-queue-ms');
for(const size of [100,1000,5000]){
 const at='2026-03-01T10:00:00.000Z',now='2026-03-02T10:00:00.000Z';
 const seeds=Array.from({length:size},(_,i)=>createCardSeeds({id:String(i),english:'word'+i,persian:'واژه'},at)).flat();
 const events=seeds.filter(s=>s.kind==='recognition').map((s,i)=>({id:'r'+i,cardId:s.id,type:'review',at,rating:'good',assessment:'self'}));
 const order=new Map(seeds.map(s=>[s.wordId,Number(s.wordId)%10]));
 for(const method of ['fsrs:7','sm2:1','leitner:1']){
 const e=await createLearningEngine({},method),runs=[];
 for(let i=0;i<3;i++){
 const start=performance.now(),snap=e.replay(seeds,events),middle=performance.now(),q=e.buildQueue(snap,now,50,order);
 runs.push([middle-start,performance.now()-middle]);
 assert.equal(snap.activeReviews.length,size);assert.ok(q.items.length>0);
 }
 console.log(size,method,...[0,1].map(k=>runs.map(r=>r[k]).sort((a,b)=>a-b)[1].toFixed(1)))
 }
}
