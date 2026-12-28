import {createCardSeeds,createLearningEngine,getPrompt,DEFAULT_POLICY,ENGINE_VERSION,SCHEDULER_VERSION,
 type Word,type CardSeed,type LearningEvent,type LearningPolicy,type LearningSnapshot,type ReviewEvent,type GradeName,type LearningEngine} from './lexora-learning-engine.ts';
export type {Word,GradeName};
export type Settings={reviewAlerts?:boolean;advancedGrades:boolean;reminderEnabled:boolean;reminderTime:string};
export type Journal={engineVersion:typeof ENGINE_VERSION;schedulerVersion:typeof SCHEDULER_VERSION;policy:LearningPolicy;seeds:CardSeed[];events:LearningEvent[]};
export type BackupData={schemaVersion:1;words:Word[];engine:Journal;settings:Settings};
export type Session={id:string;cardId:string|null;revealed:boolean;startedAt:string;reviewIds:string[];initialCount:number;finished:boolean};
export type LocalData={library:BackupData;session:Session|null};
export const nowISO=()=>new Date().toISOString();
export const uid=():string=>globalThis.crypto.randomUUID?.()??Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
export const newLocal=():LocalData=>({library:{schemaVersion:1,words:[],engine:{engineVersion:ENGINE_VERSION,schedulerVersion:SCHEDULER_VERSION,policy:{...DEFAULT_POLICY},seeds:[],events:[]},settings:{advancedGrades:false,reminderEnabled:false,reminderTime:'20:00'}},session:null});
export const backupSnapshot=(d:LocalData)=>d.library;
export function getWord(d:LocalData,id:string){return d.library.words.find(w=>w.id===id)}
export function snapshot(engine:LearningEngine,d:LocalData){return engine.replay(d.library.engine.seeds,d.library.engine.events)}
export function currentCard(s:LearningSnapshot,d:LocalData){return s.cards.find(c=>c.seed.id===d.session?.cardId)}
export function currentQueue(engine:LearningEngine,d:LocalData,at=nowISO()){return engine.buildQueue(snapshot(engine,d),at)}
function withEvents(d:LocalData,s:LearningSnapshot):LocalData{return {...d,library:{...d.library,engine:{...d.library.engine,events:[...s.events]}}}}
function nextSession(engine:LearningEngine,d:LocalData,s:ReturnType<LearningEngine['replay']>,at:string,session:Session):Session{
 const next=engine.buildQueue(s,at).items[0]?.card.seed.id??null;
 return {...session,cardId:next,revealed:false,finished:!next};
}
export function startSession(engine:LearningEngine,d:LocalData,at=nowISO()):LocalData{
 const s=snapshot(engine,d), q=engine.buildQueue(s,at);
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
 const s=engine.append(snapshot(engine,d),e);
 const next=withEvents(d,s);
 return {...next,session:nextSession(engine,next,s,at,{...session,reviewIds:[...session.reviewIds,eventId]})};
}
export function undo(engine:LearningEngine,d:LocalData,at=nowISO(),eventId=uid()):LocalData{
 const session=d.session;if(!session?.reviewIds.length)return d;
 const s=snapshot(engine,d),latest=s.activeReviews.at(-1)?.event;
 if(!latest||latest.id!==session.reviewIds.at(-1))throw new Error('Last review changed; cannot undo safely');
 const after=engine.append(s,{type:'undo',id:eventId,at,targetReviewId:latest.id});
 // Restore revealed state of the exact reviewed card. The next grade will validate eligibility again.
 return {...withEvents(d,after),session:{...session,cardId:latest.cardId,revealed:true,reviewIds:session.reviewIds.slice(0,-1),finished:false}};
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
 return {...next,library:{...next.library,words,engine:{...next.library.engine,seeds}}};
}
export function deleteWord(d:LocalData,id:string):LocalData{
 const next=removeCards(d,new Set(d.library.engine.seeds.filter(s=>s.wordId===id).map(s=>s.id)));
 return {...next,library:{...next.library,words:next.library.words.filter(w=>w.id!==id)}};
}
export function seedSamples(d:LocalData,at=nowISO()):LocalData{
 const samples=[{english:'Improve',persian:'بهبود دادن، بهتر شدن',example:'I want to improve my English.'},{english:'Curious',persian:'کنجکاو',example:'She is curious about the world.'},{english:'Reliable',persian:'قابل اعتماد',example:'She is a reliable friend.'}];
 return samples.reduce((v,s)=>saveWord(v,{...s,id:uid()},at),d);
}
export function updateSettings(d:LocalData,settings:Settings):LocalData{return {...d,library:{...d.library,settings}}}
export function localCount(engine:LearningEngine,d:LocalData,at=nowISO()){
 const s=snapshot(engine,d),q=engine.buildQueue(s,at);
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:d.library.engine.policy.timezone,year:'numeric',month:'2-digit',day:'2-digit'});
 const day=date.format(new Date(at)), reviewed=new Set(s.activeReviews.filter(r=>date.format(new Date(r.event.at))===day).map(r=>r.event.cardId)).size;
 const learned=new Set(s.cards.filter(c=>c.schedule.phase==='review').map(c=>c.seed.wordId)).size;
 return {s,q,reviewed,learned};
}
/** Validate untrusted library JSON, rebuilding real engine states before replacement. */
export async function validateBackup(value:unknown):Promise<BackupData>{
 if(!value||typeof value!=='object')throw new Error('Invalid backup');
 const d=value as BackupData;
 if(d.schemaVersion!==1||!Array.isArray(d.words)||!d.engine||!Array.isArray(d.engine.seeds)||!Array.isArray(d.engine.events)||!d.settings)throw new Error('Unsupported backup format');
 if(d.words.length>10000||d.engine.seeds.length>40000||d.engine.events.length>300000)throw new Error('Backup exceeds supported size');
 if(d.engine.engineVersion!==ENGINE_VERSION||d.engine.schedulerVersion!==SCHEDULER_VERSION||!d.engine.policy)throw new Error('Unsupported learning engine version');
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
 const e=await createLearningEngine(d.engine.policy);e.replay(d.engine.seeds,d.engine.events);
 return structuredClone(d);
}
export async function validateLocal(data:unknown):Promise<LocalData>{
 if(!data||typeof data!=='object')throw new Error('Invalid local data');
 const v=data as LocalData & {cloud?:BackupData};const library=await validateBackup(v.library??v.cloud); // migrate older local storage record
 let session=v.session;
 if(session){
  if(typeof session.id!=='string'||typeof session.finished!=='boolean'||typeof session.revealed!=='boolean'||!Array.isArray(session.reviewIds)||!Number.isInteger(session.initialCount)||session.initialCount<0||typeof session.startedAt!=='string'||!Number.isFinite(Date.parse(session.startedAt))||new Date(session.startedAt).toISOString()!==session.startedAt)throw new Error('Invalid local session');
  const reviewIds=new Set(library.engine.events.filter(e=>e.type==='review').map(e=>e.id));
  const undoneIds=new Set(library.engine.events.filter(e=>e.type==='undo').map(e=>e.targetReviewId));
  if(new Set(session.reviewIds).size!==session.reviewIds.length||session.reviewIds.some(id=>!reviewIds.has(id)||undoneIds.has(id)))throw new Error('Invalid session review references');
  if(session.cardId!==null&&!library.engine.seeds.some(s=>s.id===session!.cardId))session={...session,cardId:null,revealed:false,finished:false};
 }
 return {library,session};
}
