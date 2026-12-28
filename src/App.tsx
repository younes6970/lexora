import {CategoryManager,CategorySelect,Vocabulary} from './Vocabulary.tsx';
import {FALLBACK_ID,moveWords,type Category} from './categories.ts';
import {useCallback,useEffect,useMemo,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {App as NativeApp} from '@capacitor/app';
import {type SchedulerId,getPrompt,type LearningEngine,type GradeName,type Prompt} from './lexora-learning-engine.ts';
import {type LocalData,type Word,type Settings,nowISO,uid,newLocal,validateLocal,localCount,currentCard,startSession,reveal,grade,undo,endSession,saveWord,deleteWord,testedContentChanged,seedSamples,applyPreferences,prepareEngine,withDeviceSettings,backupSnapshot} from './domain.ts';
import {loadLocal,saveLocal,loadBackup,LocalConflict,type RecordData} from './storage.ts';
import {exportBackup,importBackupFile} from './backup.ts';
import {prepareAlerts,watchAlerts,testAlert} from './alerts.ts';
import {scheduleReminder,cancelReminder} from './reminders.ts';

const fa=(n:number)=>new Intl.NumberFormat('fa-IR').format(n);
const message=(e:unknown)=>e instanceof Error?e.message:'خطای ناشناخته';
const modeName={recognition:'انگلیسی به فارسی',production:'فارسی به انگلیسی',listening:'شنیداری',context:'جمله'};
const gradeLabel:Record<GradeName,string>={again:'یادم نبود',good:'یادم بود',hard:'سخت بود',easy:'خیلی آسان بود'};
function relative(at:string|null,now:string):string{
 if(!at)return 'بعداً';
 const delta=Math.max(0,Date.parse(at)-Date.parse(now)),minutes=Math.ceil(delta/60_000);
 if(minutes<1)return 'هم‌اکنون';
 if(minutes<60)return 'حدود '+fa(minutes)+' دقیقه دیگر';
 if(minutes<1440)return 'حدود '+fa(Math.ceil(minutes/60))+' ساعت دیگر';
 return 'حدود '+fa(Math.ceil(minutes/1440))+' روز دیگر';
}
type IconName='settings'|'home'|'words'|'speaker';
function Icon({name}:{name:IconName}){return <svg aria-hidden="true" viewBox="0 0 24 24">{name==='settings'?<><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="7"/></>:name==='home'?<path d="M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z"/>:name==='words'?<><rect x="4" y="3" width="13" height="17" rx="2"/><path d="M8 7h5m-5 4h5m5-4h2v14H7"/></>:<path d="M3 9h4l5-4v14l-5-4H3zM16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>}</svg>}
function Sheet({children,onClose,title}:{children:ReactNode;onClose:()=>void;title:string}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();return()=>{if(d?.open)d.close()}},[]);
 return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();onClose()}}><div className="sheet"><div className="handle"/><div className="sheet-head"><h2>{title}</h2><button className="icon" type="button" aria-label="بستن" onClick={onClose}>×</button></div>{children}</div></dialog>
}
function WordEditor({categories,initialCategory,word,onClose,onSave,onDelete,busy}:{categories:readonly Category[];initialCategory:string;word:Word|undefined;onClose:()=>void;onSave:(w:Word,reset:boolean,category:string)=>Promise<void>;onDelete:(id:string)=>Promise<void>;busy:boolean}){
 const [category,setCategory]=useState(initialCategory);
 const contentEdited=useRef(false);
 const [english,setEnglish]=useState(word?.english??''),[persian,setPersian]=useState(word?.persian??''),[example,setExample]=useState(word?.example??''),[exampleTranslation,setExampleTranslation]=useState(word?.exampleTranslation??''),[ipa,setIpa]=useState(word?.ipa??''),[cloze,setCloze]=useState(word?.cloze?.sentence??''),[clozeAnswers,setClozeAnswers]=useState(word?.cloze?.answers.join('، ')??''),[listening,setListening]=useState(!!word?.audioRef),[enAliases,setEnAliases]=useState(word?.englishAlternatives?.join('، ')??''),[faAliases,setFaAliases]=useState(word?.persianAlternatives?.join('، ')??'');
 const [error,setError]=useState('');
 const alternatives=(s:string)=>s.split(/[،;\n]/).map(s=>s.trim()).filter(Boolean);
 async function submit(e:FormEvent){e.preventDefault();setError('');
  if(!english.trim()||!persian.trim())return;
  if(word&&!contentEdited.current){
   try{await onSave(word,false,category)}catch(e){setError(message(e))}
   return;
  }
  const w:Word={id:word?.id??uid(),english:english.trim(),persian:persian.trim(),
    ...(example.trim()?{example:example.trim()}:{}),...(exampleTranslation.trim()?{exampleTranslation:exampleTranslation.trim()}:{}),...(ipa.trim()?{ipa:ipa.trim()}:{}),
    ...(listening?{audioRef:'tts://en-US'}:{}),...(cloze.trim()?{cloze:{sentence:cloze.trim(),answers:alternatives(clozeAnswers)}}:{}),
    ...(enAliases.trim()?{englishAlternatives:alternatives(enAliases)}:{}),...(faAliases.trim()?{persianAlternatives:alternatives(faAliases)}:{})};
  if((!!cloze.trim())!==(!!clozeAnswers.trim())){setError('برای تمرین جای خالی، جمله و پاسخ هر دو ضروری هستند.');return}
  let reset=false;if(word&&testedContentChanged(word,w)){reset=window.confirm('با تغییر واژه یا معنی، سابقه تمرین این واژه بازنشانی می‌شود. ادامه؟');if(!reset)return}
  try{await onSave(w,reset,category)}catch(e){setError(message(e))}
 }
 return <Sheet title={word?'ویرایش واژه':'واژه جدید'} onClose={onClose}>
 <form onSubmit={submit} onChange={e=>{if(!(e.target instanceof HTMLSelectElement))contentEdited.current=true}}>
 <label htmlFor="term">واژه یا عبارت انگلیسی</label><input id="term" placeholder="e.g. improve" value={english} onChange={e=>setEnglish(e.target.value)} dir="ltr" required autoComplete="off" maxLength={120}/>
 <label htmlFor="meaning">معنی فارسی</label><input id="meaning" placeholder="مثلاً بهتر شدن" value={persian} onChange={e=>setPersian(e.target.value)} required autoComplete="off" maxLength={160}/>
 {categories.length>1&&<label>دستهٔ واژه<CategorySelect categories={categories} label="دستهٔ واژه" value={category} onChange={setCategory}/></label>}
 <details><summary>جزئیات اختیاری</summary>
 <label htmlFor="example">مثال انگلیسی</label><input id="example" dir="ltr" placeholder="I want to improve my English." value={example} onChange={e=>setExample(e.target.value)} maxLength={300}/>
 <label htmlFor="translation">ترجمه مثال</label><input id="translation" value={exampleTranslation} onChange={e=>setExampleTranslation(e.target.value)} maxLength={300}/>
 <label htmlFor="ipa">تلفظ (IPA)</label><input id="ipa" dir="ltr" value={ipa} onChange={e=>setIpa(e.target.value)} maxLength={80}/>
 <label htmlFor="enAliases">پاسخ‌های انگلیسی جایگزین (با «،» جدا کن)</label><input id="enAliases" dir="ltr" value={enAliases} onChange={e=>setEnAliases(e.target.value)} maxLength={350}/>
 <label htmlFor="faAliases">معنی‌های جایگزین</label><input id="faAliases" value={faAliases} onChange={e=>setFaAliases(e.target.value)} maxLength={350}/>
 <label className="check-label"><input type="checkbox" checked={listening} onChange={e=>setListening(e.target.checked)}/> تمرین شنیداری با تلفظ دستگاه</label><p className="thin">صدای محلی اولویت دارد. در نبود آن مرورگر ممکن است واژه را برای تلفظ آنلاین ارسال کند.</p>
 <label htmlFor="cloze">تمرین جای خالی</label><input id="cloze" dir="ltr" placeholder="I want to ___ my English." value={cloze} onChange={e=>setCloze(e.target.value)} maxLength={300}/>
 <label htmlFor="clozeAnswers">پاسخ جای خالی</label><input id="clozeAnswers" dir="ltr" placeholder="improve" value={clozeAnswers} onChange={e=>setClozeAnswers(e.target.value)} maxLength={300}/>
 </details>
 {error&&<p role="alert" className="error">{error}</p>}
 <button type="submit" className="primary" disabled={busy||!english.trim()||!persian.trim()}>ذخیره واژه</button>
 {word&&<button type="button" className="quiet danger" disabled={busy} onClick={()=>{if(window.confirm('واژه و تمام سابقه تمرین آن حذف شود؟'))void onDelete(word.id)}}>حذف واژه</button>}
 </form></Sheet>
}
function BackupPane({data,busy,onReplace,onRestore,notify}:{data:LocalData;busy:boolean;onReplace:(data:LocalData)=>Promise<boolean>;onRestore:()=>Promise<void>;notify:(s:string)=>void}){
 const input=useRef<HTMLInputElement>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const locked=busy||loading;
 async function handle(action:()=>Promise<void>){if(locked)return;setLoading(true);setError('');try{await action()}catch(e){setError(message(e))}finally{setLoading(false)}}
 async function receive(file:File){await handle(async()=>{
  const next=await importBackupFile(file,data);
  if(!window.confirm('نسخه پشتیبان شامل '+fa(next.library.words.length)+' واژه است. داده‌های این دستگاه با آن جایگزین شوند؟ نسخه فعلی را محلی نگه می‌داریم.'))return;
  if(await onReplace(next))notify('نسخه پشتیبان بازیابی شد.');
 })}
 return <details className="backup-pane"><summary>پشتیبان‌گیری و انتقال واژه‌ها</summary>
 <p className="thin">همه واژه‌ها، سابقه تمرین و تنظیمات روی دستگاه ذخیره می‌شوند. فایل JSON پشتیبان را در جای امن نگه دار؛ فقط با انتخاب خودت منتقل می‌شود.</p>
 <button className="primary" type="button" disabled={locked} onClick={()=>void handle(async()=>{await exportBackup(data);notify('فایل پشتیبان آماده شد.')})}>خروجی فایل JSON</button>
 <input ref={input} type="file" accept=".json,application/json" aria-label="انتخاب فایل پشتیبان" hidden onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void receive(file)}}/>
 <button className="secondary spaced" type="button" disabled={locked} onClick={()=>input.current?.click()}>وارد کردن فایل پشتیبان</button>
 <button className="quiet" type="button" disabled={locked} onClick={()=>void handle(onRestore)}>بازگردانی نسخه محلی قبلی</button>
 {error&&<p role="alert" className="error">{error}</p>}
 </details>
}
const methods = [
 {id:'fsrs:7',title:'هوشمند (FSRS-7) — پیشنهادی',hint:'زمان مرور هر کارت را با توجه به سابقهٔ پاسخ‌هایت تنظیم می‌کند.'},
 {id:'sm2:1',title:'کلاسیک (SM-2)',hint:'هرچه پاسخ آسان‌تر باشد، فاصلهٔ مرورهای بعدی بیشتر می‌شود.'},
 {id:'leitner:1',title:'جعبه لایتنر (Leitner)',hint:'با پاسخ درست یک جعبه جلو می‌روی و با فراموشی به جعبهٔ اول برمی‌گردی.'},
] as const;
function SettingsSheet({data,onClose,onSave,onReplace,onRestore,notify,busy}:{data:LocalData;onClose:()=>void;onSave:(settings:Settings,limit:number,method:SchedulerId)=>Promise<void>;onReplace:(data:LocalData)=>Promise<boolean>;onRestore:()=>Promise<void>;notify:(s:string)=>void;busy:boolean}){
 const [method,setMethod]=useState(data.library.engine.schedulerId);
 const [prefs,setPrefs]=useState(data.library.settings),[limit,setLimit]=useState(data.library.engine.policy.newCardsPerDay),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const native=Capacitor.isNativePlatform();
 async function handle(e:FormEvent){e.preventDefault();
 if(busy||saving)return;
 if(method!==data.library.engine.schedulerId){
  const sessionWarning=data.session?' جلسهٔ فعلی پایان می‌یابد و پاسخ‌های ثبت‌شده باقی می‌مانند.':'';
  if(!window.confirm('زمان مرورهای بعدی دوباره محاسبه می‌شود. واژه‌ها و سابقهٔ مرور حفظ می‌شوند.'+sessionWarning+' روش مرور تغییر کند؟')){
   setMethod(data.library.engine.schedulerId);return;
  }
 }
 setError('');setSaving(true);
 const changed=native&&(prefs.reminderEnabled!==data.library.settings.reminderEnabled||(prefs.reminderEnabled&&prefs.reminderTime!==data.library.settings.reminderTime));
 try{if(prefs.reviewAlerts&&!data.library.settings.reviewAlerts)await prepareAlerts();
 if(changed){if(prefs.reminderEnabled)await scheduleReminder(prefs.reminderTime);else await cancelReminder()}
  await onSave(prefs,limit,method);
 }catch(e){if(changed){try{if(data.library.settings.reminderEnabled)await scheduleReminder(data.library.settings.reminderTime);else await cancelReminder()}catch{setError(message(e)+'؛ وضعیت اعلان را دوباره بررسی کن.');setSaving(false);return}}setError(message(e))}finally{setSaving(false)}}
 return <Sheet title="تنظیمات" onClose={onClose}>
 <form onSubmit={handle}>
 <fieldset className="methods" disabled={saving||busy}>
 <legend>روش مرور</legend>
 {methods.map(({id,title,hint})=><label key={id} className="method">
 <input type="radio" name="scheduler" value={id} checked={method===id} onChange={()=>setMethod(id)}/>
 <span><strong>{title}</strong><small>{hint}</small></span></label>)}
 </fieldset>
 <label htmlFor="new-limit">حداکثر کارت جدید در روز</label><input id="new-limit" type="number" min={0} max={100} value={limit} onChange={e=>setLimit(Number(e.target.value))} required/>
 {method==='leitner:1'?<p className="thin">لایتنر دو گزینه دارد. تنظیم چهار درجه برای روش‌های دیگر حفظ می‌شود.</p>:
 <label className="check-label"><input type="checkbox" checked={prefs.advancedGrades} onChange={e=>setPrefs(v=>({...v,advancedGrades:e.target.checked}))}/> چهار درجه به جای دو گزینه ساده</label>}
 <label className="check-label"><input type="checkbox" checked={!!prefs.reviewAlerts} onChange={e=>setPrefs({...prefs,reviewAlerts:e.target.checked})}/> اعلان هنگام رسیدن زمان مرور کارت</label>
 <p className="thin">با ذخیره، اجازهٔ اعلان خواسته می‌شود. برای صدا و نمایش بالای صفحه، اعلان‌ها را در تنظیمات گوشی روی حالت صدادار بگذار.</p>
 {!native&&<p className="thin">در آیفون از صفحهٔ اصلی اجرا کن. برای دریافت در پس‌زمینه، زمان‌های مرور و اشتراک اعلان به سرور مجهز به Web Push ارسال می‌شود. بدون این سرویس برنامه را باز نگه دار.</p>}
 <button type="button" className="secondary" onClick={()=>void testAlert().catch(e=>setError(message(e)))}>آزمایش اعلان</button>
 <div>آزمایش تلفظ انگلیسی <Speak term="Hello" notify={setError}/></div>
 {native&&<label className="check-label"><input type="checkbox" checked={native&&prefs.reminderEnabled} onChange={e=>setPrefs(v=>({...v,reminderEnabled:e.target.checked}))}/> یادآوری روزانه</label>}
 {native?<><label htmlFor="reminder-time">ساعت یادآوری</label><input id="reminder-time" type="time" value={prefs.reminderTime} onChange={e=>setPrefs(v=>({...v,reminderTime:e.target.value}))}/></>:null}
 {error&&<p role="alert" className="error">{error}</p>}
 <button className="primary" type="submit" disabled={busy||saving}>ذخیره تنظیمات</button>
 </form>
 <BackupPane data={data} busy={busy||saving} onReplace={onReplace} onRestore={onRestore} notify={notify}/>
 </Sheet>
}
const deviceSpeech=registerPlugin<{speak(options:{term:string}):Promise<void>}>('DeviceSpeech');
function Speak({term,notify}:{term:string;notify:(s:string)=>void}){
 return <button type="button" className="listen" aria-label="پخش تلفظ" onClick={e=>{e.stopPropagation();
  if(Capacitor.getPlatform()==='android'){void deviceSpeech.speak({term}).catch(()=>notify('موتور گفتار و صدای انگلیسی را در تنظیمات دستگاه نصب کن.'));return}
  if(!('speechSynthesis' in window)||typeof SpeechSynthesisUtterance==='undefined'){notify('تلفظ دستگاه در دسترس نیست.');return}
  try{
   const voices=speechSynthesis.getVoices().filter(v=>/^en([-_]|$)/i.test(v.lang));
   const voice=voices.find(v=>v.localService&&/^en[-_]US$/i.test(v.lang))??voices.find(v=>v.localService)??voices[0];
   const u=new SpeechSynthesisUtterance(term);
   u.lang=voice?.lang??'en-US';
   if(voice)u.voice=voice;
   u.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))notify('پخش نشد. صدای انگلیسی و موتور گفتار دستگاه را بررسی کن.')};
   speechSynthesis.cancel();
   if(speechSynthesis.paused)speechSynthesis.resume();
   speechSynthesis.speak(u);
  }catch{notify('پخش تلفظ ممکن نیست.')}
 }}><Icon name="speaker"/></button>
}

