import {LocalizedError} from './i18n.ts';
import {MAX_BACKUP_BYTES} from './backup-format.ts';
import {validateLocal,withDeviceSettings,type LocalData} from './domain.ts';
import type {Theme} from './theme.ts';

// Version 1: fixed magic/version, random 128-bit salt, random 96-bit nonce,
// AES-256-GCM ciphertext and 128-bit tag. The complete header is authenticated.
// No variable attacker-controlled KDF cost, plaintext metadata or password hint.
const MAGIC=new Uint8Array([0x4c,0x45,0x58,0x45,0x4e,0x4f,1]);
const SALT=16,IV=12,HEADER=MAGIC.length+SALT+IV,TAG=16,ITERATIONS=600_000;
export const MAX_PERSONAL_BACKUP_BYTES=MAX_BACKUP_BYTES+HEADER+TAG;
export type PersonalBackup={data:LocalData;theme:Theme;createdAt:string};
const encoder=new TextEncoder();
export function validNewBackupPassword(password:string){return Array.from(password).length>=12&&password.length<=256&&password.trim().length>=12}
function validatePassword(password:string){if(!password||password.length>256)throw new LocalizedError('backup.passwordInvalid')}

// Explicit allowlist. Nothing from the installation profile, accounts, payment,
// entitlement records, push subscription, or any future licensed deck metadata
// is portable by default. New fields need separate product/security review.
function pick<T extends object,K extends keyof T>(value:T,keys:readonly K[]):Pick<T,K>{
 return Object.fromEntries(keys.filter(k=>Object.hasOwn(value,k)).map(k=>[k,value[k]])) as Pick<T,K>;
}
export function personalData(data:LocalData):LocalData{
 const l=data.library,j=l.engine;
 return {library:{
  schemaVersion:l.schemaVersion,
  words:l.words.map(w=>({...pick(w,['id','english','persian','englishAlternatives','persianAlternatives','example','exampleTranslation','ipa','audioRef']),...(w.cloze?{cloze:pick(w.cloze,['sentence','answers'])}:{})})),
  categories:l.categories.map(c=>pick(c,['id','name'])),
  membership:Object.fromEntries(l.words.map(w=>[w.id,l.membership[w.id]!])),
  engine:{engineVersion:j.engineVersion,schedulerId:j.schedulerId,policy:pick(j.policy,['timezone','desiredRetention','newCardsPerDay','siblingGapMinutes','secondaryUnlockMinutes','maximumIntervalDays']),
   seeds:j.seeds.map(s=>pick(s,['id','wordId','kind','createdAt'])),
   events:j.events.map(e=>e.type==='review'?pick(e,['type','id','cardId','at','rating','assessment','responseMs']):pick(e,['type','id','at','targetReviewId']))},
  settings:pick(l.settings,['reviewAlerts','advancedGrades','reminderEnabled','reminderTime']),
 },session:data.session?pick(data.session,['id','cardId','revealed','startedAt','reviewIds','initialCount','finished']):null};
}
async function crypt(encrypt:boolean,input:Uint8Array<ArrayBuffer>,password:string,header:Uint8Array<ArrayBuffer>,nativeFallback:boolean){
 const passwordBytes=encoder.encode(password),salt=header.slice(MAGIC.length,MAGIC.length+SALT),iv=header.slice(MAGIC.length+SALT);
 try{
  const subtle=globalThis.crypto?.subtle;
  if(subtle&&!nativeFallback){
   const material=await subtle.importKey('raw',passwordBytes,'PBKDF2',false,['deriveKey']);
   const key=await subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:ITERATIONS},material,{name:'AES-GCM',length:256},false,[encrypt?'encrypt':'decrypt']);
   const params={name:'AES-GCM',iv,additionalData:header,tagLength:128};
   return new Uint8Array(encrypt?await subtle.encrypt(params,key,input):await subtle.decrypt(params,key,input));
  }
  // WKWebView custom schemes can lack SubtleCrypto. The pinned noble packages
  // implement the same standard primitives; no custom cipher and no insecure RNG.
  if(!nativeFallback)throw new LocalizedError('backup.cryptoUnavailable');
  const [{pbkdf2Async},{sha256},{gcm}]=await Promise.all([import('@noble/hashes/pbkdf2.js'),import('@noble/hashes/sha2.js'),import('@noble/ciphers/aes.js')]);
  const key=await pbkdf2Async(sha256,passwordBytes,salt,{c:ITERATIONS,dkLen:32,asyncTick:8});
  try{return encrypt?gcm(key,iv,header).encrypt(input):gcm(key,iv,header).decrypt(input)}finally{key.fill(0)}
 }finally{passwordBytes.fill(0)}
}
function nativeCryptoFallback(allow:boolean){return allow&&!globalThis.crypto?.subtle}
export async function encryptPersonalBackup(data:LocalData,theme:Theme,password:string,allowNativeFallback=false,at=new Date().toISOString()):Promise<Uint8Array<ArrayBuffer>>{
 if(!validNewBackupPassword(password))throw new LocalizedError('backup.passwordInvalid');
 const payload=encoder.encode(JSON.stringify({format:'lexeno-personal-backup',version:1,createdAt:at,theme,data:personalData(data)}));
 if(payload.length>MAX_BACKUP_BYTES)throw new LocalizedError('backup.tooLarge');
 if(!globalThis.crypto?.getRandomValues)throw new LocalizedError('backup.cryptoUnavailable');
 const header=new Uint8Array(HEADER);header.set(MAGIC);crypto.getRandomValues(header.subarray(MAGIC.length));
 try{
  const encrypted=await crypt(true,payload,password,header,nativeCryptoFallback(allowNativeFallback));
  const file=new Uint8Array(header.length+encrypted.length);file.set(header);file.set(encrypted,header.length);return file;
 }finally{payload.fill(0)}
}
export async function decryptPersonalBackup(file:Uint8Array<ArrayBuffer>,password:string,current:LocalData,allowNativeFallback=false):Promise<PersonalBackup>{
 if(file.length>MAX_PERSONAL_BACKUP_BYTES)throw new LocalizedError('backup.tooLarge');
 if(file.length<=HEADER+TAG||!MAGIC.slice(0,-1).every((b,i)=>file[i]===b))throw new LocalizedError('backup.invalidFormat');
 if(file[MAGIC.length-1]!==MAGIC[MAGIC.length-1])throw new LocalizedError('backup.unsupportedVersion');
 validatePassword(password);
 let plain:Uint8Array;
 try{plain=await crypt(false,file.slice(HEADER),password,file.slice(0,HEADER),nativeCryptoFallback(allowNativeFallback))}
 catch(e){if(e instanceof LocalizedError)throw e;throw new LocalizedError('backup.wrongPassword')}
 try{
  const raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plain));
  if(raw?.format!=='lexeno-personal-backup'||raw.version!==1||!['light','dark'].includes(raw.theme)||typeof raw.createdAt!=='string'||!Number.isFinite(Date.parse(raw.createdAt)))throw new LocalizedError('backup.invalidContent');
  // Retain the destination's notification authorization and timing. All learning
  // settings and the theme are restored; destination OS consent is not portable.
  // The encrypted payload is already parsed; avoid a second full JSON serialization on low-memory devices.
  if(!raw.data?.library||![1,2,3].includes(raw.data.library.schemaVersion))throw new LocalizedError('backup.unsupportedVersion');
  let validated:LocalData;try{validated=await validateLocal(raw.data)}catch{throw new LocalizedError('backup.invalidHistory')}
  return {data:personalData(withDeviceSettings(validated,current)),theme:raw.theme,createdAt:raw.createdAt};
 }catch(e){if(e instanceof LocalizedError)throw e;throw new LocalizedError('backup.invalidContent')}
 finally{plain.fill(0)}
}
