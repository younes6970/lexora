import 'fake-indexeddb/auto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newLocal,saveWord} from './domain.ts';
import {ensureLaunchProfile,loadLocal,saveLocal,loadBackup} from './storage.ts';

test('launch marker is atomic, stable across versions and independent of personal recovery',async()=>{
 const initial=await loadLocal();
 const data=saveWord(newLocal(),{id:'one',english:'book',persian:'کتاب'},'2026-12-28T00:00:00.000Z');
 const existing=await saveLocal(initial.revision,data);
 await assert.rejects(()=>ensureLaunchProfile(' '),/Missing launch release/);
 // An existing prototype library must not be used to fabricate an older release.
 const [first,concurrent]=await Promise.all([ensureLaunchProfile('1.0.0'),ensureLaunchProfile('1.0.0')]);
 assert.equal(first.schemaVersion,1);
 assert.match(first.installationId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
 assert.equal(first.firstSeenRelease,'1.0.0');
 assert.deepEqual(concurrent,first);
 assert.deepEqual(await loadLocal(),existing);
 assert.deepEqual(await ensureLaunchProfile('1.1.0'),first);
 const replaced=await saveLocal(existing.revision,newLocal(),true);
 assert.deepEqual(await loadBackup(),existing);
 assert.deepEqual(await loadLocal(),replaced);
 await saveLocal(replaced.revision,existing.data,true);
 assert.deepEqual((await loadLocal()).data,existing.data);
 assert.deepEqual(await ensureLaunchProfile('2.0.0'),first);
});
