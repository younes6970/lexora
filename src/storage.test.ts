import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newLocal,saveWord} from './domain.ts';
import {loadLocal,saveLocal,loadBackup,LocalConflict} from './storage.ts';
test('IndexedDB roundtrip, transactional revision check and backup restore source',async()=>{
 const base=await loadLocal();
 assert.equal(base.revision,0);
 const d=saveWord(newLocal(),{id:'one',english:'book',persian:'کتاب'},'2026-12-28T00:00:00.000Z');
 const written=await saveLocal(base.revision,d);
 assert.equal(written.revision,1);assert.deepEqual(await loadLocal(),written);
 await assert.rejects(()=>saveLocal(0,newLocal()),LocalConflict);
 await saveLocal(1,newLocal(),true);
 assert.deepEqual(await loadBackup(),written);
 assert.equal((await loadLocal()).data.library.words.length,0);
});
