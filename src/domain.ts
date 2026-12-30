import {FALLBACK_ID,initialOrganization,validateOrganization,type Organization} from './categories.ts';
import {createCardSeeds,createLearningEngine,getPrompt,DEFAULT_POLICY,ENGINE_VERSION,SCHEDULER_VERSION,MAX_QUEUE_ITEMS,
 type Word,type CardSeed,type LearningEvent,type LearningPolicy,type LearningSnapshot,type ReviewEvent,type GradeName,type LearningEngine,type SchedulerId} from './lexora-learning-engine.ts';
export type {Word,GradeName};
// Keep advancedGrades in schema v3 for existing backups; the active scheduler now determines response options.
export type Settings={reviewAlerts?:boolean;advancedGrades:boolean;reminderEnabled:boolean;reminderTime:string};
export type Journal={engineVersion:typeof ENGINE_VERSION;schedulerId:SchedulerId;policy:LearningPolicy;seeds:CardSeed[];events:LearningEvent[]};
export type BackupData=Organization & {schemaVersion:3;words:Word[];engine:Journal;settings:Settings};
export type Session={id:string;cardId:string|null;revealed:boolean;startedAt:string;reviewIds:string[];initialCount:number;finished:boolean};
export type LocalData={library:BackupData;session:Session|null};
export const nowISO=()=>new Date().toISOString();
export const uid=():string=>globalThis.crypto.randomUUID?.()??Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
export const newLocal=():LocalData=>({library:{schemaVersion:3,...initialOrganization(),words:[],engine:{engineVersion:ENGINE_VERSION,schedulerId:'fsrs:7',policy:{...DEFAULT_POLICY},seeds:[],events:[]},settings:{advancedGrades:false,reminderEnabled:false,reminderTime:'20:00'}},session:null});
export const backupSnapshot=(d:LocalData)=>d.library;
export function getWord(d:LocalData,id:string){return d.library.words.find(w=>w.id===id)}
// Only cache journals prepared by the app: freeze their flat seeds/events so
// reference equality cannot hide an in-place mutation. Unprepared callers
// continue to get a fresh replay. Keep only the latest snapshot per engine.
const sealedArrays=new WeakSet<object>();
const snapshots=new WeakMap<object,{seeds:CardSeed[];events:LearningEvent[];value:LearningSnapshot}>();
function sealJournal(journal:Journal){
 for(const items of [journal.seeds,journal.events])if(!sealedArrays.has(items)){
  for(const item of items)Object.freeze(item);
  Object.freeze(items);sealedArrays.add(items);
 }
}
function cacheable(journal:Journal){return sealedArrays.has(journal.seeds)&&sealedArrays.has(journal.events)}
function rememberSnapshot(engine:object,journal:Journal,value:LearningSnapshot){
 if(cacheable(journal))snapshots.set(engine,{seeds:journal.seeds,events:journal.events,value});
}
export function snapshot<S extends LearningSnapshot>(engine:{schedulerId:SchedulerId;replay(seeds:CardSeed[],events:LearningEvent[]):S},d:LocalData):S{
 const journal=d.library.engine;
 if(engine.schedulerId!==journal.schedulerId)throw new Error('Scheduler mismatch');
 const cached=snapshots.get(engine);
 if(cached?.seeds===journal.seeds&&cached.events===journal.events)return cached.value as S;
 const value=engine.replay(journal.seeds,journal.events);
 rememberSnapshot(engine,journal,value);
 return value;
}
export function applyPreferences(d:LocalData,settings:Settings,limit:number,schedulerId:SchedulerId):LocalData{
 const old=d.library.engine;
 return {session:old.schedulerId===schedulerId?d.session:null,library:{...d.library,settings,
  engine:{...old,schedulerId,policy:{...old.policy,newCardsPerDay:limit}}}};
}
export async function prepareEngine(d:LocalData,previous?:LearningEngine,at=nowISO()):Promise<LearningEngine>{
 const {policy,schedulerId}=d.library.engine;
 const engine=previous?.schedulerId===schedulerId&&JSON.stringify(previous.policy)===JSON.stringify(policy)
  ?previous:await createLearningEngine(policy,schedulerId);
 sealJournal(d.library.engine);
 currentQueue(engine,d,at);
 return engine;
}
export function withDeviceSettings(source:LocalData,current:LocalData):LocalData{
 const {reviewAlerts,reminderEnabled,reminderTime}=current.library.settings;
 return {...source,library:{...source.library,settings:{...source.library.settings,reviewAlerts,reminderEnabled,reminderTime}}};
}
export function currentCard(s:LearningSnapshot,d:LocalData){return s.cards.find(c=>c.seed.id===d.session?.cardId)}
// Only fresh candidates are ranked. Keep an eligible paused card inside the daily
// selection even if a move put its word below the quota cutoff.
function freshOrder(d:LocalData,resume=true){
 const {categories,membership,engine}=d.library;
 if(categories.length===1&&!d.session?.cardId)return undefined;
 const ranks=new Map(categories.map((c,index)=>[c.id,index]));
 const order=new Map(Object.entries(membership).map(([id,category])=>[id,ranks.get(category)!]));
 const current=resume&&d.session?.cardId;
 if(current){
  const seed=engine.seeds.find(s=>s.id===current);
  if(seed)order.set(seed.wordId,-1);
 }
 return order;
}
// The UI and session must see the full eligible queue, not the engine's
// default 50-item preview. The engine still enforces the daily fresh budget.
export function currentQueue(engine:LearningEngine,d:LocalData,at=nowISO()){return engine.buildQueue(snapshot(engine,d),at,MAX_QUEUE_ITEMS,freshOrder(d))}
function withEvents(engine:LearningEngine,d:LocalData,s:LearningSnapshot):LocalData{
 const next={...d,library:{...d.library,engine:{...d.library.engine,events:[...s.events]}}};
 // append() already rebuilt and validated this exact event log. Reuse its
 // snapshot on persistence and render rather than replaying the same log.
 if(cacheable(d.library.engine)){
  sealJournal(next.library.engine);rememberSnapshot(engine,next.library.engine,s);
 }
 return next;
}
function nextSession(engine:LearningEngine,d:LocalData,s:LearningSnapshot,at:string,session:Session):Session{
 const next=engine.buildQueue(s,at,1,freshOrder(d,false)).items[0]?.card.seed.id??null;
 return {...session,cardId:next,revealed:false,finished:!next};
}
export function startSession(engine:LearningEngine,d:LocalData,at=nowISO()):LocalData{
 const s=snapshot(engine,d), q=engine.buildQueue(s,at,MAX_QUEUE_ITEMS,freshOrder(d));
 if(d.session){
  if(d.session.finished)return d;
  if(d.session.cardId&&q.items.some(x=>x.card.seed.id===d.session!.cardId))return d;
  return {...d,session:nextSession(engine,d,s,at,d.session)};
 }
 if(!q.items.length)return d;
 return {...d,session:{id:uid(),cardId:q.items[0]!.card.seed.id,revealed:false,startedAt:at,reviewIds:[],initialCount:q.items.length,finished:false}};
}
export function reveal(d:LocalData):LocalData{
 if(!d.session?.cardId||d.session.finished||d.session.revealed)return d;
 return {...d,session:{...d.session,revealed:true}};
}
export function grade(engine:LearningEngine,d:LocalData,rating:GradeName,at=nowISO(),eventId=uid()):LocalData{
 const session=d.session;
 if(!session?.cardId||!session.revealed||session.finished)throw new Error('Review must be revealed before rating');
 const e:ReviewEvent={type:'review',id:eventId,cardId:session.cardId,at,rating,assessment:'self'};
 const s=engine.append(snapshot(engine,d),e,freshOrder(d));
 const next=withEvents(engine,d,s);
 return {...next,session:nextSession(engine,next,s,at,{...session,reviewIds:[...session.reviewIds,eventId]})};
}
// Historical undo compatibility and replay regression fixtures only. The app does not expose a live undo action.
export function undo(engine:LearningEngine,d:LocalData,at=nowISO(),eventId=uid()):LocalData{
 const session=d.session;if(!session?.reviewIds.length)return d;
 const s=snapshot(engine,d),latest=s.activeReviews.at(-1)?.event;
 if(!latest||latest.id!==session.reviewIds.at(-1))throw new Error('Last review changed; cannot undo safely');
 const after=engine.append(s,{type:'undo',id:eventId,at,targetReviewId:latest.id});
 // Restore revealed state of the exact reviewed card. The next grade will validate eligibility again.
 return {...withEvents(engine,d,after),session:{...session,cardId:latest.cardId,revealed:true,reviewIds:session.reviewIds.slice(0,-1),finished:false}};
}
export function endSession(d:LocalData):LocalData{return {...d,session:null}}
function removeCards(d:LocalData,cardIds:Set<string>):LocalData{
 const removedReviews=new Set(d.library.engine.events.filter(e=>e.type==='review'&&cardIds.has(e.cardId)).map(e=>e.id));
 const events=d.library.engine.events.filter(e=>e.type==='review'?!removedReviews.has(e.id):!removedReviews.has(e.targetReviewId));
 const session=d.session;
 return {...d,library:{...d.library,engine:{...d.library.engine,seeds:d.library.engine.seeds.filter(s=>!cardIds.has(s.id)),events}},
  session:session?{...session,cardId:session.cardId&&cardIds.has(session.cardId)?null:session.cardId,
   revealed:session.cardId&&cardIds.has(session.cardId)?false:session.revealed,
   finished:session.cardId&&cardIds.has(session.cardId)?false:session.finished,
   reviewIds:session.reviewIds.filter(id=>!removedReviews.has(id))}:null};
}
export function testedContentChanged(a:Word,b:Word){
 return a.english.trim()!==b.english.trim()||a.persian.trim()!==b.persian.trim()
 ||JSON.stringify(a.englishAlternatives??[])!==JSON.stringify(b.englishAlternatives??[])
 ||JSON.stringify(a.persianAlternatives??[])!==JSON.stringify(b.persianAlternatives??[]);
}
export function saveWord(d:LocalData,word:Word,at=nowISO(),resetConfirmed=false):LocalData{
 const old=getWord(d,word.id);
 const edited=old?{...word}:word;
 let next=d;
 if(old&&testedContentChanged(old,edited)){
  if(!resetConfirmed)throw new Error('Meaning or term changed; confirm reset of the review history');
  next=removeCards(next,new Set(next.library.engine.seeds.filter(s=>s.wordId===old.id).map(s=>s.id)));
 }else if(old){
  const kinds=new Set(createCardSeeds(edited,at).map(s=>s.kind));
  const changedKinds=new Set<string>();
  if(JSON.stringify(old.cloze??null)!==JSON.stringify(edited.cloze??null))changedKinds.add('context');
  if(old.audioRef!==edited.audioRef)changedKinds.add('listening');
  next=removeCards(next,new Set(next.library.engine.seeds.filter(s=>s.wordId===old.id&&(!kinds.has(s.kind)||changedKinds.has(s.kind))).map(s=>s.id)));
 }
 const existingIds=new Set(next.library.engine.seeds.map(s=>s.id));
 const seeds=[...next.library.engine.seeds,...createCardSeeds(edited,at).filter(s=>!existingIds.has(s.id))];
 const words=old?next.library.words.map(w=>w.id===old.id?edited:w):[edited,...next.library.words];
 const membership=old?next.library.membership:{...next.library.membership,[word.id]:FALLBACK_ID};
 return {...next,library:{...next.library,words,membership,engine:{...next.library.engine,seeds}}};
}
export function deleteWord(d:LocalData,id:string):LocalData{
 const next=removeCards(d,new Set(d.library.engine.seeds.filter(s=>s.wordId===id).map(s=>s.id)));
 const membership={...next.library.membership};
 delete membership[id];
 return {...next,library:{...next.library,membership,words:next.library.words.filter(w=>w.id!==id)}};
}
export function seedSamples(d:LocalData,at=nowISO()):LocalData{
 const samples=[{english:'Improve',persian:'بهبود دادن، بهتر شدن',example:'I want to improve my English.'},{english:'Curious',persian:'کنجکاو',example:'She is curious about the world.'},{english:'Reliable',persian:'قابل اعتماد',example:'She is a reliable friend.'}];
 return samples.reduce((v,s)=>saveWord(v,{...s,id:uid()},at),d);
}
export function localCount(engine:LearningEngine,d:LocalData,at=nowISO()){
 const s=snapshot(engine,d),q=engine.buildQueue(s,at,MAX_QUEUE_ITEMS,freshOrder(d));
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:d.library.engine.policy.timezone,year:'numeric',month:'2-digit',day:'2-digit'});
 const day=date.format(new Date(at)), reviewed=new Set(s.activeReviews.filter(r=>date.format(new Date(r.event.at))===day).map(r=>r.event.cardId)).size;
 const learned=new Set(s.cards.filter(c=>c.schedule.phase==='review').map(c=>c.seed.wordId)).size;
 return {s,q,reviewed,learned};
}
/** Validate untrusted library JSON, rebuilding real engine states before replacement. */
export async function validateBackup(value:unknown):Promise<BackupData>{
 if(!value||typeof value!=='object')throw new Error('Invalid backup');
 const raw=value as {schemaVersion?:unknown;engine?:Record<string,unknown>};
 if(!raw.engine||typeof raw.engine!=='object')throw new Error('Unsupported learning engine');
 // v1 had one pinned FSRS version. v2 stores a versioned method ID instead.
 const legacy=raw.schemaVersion===1||raw.schemaVersion===2;
 if(legacy&&('categories' in value||'membership' in value))throw new Error('Unexpected legacy category data');
 let source:unknown;
 if(raw.schemaVersion===1){
  const {schedulerVersion,...journal}=raw.engine;
  if(schedulerVersion!==SCHEDULER_VERSION||'schedulerId' in journal)throw new Error('Unsupported legacy scheduler');
  source={...value,engine:{...journal,schedulerId:'fsrs:7'}};
 }else if((raw.schemaVersion===2||raw.schemaVersion===3)&&!('schedulerVersion' in raw.engine)){
  source=value;
 }else throw new Error('Unsupported backup format');
 const d=source as BackupData;
 if(!Array.isArray(d.words)||!d.engine||!Array.isArray(d.engine.seeds)||!Array.isArray(d.engine.events)||!d.settings)throw new Error('Unsupported backup format');
 if(d.words.length>10000||d.engine.seeds.length>40000||d.engine.events.length>300000)throw new Error('Backup exceeds supported size');
 if(d.engine.engineVersion!==ENGINE_VERSION||!['fsrs:7','sm2:1','leitner:1'].includes(d.engine.schedulerId)||!d.engine.policy||typeof d.engine.policy.timezone!=='string'||Object.keys(DEFAULT_POLICY).some(k=>!Object.hasOwn(d.engine.policy,k)))throw new Error('Unsupported learning engine version');
 if(typeof d.settings.reminderTime!=='string')throw new Error('Invalid reminder time');
 if(d.settings.reviewAlerts!==undefined&&typeof d.settings.reviewAlerts!=='boolean')throw new Error('Invalid alerts');
 if(typeof d.settings.advancedGrades!=='boolean'||typeof d.settings.reminderEnabled!=='boolean'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.settings.reminderTime))throw new Error('Invalid settings');
 const seen=new Set<string>();
 const seedMap=new Map<string,CardSeed[]>();
 for(const seed of d.engine.seeds){const list=seedMap.get(seed.wordId)??[];list.push(seed);seedMap.set(seed.wordId,list)}
 for(const w of d.words){
  if(!w||typeof w.id!=='string'||seen.has(w.id))throw new Error('Invalid word ID');
  seen.add(w.id);
  if(typeof w.english!=='string'||w.english.length>120||typeof w.persian!=='string'||w.persian.length>160)throw new Error('Invalid word');
  if(w.audioRef!==undefined&&w.audioRef!=='tts://en-US')throw new Error('Unsupported audio reference; only device-local speech is available');
  for(const [text,max] of [[w.example,300],[w.exampleTranslation,300],[w.ipa,80]] as const)if(text!==undefined&&(typeof text!=='string'||text.length>max))throw new Error('Invalid optional word field');
  for(const answers of [w.englishAlternatives,w.persianAlternatives,w.cloze?.answers])if(answers!==undefined&&(!Array.isArray(answers)||answers.length>50||answers.some(a=>typeof a!=='string'||a.length>300)))throw new Error('Invalid answer aliases');
  if(w.cloze&&(typeof w.cloze.sentence!=='string'||w.cloze.sentence.length>300))throw new Error('Invalid cloze');
  const actual=seedMap.get(w.id)??[];
  const expected=createCardSeeds(w,actual[0]?.createdAt??nowISO());
  if(actual.length!==expected.length||expected.some(x=>!actual.find(a=>a.id===x.id)))throw new Error('Word and card state mismatch');
  for(const seed of actual)getPrompt(w,seed);
 }
 if(d.engine.seeds.some(s=>!seen.has(s.wordId)))throw new Error('Unlinked card');
 const migrated:BackupData=legacy?{...d,schemaVersion:3,...initialOrganization(seen)}:d;
 validateOrganization(migrated,seen);
 const e=await createLearningEngine(d.engine.policy,d.engine.schedulerId);e.replay(d.engine.seeds,d.engine.events);
 return structuredClone(migrated);
}
export async function validateLocal(data:unknown):Promise<LocalData>{
 if(!data||typeof data!=='object')throw new Error('Invalid local data');
 const v=data as LocalData & {cloud?:BackupData};const library=await validateBackup('library' in data?v.library:v.cloud); // migrate older local storage record
 let session=v.session;
 if(session!==null&&(!session||typeof session!=='object'))throw new Error('Invalid local session');
 if(session){
  if(typeof session.id!=='string'||typeof session.finished!=='boolean'||typeof session.revealed!=='boolean'||!Array.isArray(session.reviewIds)||!Number.isInteger(session.initialCount)||session.initialCount<0||typeof session.startedAt!=='string'||!Number.isFinite(Date.parse(session.startedAt))||new Date(session.startedAt).toISOString()!==session.startedAt)throw new Error('Invalid local session');
  const reviewIds=new Set(library.engine.events.filter(e=>e.type==='review').map(e=>e.id));
  const undoneIds=new Set(library.engine.events.filter(e=>e.type==='undo').map(e=>e.targetReviewId));
  if(new Set(session.reviewIds).size!==session.reviewIds.length||session.reviewIds.some(id=>!reviewIds.has(id)||undoneIds.has(id)))throw new Error('Invalid session review references');
  if(session.cardId!==null&&!library.engine.seeds.some(s=>s.id===session!.cardId))throw new Error('Invalid session card');
 }
 return {library,session};
}
