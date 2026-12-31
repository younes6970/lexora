import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pbkdf2Sync,createDecipheriv} from 'node:crypto';
import {encryptPersonalBackup,decryptPersonalBackup,personalData,validNewBackupPassword} from './personal-backup.ts';
import {newLocal,saveWord,applyPreferences,prepareEngine,startSession,reveal,grade,snapshot,type LocalData} from './domain.ts';
import {serializeBackup} from './backup-format.ts';
const at='2026-12-28T10:00:00.000Z',password='واژه‌های نو / personal recovery 2026!';
async function sample(method:'fsrs:7'|'sm2:1'|'leitner:1'){
 let source=applyPreferences(newLocal(),{advancedGrades:true,reminderEnabled:true,reviewAlerts:true,reminderTime:'21:15'},75,method);
 source=saveWord(source,{id:'w',english:'secret notebook',persian:'دفترچه',example:'A notebook.',ipa:'nəʊt.bʊk',englishAlternatives:['notebook'],cloze:{sentence:'A ___',answers:['notebook']}},at);
 const engine=await prepareEngine(source,undefined,at);
 source=grade(engine,reveal(startSession(engine,source,at)),'good',at,'review');
 return source;
}
test('encrypted whole-library roundtrip retains journals, learning method, quota, paused session and appearance for all engines',async()=>{
 for(const method of ['fsrs:7','sm2:1','leitner:1'] as const){
  const source=await sample(method),dest=newLocal();
  const file=await encryptPersonalBackup(source,'dark',password,false,at);
  assert.ok(!new TextDecoder().decode(file).includes('secret notebook'));
  const result=await decryptPersonalBackup(file,password,dest);
  assert.equal(result.theme,'dark');assert.equal(result.createdAt,at);
  assert.deepEqual(result.data.library.words,source.library.words);
  assert.deepEqual(result.data.library.engine,source.library.engine);
  assert.deepEqual(result.data.session,source.session);
  assert.equal(result.data.library.engine.schedulerId,method);
  assert.equal(result.data.library.engine.policy.newCardsPerDay,75);
  assert.equal(result.data.library.settings.reminderEnabled,false);
  assert.equal(result.data.library.settings.reminderTime,dest.library.settings.reminderTime);
  const old=await prepareEngine(source,undefined,at),restored=await prepareEngine(result.data,undefined,at);
  assert.deepEqual(snapshot(old,source),snapshot(restored,result.data));
 }
});
test('standard AES-GCM decrypts the file independently, unique salt/nonce, no readable payload or entitlement fields',async()=>{
 const source=await sample('fsrs:7');
 const contaminated={...source,installationId:'private-id',entitlement:{paid:true},library:{...source.library,premium:true,settings:{...source.library.settings,subscription:'active'},words:source.library.words.map(w=>({...w,paid:true}))}} as unknown as LocalData;
 const first=await encryptPersonalBackup(contaminated,'light',password,false,at),second=await encryptPersonalBackup(contaminated,'light',password,false,at);
 assert.notDeepEqual(first.slice(7,35),second.slice(7,35));assert.notDeepEqual(first,second);
 const key=pbkdf2Sync(password,first.slice(7,23),600000,32,'sha256'),cipher=createDecipheriv('aes-256-gcm',key,first.slice(23,35));
 cipher.setAAD(first.slice(0,35));cipher.setAuthTag(first.slice(-16));
 const payload=JSON.parse(Buffer.concat([cipher.update(first.slice(35,-16)),cipher.final()]).toString());
 assert.deepEqual(payload.data,JSON.parse(JSON.stringify(personalData(source))));
 assert.equal(payload.theme,'light');assert.equal(payload.entitlement,undefined);
 assert.equal(payload.data.library.settings.subscription,undefined);
 assert.equal(payload.data.library.words[0].paid,undefined);
});
test('wrong password, tampering, raw JSON, unsupported version and weak password fail closed',async()=>{
 const source=await sample('fsrs:7'),dest=newLocal();
 const file=await encryptPersonalBackup(source,'light',password,false,at);
 await assert.rejects(()=>decryptPersonalBackup(file,'wrong-passphrase',dest),{key:'backup.wrongPassword'});
 for(const offset of [7,23,35,file.length-1]){
  const tampered=file.slice();tampered[offset]=tampered[offset]!^1;
  await assert.rejects(()=>decryptPersonalBackup(tampered,password,dest),{key:'backup.wrongPassword'});
 }
 const future=file.slice();future[6]=99;
 await assert.rejects(()=>decryptPersonalBackup(future,password,dest),{key:'backup.unsupportedVersion'});
 await assert.rejects(()=>decryptPersonalBackup(new TextEncoder().encode(serializeBackup(source)),password,dest),{key:'backup.invalidFormat'});
 await assert.rejects(()=>encryptPersonalBackup(source,'light','123456'),{key:'backup.passwordInvalid'});
 assert.equal(validNewBackupPassword('            '),false);
});
test('native fallback uses the identical authenticated format when SubtleCrypto is unavailable',async()=>{
 const source=await sample('fsrs:7'),dest=newLocal();
 const webFile=await encryptPersonalBackup(source,'dark',password,false,at);
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'crypto')!,original=globalThis.crypto;
 let fallbackFile:Uint8Array<ArrayBuffer>;
 try{
  Object.defineProperty(globalThis,'crypto',{configurable:true,value:{getRandomValues:original.getRandomValues.bind(original)}});
  await assert.rejects(()=>encryptPersonalBackup(source,'dark',password),{key:'backup.cryptoUnavailable'});
  const portable=await decryptPersonalBackup(webFile,password,dest,true);
  assert.deepEqual(portable.data.library.engine,source.library.engine);
  fallbackFile=await encryptPersonalBackup(source,'dark',password,true,at);
 }finally{Object.defineProperty(globalThis,'crypto',descriptor)}
 assert.deepEqual((await decryptPersonalBackup(fallbackFile!,password,dest)).data.library.engine,source.library.engine);
});