export default function App(){
 const [filter,setFilter]=useState(''),[managing,setManaging]=useState(false);
 const [record,setRecord]=useState<RecordData|null>(null),[engine,setEngine]=useState<LearningEngine|null>(null),[fatal,setFatal]=useState(''),[tab,setTab]=useState<'today'|'words'>('today'),[editor,setEditor]=useState<string|null|undefined>(undefined),[settings,setSettings]=useState(false),[reviewOpen,setReviewOpen]=useState(false),[search,setSearch]=useState(''),[toast,setToast]=useState(''),[busy,setBusy]=useState(false),[clock,setClock]=useState(nowISO);
 const recordRef=useRef<RecordData|null>(null),engineRef=useRef<LearningEngine|null>(null),lock=useRef(false),toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const notify=useCallback((s:string)=>{setToast(s);if(toastTimer.current)clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(''),3600)},[]);
 useEffect(()=>{let mounted=true;void(async()=>{try{const r=await loadLocal(),data=await validateLocal(r.data),eng=await prepareEngine(data);if(!mounted)return;
  recordRef.current={...r,data};engineRef.current=eng;setRecord(recordRef.current);setEngine(eng);setClock(nowISO());
 }catch(e){if(mounted)setFatal(message(e))}})();return()=>{mounted=false}},[]);
 useEffect(()=>{const timer=setInterval(()=>setClock(nowISO()),20_000);const refresh=()=>setClock(nowISO());window.addEventListener('focus',refresh);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh)}},[]);
 useEffect(()=>{if(!Capacitor.isNativePlatform())return;let remove:undefined|(()=>void);let cancelled=false;
  void NativeApp.addListener('backButton',()=>{if(editor!==undefined)setEditor(undefined);else if(managing)setManaging(false);else if(settings)setSettings(false);else if(reviewOpen){setReviewOpen(false);setTab('today')}else if(tab==='words')setTab('today');else void NativeApp.minimizeApp()}).then(handle=>{if(cancelled)void handle.remove();else remove=()=>void handle.remove()});
  return()=>{cancelled=true;remove?.()};
 },[editor,managing,settings,reviewOpen,tab]);
 async function commit(change:(d:LocalData,e:LearningEngine)=>LocalData,backup=false):Promise<boolean>{
  if(lock.current||!recordRef.current||!engineRef.current)return false;
  lock.current=true;setBusy(true);
  try{
   const current=recordRef.current,oldEngine=engineRef.current;
   const next=change(current.data,oldEngine);
   if(next===current.data)return true;
   const eng=await prepareEngine(next,oldEngine);
   const saved=await saveLocal(current.revision,next,backup);
   recordRef.current=saved;engineRef.current=eng;setRecord(saved);setEngine(eng);setClock(nowISO());return true;
  }catch(e){
   if(e instanceof LocalConflict){setFatal('داده‌ها در پنجره دیگری تغییر کرده‌اند. برای ادامه صفحه را دوباره بارگذاری کنید.')}
   notify('تغییر ذخیره نشد: '+message(e));return false;
  }finally{lock.current=false;setBusy(false)}
 }
 const stats=useMemo(()=>{if(record&&engine){try{return localCount(engine,record.data,clock)}catch{return null}}return null},[record,engine,clock]);
 useEffect(()=>{window.speechSynthesis?.getVoices()},[]);
 const alerts=record?.data.library.settings.reviewAlerts;
 const times=useMemo(()=>{
  if(!record||!engine||!alerts)return '';
  try{return localCount(engine,record.data,nowISO()).q.reviewTimes.join(',')}catch{return undefined}
 },[record,engine,alerts]);
 useEffect(()=>{
  if(times===undefined||alerts===undefined)return;
  return watchAlerts(alerts,times?times.split(',').map(Number):[],notify,()=>setClock(nowISO()));
 },[alerts,times,notify]);
 if(fatal)return <div className="app"><header><div className="brand">lexora.</div></header><main><h1>داده‌ها در دسترس نیستند</h1><p role="alert" className="error">{fatal}</p><p>برای جلوگیری از حذف داده‌ها، چیزی جایگزین نشده است.</p><button className="primary" onClick={()=>location.reload()}>تلاش مجدد</button></main></div>;
 if(!record||!engine)return <div className="app"><header><div className="brand">lexora<span>.</span></div></header><main><p role="status">در حال بارگذاری دفترچه…</p></main></div>;
 const data=record.data,session=data.session,q=stats?.q,snap=stats?.s,card=snap&&currentCard(snap,data),word=data.library.words.find(w=>w.id===card?.seed.wordId),prompt:Prompt|undefined=card&&word?getPrompt(word,card.seed):undefined;
 const advanced=engine.schedulerId!=='leitner:1'&&data.library.settings.advancedGrades;
 const available=q?.items.length??0,reviewed=stats?.reviewed??0;
 const activeFilter=data.library.categories.some(c=>c.id===filter)?filter:'';
 const hasSession=!!session;
 const canResume=!!session&&(!session.finished||session.reviewIds.length>0);
 const start=async()=>{if(toastTimer.current)clearTimeout(toastTimer.current);setToast('');if(await commit((d,e)=>startSession(e,d)))if(recordRef.current?.data.session){setReviewOpen(true);setTab('today')}};
 const pause=()=>{setReviewOpen(false);setTab('today')};
 const finish=async()=>{if(await commit(d=>endSession(d))){setReviewOpen(false);setTab('today')}};
 const doGrade=async(name:GradeName)=>{if(toastTimer.current)clearTimeout(toastTimer.current);setToast('');await commit((d,e)=>{if(d!==data||e!==engine)throw new Error('کارت تغییر کرده است.');return grade(e,d,name)})};
 const doUndo=async()=>{if(await commit((d,e)=>undo(e,d)))notify('آخرین پاسخ بازگردانده شد.')};
 let preview:Readonly<Record<GradeName,string>>|undefined;
 if(card&&snap&&session?.revealed){try{preview=engine.preview(snap,card.seed.id,clock)}catch{}}
 const selectedWord=data.library.words.find(w=>w.id===editor);
 const backupReplace=async(next:LocalData)=>commit(()=>next,true);
 const restoreBackup=async()=>{try{const backup=await loadBackup();if(!backup){notify('نسخه محلی قبلی وجود ندارد.');return}if(!window.confirm('نسخه محلی قبلی جایگزین داده فعلی شود؟'))return;
  const restored=withDeviceSettings(await validateLocal(backup.data),data);if(await commit(()=>restored,true))notify('نسخه محلی قبلی بازگردانده شد.');
 }catch(e){notify(message(e))}};
 return <><div className="app">
 <header><button className="icon" aria-label="تنظیمات" onClick={()=>setSettings(true)}><Icon name="settings"/></button><div className="brand">lexora<span>.</span></div></header>
 <main>{tab==='today'?<>
 <div className="eyebrow">مرور روزانه</div><h1 className="title">امروز، یه قدم جلوتر.</h1><p className="sub">کلمه‌ها رو به حافظه‌ات بسپار.</p>
 <section className="hero"><div className="hero-top"><span className="chip">{canResume?'تمرین نیمه‌تمام':'آماده مرور'}</span><span className="thin light">EN / فارسی</span></div><div className="hero-figure"><div><div className="due">{fa(available)}</div><h2>کارت برای مرور</h2><p>{available?'چند دقیقه تمرین':q?.nextDueAt?'مرور بعدی '+relative(q.nextDueAt,clock):data.library.words.length?'فعلاً کارت آماده‌ای نیست':'با ثبت اولین واژه شروع کن.'}</p></div><div className="card-art" aria-hidden="true"><span>Aa</span></div></div><button className="primary" disabled={busy||(!available&&!canResume)} onClick={()=>void start()}>{canResume?'ادامه تمرین':'شروع مرور'}</button></section>
 <button className="small-action" onClick={()=>setEditor(null)}><span><b>یه کلمه جدید یاد گرفتی؟</b><small>واژه و معنی؛ همین دو تا.</small></span><span className="plus">+</span></button>
 <div className="progress-info"><b>مرورهای امروز</b><span>{fa(reviewed)} کارت</span></div><div className="track" role="progressbar" aria-label="مرورهای امروز" aria-valuenow={Math.min(100,Math.round(reviewed/10*100))} aria-valuemin={0} aria-valuemax={100}><i style={{width:Math.min(100,reviewed/10*100)+'%'}}/></div>
 {!stats&&<p className="error" role="alert">زمان دستگاه را بررسی کن؛ تاریخ مرورها باید صحیح باشد.</p>}
 {!data.library.words.length&&<button className="quiet sample-button" disabled={busy} onClick={()=>{void(async()=>{if(await commit(d=>seedSamples(d)))notify('سه واژه نمونه اضافه شد.')})()}}>شروع با ۳ واژه نمونه</button>}
 </>:<>
 <Vocabulary data={data} busy={busy} save={commit} filter={activeFilter} onFilter={setFilter}
  search={search} setSearch={setSearch} onManage={()=>setManaging(true)} onEdit={setEditor} snapshot={snap} queue={q}/>
 </>}</main>
 <nav aria-label="ناوبری اصلی"><button className="tab" aria-current={tab==='today'?'page':'false'} onClick={()=>setTab('today')}><Icon name="home"/>امروز</button><div className="fabgroup"><button className="addfab" aria-label="افزودن واژه" onClick={()=>setEditor(null)}>+</button>واژه جدید</div><button className="tab" aria-current={tab==='words'?'page':'false'} onClick={()=>setTab('words')}><Icon name="words"/>واژه‌های من</button></nav>
 </div>
 {reviewOpen&&hasSession&&<section className="review" aria-label="تمرین واژه‌ها">
 {session!.finished||!card||!prompt?<><div className="review-head"><span>تمرین تمام شد</span><button className="icon" aria-label="بازگشت" onClick={()=>void finish()}>×</button></div><div className="finish"><div className="check" aria-hidden="true">✓</div><h2>خوب پیش رفتی!</h2><p>{fa(session!.reviewIds.length)} پاسخ ثبت شد. {q?.nextDueAt?'مرور بعدی '+relative(q.nextDueAt,clock)+'.':'فعلاً کارت آماده‌ای نیست.'}</p><button className="primary" disabled={busy} onClick={()=>void finish()}>بازگشت به امروز</button>{session!.reviewIds.length>0&&<button className="undo" disabled={busy} onClick={()=>void doUndo()}>واگرد آخرین پاسخ</button>}</div></>:
 <>
 <div className="review-head"><button className="icon" aria-label="توقف و ادامه بعداً" onClick={pause}>Ⅱ</button><div className="review-heading"><b>مرور واژه‌ها</b><br/><small>{fa(session!.reviewIds.length+1)} · {modeName[card.seed.kind]}</small></div>{session!.reviewIds.length>0&&<button className="undo" disabled={busy} onClick={()=>void doUndo()}>واگرد</button>}</div>
 <div className="track" role="progressbar" aria-label="پیشرفت تمرین" aria-valuenow={Math.min(99,Math.round(session!.reviewIds.length/Math.max(1,session!.initialCount)*100))} aria-valuemin={0} aria-valuemax={100}><i style={{width:Math.min(99,session!.reviewIds.length/Math.max(1,session!.initialCount)*100)+'%'}}/></div>
 <div className="review-center"><div className="card-wrap"><div key={card.seed.id+String(session!.revealed)} className={'flash card-enter '+(!session!.revealed&&card.seed.kind!=='listening'?'tap':'')} data-side={session!.revealed?'back':'front'} onClick={()=>{if(!session!.revealed&&card.seed.kind!=='listening')void commit(d=>reveal(d))}}>
 <span className="prompt">{session!.revealed?'پاسخ':card.schedule.isNew?'واژه تازه':'به خاطر بیاور'}</span><span className="mode">{card.seed.kind==='recognition'?'EN → FA':card.seed.kind==='production'?'FA → EN':card.seed.kind==='listening'?'LISTEN':'CONTEXT'}</span>
 {prompt.question!==null?<div className={'term '+(prompt.questionLanguage==='fa'?'persian-term':'')} dir={prompt.questionLanguage==='fa'?'rtl':'ltr'} lang={prompt.questionLanguage}>{prompt.question}</div>:<><div className="term persian-term">گوش کن</div><Speak term={word!.english} notify={notify}/></>}
 {session!.revealed?<><div className={'meaning '+(prompt.answerLanguage==='en'?'english-answer':'')} dir={prompt.answerLanguage==='en'?'ltr':'rtl'} lang={prompt.answerLanguage}>{prompt.answer}</div>{word!.ipa&&<span className="thin" dir="ltr">{word!.ipa}</span>}<Speak term={word!.english} notify={notify}/>
 {word!.example&&<div className="example" lang="en">{word!.example}</div>}{word!.exampleTranslation&&<div className="thin">{word!.exampleTranslation}</div>}</>:<div className="hint">اول جواب را به یاد بیاور.</div>}
 </div></div></div>
 <div className="review-footer">{session!.revealed?<><p className="label">یادت بود؟</p><div className={'grade-row '+(advanced?'advanced':'')}>{(advanced?(['good','again','easy','hard'] as GradeName[]):(['good','again'] as GradeName[])).map(name=><button key={name} className={'grade '+name} data-grade={name} disabled={busy} onClick={()=>void doGrade(name)}>{gradeLabel[name]}<small>{preview?relative(preview[name],clock):'زمان‌بندی هوشمند'}</small></button>)}</div></>:
 <><button className="primary" disabled={busy} onClick={()=>void commit(d=>reveal(d))}>نمایش پاسخ</button><div className="quiet hint-footer">{card.seed.kind==='listening'?'واژه‌ای که شنیدی را به یاد بیاور.':'برای دیدن جواب، کارت را هم می‌توانی لمس کنی.'}</div></>}</div>
 </>}
 </section>}
 {managing&&<Sheet title="مدیریت دسته‌ها" onClose={()=>setManaging(false)}>
  <CategoryManager data={data} busy={busy} save={commit}/>
 </Sheet>}
 {editor!==undefined&&<WordEditor categories={data.library.categories} initialCategory={selectedWord?data.library.membership[selectedWord.id]!:(tab==='words'&&activeFilter||FALLBACK_ID)} key={editor??'new'} word={selectedWord} busy={busy} onClose={()=>setEditor(undefined)} onSave={async(w,reset,category)=>{if(await commit(d=>{
   const saved=w===selectedWord?d:saveWord(d,w,nowISO(),reset);
   return saved.library.membership[w.id]===category?saved:moveWords(saved,[w.id],category);
  })){setEditor(undefined);notify('واژه ذخیره شد ✓')}else throw new Error('ذخیره انجام نشد.')} } onDelete={async id=>{if(await commit(d=>deleteWord(d,id))){setEditor(undefined);notify('واژه حذف شد')}}}/>}
 {settings&&<SettingsSheet key={record.revision} data={data} busy={busy} notify={notify} onClose={()=>setSettings(false)} onReplace={backupReplace} onRestore={restoreBackup} onSave={async(prefs,limit,method)=>{
  if(await commit(d=>{
   if(d!==data)throw new Error('تنظیمات تغییر کرده است.');
   return applyPreferences(d,prefs,limit,method);
  })){setSettings(false);notify('تنظیمات ذخیره شد.')}else throw new Error('تنظیمات ذخیره نشد.');
 }}/>}
 {toast&&<div className={'toast '+(reviewOpen?'review-toast':'')} role="status">{toast}</div>}
 </>;
}
