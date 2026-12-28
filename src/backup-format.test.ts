import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newLocal,saveWord,startSession,reveal,grade,snapshot,validateLocal} from './domain.ts';
import {serializeBackup,parseBackup} from './backup-format.ts';
import {createLearningEngine} from './lexora-learning-engine.ts';
const now='2026-12-28T10:00:00.000Z';
test('JSON roundtrip keeps words, FSRS journal and exact session; device reminder settings do not transfer',async()=>{
 const e=await createLearningEngine(), d=saveWord(newLocal(),{id:'one',english:'book',persian:'کتاب'},now);
 const a=grade(e,reveal(startSession(e,d,now)),'good',now,'r1');
 const source={...a,library:{...a.library,settings:{...a.library.settings,advancedGrades:true,reminderEnabled:true,reminderTime:'08:15'}}};
 const dest=newLocal();
 const restored=await parseBackup(serializeBackup(source,now),dest);
 assert.deepEqual(restored.library.words,source.library.words);
 assert.deepEqual(snapshot(e,restored),snapshot(e,source));
 assert.deepEqual(restored.session,source.session);
 assert.equal(restored.library.settings.advancedGrades,true);
 assert.equal(restored.library.settings.reminderEnabled,false);
 assert.equal(restored.library.settings.reminderTime,dest.library.settings.reminderTime);
});
test('invalid/corrupt backup cannot replace local data',async()=>{
 const d=newLocal();await assert.rejects(()=>parseBackup('garbage',d),/JSON/);
 await assert.rejects(()=>parseBackup(JSON.stringify({format:'other',version:1,data:d}),d),/پشتیبان/);
 await assert.rejects(()=>parseBackup(serializeBackup({...d,library:{...d.library,words:[{id:'orphan',english:'x',persian:'y'}]}}),d),/معتبر/);
});
test('legacy device record migrates without removing its word history',async()=>{
 const d=saveWord(newLocal(),{id:'one',english:'book',persian:'کتاب'},now);
 assert.deepEqual(await validateLocal({cloud:d.library,session:d.session}),d);
});
