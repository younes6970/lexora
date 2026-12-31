import {getSavedTheme,saveTheme,type Theme} from './theme.ts';
import {PersonalBackupSheet,type BackupMode} from './PersonalBackupSheet.tsx';
import {BRAND_NAME,BRAND_TAGLINE} from './brand.ts';
import {IpaKeyboard,fieldProps as ipaProps} from './IpaField.tsx';
import {t,formatNumber,uiMessage,LocalizedError} from './i18n.ts';
import {CategoryManager,CategorySelect,Vocabulary} from './Vocabulary.tsx';
import {Sheet,useLayerViewport} from './Sheet.tsx';
import {InfoButton,MethodInfo,methods} from './MethodInfo.tsx';
import {NotificationInfo,notificationTitles,type NotificationKind} from './NotificationInfo.tsx';
import {FALLBACK_ID,moveWords,type Category} from './categories.ts';
import {useCallback,useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {version as packageVersion} from '../package.json';
import {App as NativeApp} from '@capacitor/app';
import {type SchedulerId,getPrompt,validateWord,normalizeAnswer,type LearningEngine,type GradeName,type Prompt} from './lexora-learning-engine.ts';
import {type LocalData,type Word,type Settings,nowISO,uid,newLocal,validateLocal,localCount,currentCard,startSession,reveal,grade,endSession,saveWord,deleteWord,testedContentChanged,seedSamples,applyPreferences,prepareEngine} from './domain.ts';
import {loadLocal,loadBackup,saveLocal,LocalConflict,type RecordData} from './storage.ts';
import {prepareAlerts,watchAlerts} from './alerts.ts';
import {scheduleReminder,cancelReminder,reconcileDailyReminder} from './reminders.ts';

const fa=formatNumber;
const message=uiMessage;
const modeName={recognition:t('review.mode.recognition'),production:t('review.mode.production'),listening:t('review.mode.listening'),context:t('review.mode.context')};
const gradeLabel:Record<GradeName,string>={again:t('review.grade.again'),good:t('review.grade.good'),hard:t('review.grade.hard'),easy:t('review.grade.easy')};
// Only show authored alternatives after recall; use the same equivalence as the engine.
function OtherAnswers({prompt}:{prompt:Prompt}){
 const seen=new Set([normalizeAnswer(prompt.answer,prompt.answerLanguage)]);
 const alternatives=prompt.acceptedAnswers.filter(answer=>{
  const normalized=normalizeAnswer(answer,prompt.answerLanguage);
  if(!normalized||seen.has(normalized))return false;
  seen.add(normalized);return true;
 });
 if(!alternatives.length)return null;
 return <div className="answer-alternatives">
  <span>{t('review.otherAnswers')}</span>{' '}
  <bdi lang={prompt.answerLanguage} dir={prompt.answerLanguage==='en'?'ltr':'rtl'}>{alternatives.join(prompt.answerLanguage==='en'?', ':'، ')}</bdi>
 </div>;
}
function relative(at:string|null,now:string):string{
 if(!at)return t('time.later');
 const delta=Math.max(0,Date.parse(at)-Date.parse(now)),minutes=Math.ceil(delta/60_000);
 if(minutes<1)return t('time.now');
 if(minutes<60)return t('time.minutes',{count:fa(minutes)});
 if(minutes<1440)return t('time.hours',{count:fa(Math.ceil(minutes/60))});
 return t('time.days',{count:fa(Math.ceil(minutes/1440))});
}
type IconName='settings'|'home'|'words'|'speaker'|'plus';
function Icon({name}:{name:IconName}){return <svg aria-hidden="true" viewBox="0 0 24 24">{name==='settings'?<g strokeWidth="1.75">
 <path d="M10 3.5Q10.3 2 11.6 2h.8Q13.7 2 14 3.5l.2.9q.1.5.7.8l1.5.9q.5.3 1 .1l1-.3q1.2-.4 1.9.8l.6 1.1q.7 1.2-.3 2.2l-.7.7q-.4.4-.4 1.3t.4 1.3l.7.7q1 1 .3 2.2l-.6 1.1q-.7 1.2-1.9.8l-1-.3q-.5-.2-1 .1l-1.5.9q-.6.3-.7.8l-.2.9Q13.7 22 12.4 22h-.8Q10.3 22 10 20.5l-.2-.9q-.1-.5-.7-.8l-1.5-.9q-.5-.3-1-.1l-1 .3q-1.2.4-1.9-.8l-.6-1.1Q2.4 15 3.4 14l.7-.7q.4-.4.4-1.3t-.4-1.3l-.7-.7q-1-1-.3-2.2l.6-1.1q.7-1.2 1.9-.8l1 .3q.5.2 1-.1l1.5-.9q.6-.3.7-.8z"/>
 <circle cx="12" cy="12" r="3.2"/>
 </g>:name==='home'?<path d="M3 10.7q0-1.5 1.2-2.4l6-4.8q1.8-1.4 3.6 0l6 4.8q1.2.9 1.2 2.4V18a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM10 16.5h4"/>:name==='words'?<><rect x="3" y="6.5" width="14" height="14.5" rx="3"/><path d="M7 3h10.5A3.5 3.5 0 0 1 21 6.5V17M7 12h6m-6 4h3"/></>:name==='plus'?<path d="M5 12h14M12 5v14"/>:<path d="M3 9h4l5-4v14l-5-4H3zM16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>}</svg>}
function ListeningInfo({onClose}:{onClose:()=>void}){
 return <Sheet title={t('editor.listening')} onClose={onClose}>
  <article className="method-guide">
   <p className="method-guide-intro">{t('editor.listeningHow')}</p>
   <section className="method-guide-example"><h3>{t('settings.methodInfo.example')}</h3><p>{t('editor.listeningExample')}</p></section>
   <section><h3>{t('editor.listeningOfflineTitle')}</h3><p>{t('editor.listeningOffline')}</p></section>
   <section className="method-guide-note"><h3>{t('editor.listeningPrivacyTitle')}</h3><p>{t('editor.listeningPrivacy')}</p></section>
  </article>
 </Sheet>;
}

function WordEditor({ipaOpen,setIpaOpen,onListeningInfo,categories,initialCategory,word,onClose,onSave,onDelete,busy}:{ipaOpen:boolean;setIpaOpen:(open:boolean)=>void;onListeningInfo:()=>void;categories:readonly Category[];initialCategory:string;word:Word|undefined;onClose:()=>void;onSave:(w:Word,reset:boolean,category:string)=>Promise<void>;onDelete:(id:string)=>Promise<void>;busy:boolean}){
 const [category,setCategory]=useState(initialCategory);
 const contentEdited=useRef(false);
 const ipaSelection=useRef<[number,number]|null>(null);
 const [english,setEnglish]=useState(word?.english??''),[persian,setPersian]=useState(word?.persian??''),[example,setExample]=useState(word?.example??''),[exampleTranslation,setExampleTranslation]=useState(word?.exampleTranslation??''),[ipa,setIpa]=useState(word?.ipa??''),[cloze,setCloze]=useState(word?.cloze?.sentence??''),[clozeAnswers,setClozeAnswers]=useState(word?.cloze?.answers.join('، ')??''),[listening,setListening]=useState(!!word?.audioRef),[enAliases,setEnAliases]=useState(word?.englishAlternatives?.join('، ')??''),[faAliases,setFaAliases]=useState(word?.persianAlternatives?.join('، ')??'');
 const [error,setError]=useState('');
 useEffect(()=>{if(error)document.querySelector('#word-form [role=alert]')?.scrollIntoView({block:'nearest'})},[error]);
 const alternatives=(s:string)=>s.split(/[،;\n]/).map(s=>s.trim()).filter(Boolean);
 async function submit(e:FormEvent){e.preventDefault();setError('');
  if(!english.trim()||!persian.trim())return;
  if(word&&!contentEdited.current){
   try{await onSave(word,false,category)}catch(e){setError(message(e))}
   return;
  }
  try{
   const en=alternatives(enAliases),fa=alternatives(faAliases),answers=alternatives(clozeAnswers);
   if((!!cloze.trim())!==(!!clozeAnswers.trim())){setError(t('editor.clozeRequired'));return}
   if(cloze.trim()&&!answers.length){setError(t('editor.clozeAnswerRequired'));return}
   if(en.length>50){setError(t('editor.englishAliasesLimit'));return}
   if(fa.length>50){setError(t('editor.persianAliasesLimit'));return}
   if(answers.length>50){setError(t('editor.clozeAnswersLimit'));return}
   const w:Word={id:word?.id??uid(),english:english.trim(),persian:persian.trim(),
     ...(example.trim()?{example:example.trim()}:{}),...(exampleTranslation.trim()?{exampleTranslation:exampleTranslation.trim()}:{}),...(ipa.trim()?{ipa:ipa.trim()}:{}),
     ...(listening?{audioRef:'tts://en-US'}:{}),...(cloze.trim()?{cloze:{sentence:cloze.trim(),answers}}:{}),
     ...(en.length?{englishAlternatives:en}:{}),...(fa.length?{persianAlternatives:fa}:{})};
   validateWord(w);
   let reset=false;if(word&&testedContentChanged(word,w)){reset=window.confirm(t('editor.confirmReset'));if(!reset)return}
   await onSave(w,reset,category);
  }catch(e){setError(message(e,'editor.saveFailed'))}
 }
 return <><Sheet title={word?t('editor.edit'):t('common.newWord')} onClose={onClose} busy={busy} footer={<>
 <button form="word-form" type="submit" className="primary" disabled={busy||!english.trim()||!persian.trim()}>{t('editor.save')}</button>
 {word&&<button type="button" className="quiet danger" disabled={busy} onClick={()=>{if(window.confirm(t('editor.confirmDelete',{word:word.english})))void onDelete(word.id)}}>{t('editor.delete')}</button>}
 </>}>
 <form id="word-form" onSubmit={submit} onChange={e=>{if(!(e.target instanceof HTMLSelectElement))contentEdited.current=true}}>
 <label htmlFor="term">{t('editor.term')}</label><input id="term" lang="en" placeholder={t('editor.termPlaceholder')} value={english} onChange={e=>setEnglish(e.target.value)} dir="ltr" required autoComplete="off" maxLength={120}/>
 <label htmlFor="meaning">{t('editor.meaning')}</label><input id="meaning" lang="fa" dir="rtl" placeholder={t('editor.meaningPlaceholder')} value={persian} onChange={e=>setPersian(e.target.value)} required autoComplete="off" maxLength={160}/>
 {categories.length>1&&<label>{t('editor.category')}<CategorySelect categories={categories} label={t('editor.category')} value={category} onChange={setCategory}/></label>}
 <details><summary>{t('editor.details')}</summary>
 <label htmlFor="example">{t('editor.example')}</label><input id="example" lang="en" dir="ltr" placeholder={t('editor.examplePlaceholder')} value={example} onChange={e=>setExample(e.target.value)} maxLength={300}/>
 <label htmlFor="translation">{t('editor.translation')}</label><input id="translation" lang="fa" dir="rtl" value={exampleTranslation} onChange={e=>setExampleTranslation(e.target.value)} maxLength={300}/>
 <label htmlFor="ipa">{t('editor.ipa')}</label>
 <div className="ipa-entry">
  <input {...ipaProps} id="ipa" value={ipa} onChange={e=>setIpa(e.target.value)}
   onBlur={e=>{ipaSelection.current=[e.target.selectionStart??ipa.length,e.target.selectionEnd??ipa.length]}}/>
  <button type="button" className="tool" aria-haspopup="dialog" disabled={busy}
   onClick={e=>{e.currentTarget.focus({preventScroll:true});setIpaOpen(true)}}>{t('ipa.open')}</button>
 </div>
 <label htmlFor="enAliases">{t('editor.englishAlternatives')}</label><input id="enAliases" lang="en" aria-describedby="editor-alternatives-hint" dir="ltr" value={enAliases} onChange={e=>setEnAliases(e.target.value)} maxLength={350}/>
 <label htmlFor="faAliases">{t('editor.persianAlternatives')}</label><input id="faAliases" aria-describedby="editor-alternatives-hint" lang="fa" dir="rtl" value={faAliases} onChange={e=>setFaAliases(e.target.value)} maxLength={350}/>
 <p id="editor-alternatives-hint" className="thin">{t('editor.alternativesHint')}</p>
 <div className="listening-option">
  <div className="listening-heading">
   <label className="check-label"><input type="checkbox" aria-describedby="editor-listening-purpose editor-listening-hint" checked={listening} onChange={e=>setListening(e.target.checked)}/> {t('editor.listening')}</label>
   <InfoButton label={t('editor.listeningInfo')} onClick={onListeningInfo} disabled={busy}/>
  </div>
  <p id="editor-listening-purpose">{t('editor.listeningPurpose')}</p>
  <p id="editor-listening-hint" className="thin">{t('editor.listeningHint')}</p>
 </div>
 <label htmlFor="cloze">{t('editor.cloze')}</label><input id="cloze" aria-describedby="cloze-hint" lang="en" dir="ltr" placeholder={t('editor.clozePlaceholder')} value={cloze} onChange={e=>setCloze(e.target.value)} maxLength={300}/>
 <p id="cloze-hint" className="thin">{t('editor.clozeHint')}</p>
 <label htmlFor="clozeAnswers">{t('editor.clozeAnswer')}</label><input id="clozeAnswers" lang="en" dir="ltr" placeholder={t('editor.clozeAnswerPlaceholder')} value={clozeAnswers} onChange={e=>setClozeAnswers(e.target.value)} maxLength={300}/>
 </details>
 {error&&<p role="alert" className="error">{error}</p>}
 </form></Sheet>
 {ipaOpen&&<IpaKeyboard word={english.trim()} initial={ipa} selection={ipaSelection.current??[ipa.length,ipa.length]}
  close={()=>setIpaOpen(false)} apply={value=>{
   if(value!==ipa)contentEdited.current=true;
   ipaSelection.current=null;setIpa(value);setIpaOpen(false);
  }}/>}
 </>;
}
function BackupPane({busy,onOpen,revision}:{busy:boolean;onOpen:(mode:BackupMode)=>void;revision:number}){
 const [previous,setPrevious]=useState(false);
 useEffect(()=>{let active=true;void loadBackup().then(value=>{if(active)setPrevious(!!value)}).catch(()=>{});return()=>{active=false}},[revision]);
 return <details className="backup-pane">
  <summary><span>{t('backup.heading')}</span></summary>
  <div className="backup-actions">
   <p className="thin">{t('backup.personalHint')}</p>
   <button type="button" className="primary" disabled={busy} onClick={()=>onOpen('export')}>{t('backup.export')}</button>
   <button type="button" className="secondary" disabled={busy} onClick={()=>onOpen('import')}>{t('backup.import')}</button>
   {previous&&<button type="button" className="quiet" disabled={busy} onClick={()=>onOpen('previous')}>{t('backup.restorePrevious')}</button>}
  </div>
  <ul><li><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M21 3 3 10l7 3 3 8 8-18ZM10 13 21 3"/></svg><div><strong>{t('backup.future')}</strong> <small>{t('backup.comingSoon')}</small><p>{t('backup.futureHint')}</p></div></li></ul>
 </details>;
}
const dailyLimitChoices:readonly number[]=[0,5,10,30,75,100];
function Brand(){
 return <div className="brand" role="img" aria-label={BRAND_NAME}><img className="brand-light" src="/brand/wordmark-light.svg" alt="" width="720" height="180"/><img className="brand-dark" src="/brand/wordmark-dark.svg" alt="" width="720" height="180"/></div>;
}
function AppVersion(){
 const [version,setVersion]=useState(packageVersion);
 useEffect(()=>{
  if(!Capacitor.isNativePlatform()||!Capacitor.isPluginAvailable('App'))return;
  let active=true;
  void NativeApp.getInfo().then(info=>{
   if(active&&info.version.trim())setVersion(info.version);
  }).catch(()=>{/* Keep the bundled version if the bridge is unavailable. */});
  return()=>{active=false};
 },[]);
 return <footer className="brand-footer"><Brand/><p className="brand-tagline" lang="en" dir="ltr">{BRAND_TAGLINE}</p><p className="app-version">{t('settings.version')} <bdi dir="ltr">{version}</bdi></p></footer>;
}

function SettingsPage({data,onClose,onSave,busy,onSavingChange,onMethodInfo,onNotificationInfo,onBackup,revision}:{data:LocalData;revision:number;onBackup:(mode:BackupMode)=>void;onClose:()=>void;onSave:(settings:Settings,limit:number,method:SchedulerId)=>Promise<void>;busy:boolean;onSavingChange:(saving:boolean)=>void;onMethodInfo:(method:SchedulerId)=>void;onNotificationInfo:(kind:NotificationKind)=>void}){
 const [theme,setTheme]=useState(getSavedTheme);
 const [method,setMethod]=useState(data.library.engine.schedulerId);
 const [prefs,setPrefs]=useState(data.library.settings),[limit,setLimit]=useState(data.library.engine.policy.newCardsPerDay),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const [permissionPending,setPermissionPending]=useState(false),[alertError,setAlertError]=useState('');
 const savingRef=useRef(false);
 const locked=busy||saving||permissionPending;
 const native=Capacitor.isNativePlatform();
 const page=useRef<HTMLElement>(null),heading=useRef<HTMLHeadingElement>(null);
 useLayerViewport(page);
 useEffect(()=>{heading.current?.focus({preventScroll:true})},[]);
 useEffect(()=>{if(error)page.current?.querySelector('#settings-save-error')?.scrollIntoView({block:'nearest'})},[error]);
 useEffect(()=>{if(alertError)page.current?.querySelector('#settings-notification-error')?.scrollIntoView({block:'nearest'})},[alertError]);
 const savedLimit=data.library.engine.policy.newCardsPerDay;
 const legacyLimit=dailyLimitChoices.includes(savedLimit)?null:savedLimit;
 function close(){if(!locked&&!savingRef.current)onClose()}
 // Each action writes a complete snapshot once. While permission, scheduling or
 // IndexedDB is pending, block another action and navigation (including native Back).
 async function update(nextPrefs:Settings,nextLimit:number,nextMethod:SchedulerId,permission?:NotificationKind){
  if(locked||savingRef.current)return;
  const previous=data.library.settings,previousMethod=data.library.engine.schedulerId;
  if(nextMethod===previousMethod&&nextLimit===savedLimit&&JSON.stringify(nextPrefs)===JSON.stringify(previous))return;
  if(nextMethod!==previousMethod&&!window.confirm(data.session?t('settings.confirmMethodWithSession'):t('settings.confirmMethod')))return;
  savingRef.current=true;setSaving(true);onSavingChange(true);setError('');setAlertError('');
  const changed=native&&(nextPrefs.reminderEnabled!==previous.reminderEnabled||(nextPrefs.reminderEnabled&&nextPrefs.reminderTime!==previous.reminderTime));
  let reminderAttempted=false;
  try{
   if(permission){setPermissionPending(true);await prepareAlerts({review:permission==='reviewAlerts'});setPermissionPending(false)}
   setPrefs(nextPrefs);setLimit(nextLimit);setMethod(nextMethod);
   if(changed){reminderAttempted=true;if(nextPrefs.reminderEnabled)await scheduleReminder(nextPrefs.reminderTime);else await cancelReminder()}
   await onSave(nextPrefs,nextLimit,nextMethod);
  }catch(e){
   setPrefs(previous);setLimit(savedLimit);setMethod(previousMethod);
   let failure=message(e);
   if(reminderAttempted){try{if(previous.reminderEnabled)await scheduleReminder(previous.reminderTime);else await cancelReminder()}catch{failure=t('settings.checkAlerts',{error:failure})}}
   if(permission)setAlertError(failure);else setError(failure);
  }finally{savingRef.current=false;setPermissionPending(false);setSaving(false);onSavingChange(false)}
 }
 function toggleNotification(kind:NotificationKind,enabled:boolean){
  if(enabled===!!prefs[kind])return;
  void update({...prefs,[kind]:enabled},limit,method,enabled?kind:undefined);
 }
 return <section ref={page} className="app settings-page" aria-labelledby="settings-heading" onKeyDown={e=>{if(e.key==='Escape')close()}}>
 <header className="settings-head"><button type="button" className="icon" aria-label={t('common.back')} disabled={locked} onClick={close}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button><h1 ref={heading} id="settings-heading" tabIndex={-1}>{t('common.settings')}</h1></header>
 <main className="settings-body">
 <div id="settings-form" aria-busy={locked}>
 <fieldset className="theme-settings" disabled={locked}>
 <legend>{t('settings.theme')}</legend>
 <div className="theme-options">
 {(['light','dark'] as const).map(value=><label key={value} className="theme-option">
  <input type="radio" name="theme" value={value} checked={theme===value}
   onChange={()=>{if(!locked&&!savingRef.current&&value!==theme){setTheme(value);saveTheme(value)}}}/>
  <span className={'theme-symbol '+value} aria-hidden="true">{value==='light'?'☀':'☾'}</span>
  <span>{t(value==='light'?'settings.themeLight':'settings.themeDark')}</span>
 </label>)}
 </div>
 </fieldset>
 <fieldset className="methods" disabled={locked}>
 <legend>{t('settings.method')}</legend>
 {methods.map(({id,title,hint})=><div key={id} className="method">
 <label className="method-choice"><input type="radio" name="scheduler" value={id} checked={method===id} onChange={()=>void update(prefs,limit,id)}/>
 <span><strong>{title}</strong><small>{hint}</small></span></label>
 <InfoButton label={t('settings.methodInfo.open',{method:title})} onClick={()=>onMethodInfo(id)}/></div>)}
 </fieldset>
 <fieldset id="new-limit" className="daily-limit" disabled={locked} aria-describedby={limit===0?'new-limit-review-only':undefined}>
 <legend>{t('settings.newLimit')}</legend>
 <div className="limit-options">
 {dailyLimitChoices.map(value=><label key={value} className={value===0?"limit-option limit-review-only":"limit-option"}>
  <input type="radio" name="daily-limit" value={value} checked={limit===value} aria-label={value===0?t('settings.newLimitZero'):t('settings.newLimitOption',{count:fa(value)})} onChange={()=>void update(prefs,value,method)}/>
  <span>{value===0?t('settings.newLimitReviewOnlyLabel'):fa(value)}</span>
 </label>)}
 {legacyLimit!==null&&<label className="limit-option limit-legacy">
  <input type="radio" name="daily-limit" value={legacyLimit} checked={limit===legacyLimit} onChange={()=>void update(prefs,legacyLimit,method)}/>
  <span>{t('settings.newLimitPrevious',{count:fa(legacyLimit)})}</span>
 </label>}
 </div>
 {limit===0&&<p id="new-limit-review-only" className="thin">{t('settings.newLimitReviewOnly')}</p>}
 </fieldset>

 <fieldset className="notification-settings" disabled={locked}>
 <legend>{t('settings.notifications')}</legend>
 {(['reviewAlerts',...(native?['reminderEnabled']:[])] as NotificationKind[]).map(kind=><div className="notification-option" key={kind}>
  <label className="check-label"><input type="checkbox" role="switch" checked={!!prefs[kind]}
   onChange={e=>toggleNotification(kind,e.target.checked)}/>{notificationTitles[kind]}</label>
  <InfoButton label={t('settings.alertInfo.open',{name:notificationTitles[kind]})} onClick={()=>onNotificationInfo(kind)}/>
 </div>)}
 {native&&prefs.reminderEnabled&&<><label htmlFor="reminder-time">{t('settings.reminderTime')}</label><input id="reminder-time" type="time" value={prefs.reminderTime} onChange={e=>{if(/^([01]\d|2[0-3]):[0-5]\d$/.test(e.target.value))void update({...prefs,reminderTime:e.target.value},limit,method)}}/></>}
 {permissionPending&&<p role="status" className="thin">{t('settings.alertInfo.requesting')}</p>}
 {alertError&&<p id="settings-notification-error" role="alert" className="error">{alertError}</p>}
 </fieldset>
 {error&&<p id="settings-save-error" role="alert" className="error">{error}</p>}
 </div>
 <BackupPane busy={locked} onOpen={onBackup} revision={revision}/>
 <AppVersion/>
 </main>
 </section>
}
const deviceSpeech=registerPlugin<{speak(options:{term:string}):Promise<void>}>('DeviceSpeech');
function Speak({term,notify}:{term:string;notify:(s:string)=>void}){
 return <button type="button" className="listen" aria-label={t('common.speak')} onClick={e=>{e.stopPropagation();
  if(Capacitor.getPlatform()==='android'){void deviceSpeech.speak({term}).catch(()=>notify(t('speech.installVoice')));return}
  if(!('speechSynthesis' in window)||typeof SpeechSynthesisUtterance==='undefined'){notify(t('speech.unavailable'));return}
  try{
   const voices=speechSynthesis.getVoices().filter(v=>/^en([-_]|$)/i.test(v.lang));
   const voice=voices.find(v=>v.localService&&/^en[-_]US$/i.test(v.lang))??voices.find(v=>v.localService)??voices[0];
   const u=new SpeechSynthesisUtterance(term);
   u.lang=voice?.lang??'en-US';
   if(voice)u.voice=voice;
   u.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))notify(t('speech.playFailed'))};
   speechSynthesis.cancel();
   if(speechSynthesis.paused)speechSynthesis.resume();
   speechSynthesis.speak(u);
  }catch{notify(t('speech.failed'))}
 }}><Icon name="speaker"/></button>
}

function ReviewCompletion({count,nextDue,busy,onFinish}:{count:number;nextDue:string|null;busy:boolean;onFinish:()=>void}){
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{heading.current?.focus({preventScroll:true})},[]);
 return <>
  <div className="review-head finish-head">
   <button type="button" className="icon finish-close" aria-label={t('review.close')} disabled={busy} onClick={onFinish}>
    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4.5 4.5 19.5 19.5M19.5 4.5 4.5 19.5"/></svg>
   </button>
  </div>
  <div className="finish">
   <div className="finish-content">
    <div className="finish-medallion" aria-hidden="true">
     <div className="finish-symbol"><svg viewBox="0 0 24 24"><path d="m5 12 4.5 4.5L19 7"/></svg></div>
    </div>
    <h2 ref={heading} tabIndex={-1}>{t('review.finished')}</h2>
    <p className="finish-summary">
     <span className="finish-result">{t('review.result',{count:fa(count)})}</span>
     {nextDue&&<span className="finish-next"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>{t('review.nextDue',{when:nextDue})}</span>}
    </p>
   </div>
   <div className="finish-actions">
    <button className="primary" disabled={busy} onClick={onFinish}>{t('common.back')}</button>
   </div>
  </div>
 </>;
}

export default function App(){
 const [filter,setFilter]=useState(''),[managing,setManaging]=useState(false),[editorCategory,setEditorCategory]=useState<string|undefined>(undefined);
 const [record,setRecord]=useState<RecordData|null>(null),[engine,setEngine]=useState<LearningEngine|null>(null),[fatal,setFatal]=useState(''),[tab,setTab]=useState<'today'|'words'>('today'),[editor,setEditor]=useState<string|null|undefined>(undefined),[settings,setSettings]=useState(false),[settingsSaving,setSettingsSaving]=useState(false),[reviewOpen,setReviewOpen]=useState(false),[search,setSearch]=useState(''),[toast,setToast]=useState(''),[busy,setBusy]=useState(false),[clock,setClock]=useState(nowISO);
 const [ipaOpen,setIpaOpen]=useState(false);
 const [listeningInfo,setListeningInfo]=useState(false);
 const [methodInfo,setMethodInfo]=useState<SchedulerId|null>(null);
 const [notificationInfo,setNotificationInfo]=useState<NotificationKind|null>(null);
 const [backupMode,setBackupMode]=useState<BackupMode|null>(null);
 const [restoreEpoch,setRestoreEpoch]=useState(0);
 const recordRef=useRef<RecordData|null>(null),engineRef=useRef<LearningEngine|null>(null),lock=useRef(false),toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const settingsTrigger=useRef<HTMLButtonElement>(null);
 const settingsSavingRef=useRef(false);
 const hadSettings=useRef(false);
 useEffect(()=>{if(hadSettings.current&&!settings)settingsTrigger.current?.focus({preventScroll:true});hadSettings.current=settings},[settings]);
 const notify=useCallback((s:string)=>{setToast(s);if(toastTimer.current)clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(''),3600)},[]);
 useEffect(()=>{let mounted=true;void(async()=>{try{const r=await loadLocal(),data=await validateLocal(r.data),eng=await prepareEngine(data);if(!mounted)return;
  recordRef.current={...r,data};engineRef.current=eng;setRecord(recordRef.current);setEngine(eng);setClock(nowISO());
  void reconcileDailyReminder(data.library.settings.reminderEnabled,data.library.settings.reminderTime).catch(()=>{if(mounted)notify(t('alerts.scheduleFailed'))});
 }catch(e){if(mounted)setFatal(message(e))}})();return()=>{mounted=false}},[]);
 useEffect(()=>{const timer=setInterval(()=>setClock(nowISO()),20_000);const refresh=()=>setClock(nowISO());window.addEventListener('focus',refresh);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh)}},[]);
 useEffect(()=>{if(!Capacitor.isNativePlatform())return;let remove:undefined|(()=>void);let cancelled=false;
  void NativeApp.addListener('backButton',()=>{if(lock.current||busy||settingsSavingRef.current||settingsSaving)return;if(ipaOpen)setIpaOpen(false);else if(listeningInfo)setListeningInfo(false);else if(editor!==undefined)setEditor(undefined);else if(managing)setManaging(false);else if(backupMode!==null)setBackupMode(null);else if(methodInfo!==null)setMethodInfo(null);else if(notificationInfo!==null)setNotificationInfo(null);else if(settings)setSettings(false);else if(reviewOpen){if(recordRef.current?.data.session?.finished){void commit(d=>endSession(d)).then(saved=>{if(saved){setReviewOpen(false);setTab('today')}})}else{setReviewOpen(false);setTab('today')}}else if(tab==='words')setTab('today');else void NativeApp.minimizeApp()}).then(handle=>{if(cancelled)void handle.remove();else remove=()=>void handle.remove()});
  return()=>{cancelled=true;remove?.()};
 },[editor,managing,settings,reviewOpen,tab,busy,settingsSaving,methodInfo,notificationInfo,listeningInfo,ipaOpen,backupMode]);
 async function commit(change:(d:LocalData,e:LearningEngine)=>LocalData,backup=false,inlineError=false,backupTheme?:Theme):Promise<boolean>{
  if(lock.current||!recordRef.current||!engineRef.current){
   if(inlineError)throw new LocalizedError('editor.saveBusy');
   return false;
  }
  lock.current=true;setBusy(true);
  let stage:'editor.saveFailed'|'editor.engineFailed'|'editor.storageFailed'='editor.saveFailed';
  try{
   const current=recordRef.current,oldEngine=engineRef.current;
   const next=change(current.data,oldEngine);
   if(next===current.data)return true;
   stage='editor.engineFailed';
   const eng=await prepareEngine(next,oldEngine);
   stage='editor.storageFailed';
   const saved=await saveLocal(current.revision,next,backup,backupTheme);
   // IndexedDB has committed a structured clone. Retain the immutable in-memory
   // journal references so session-only edits do not replay history again.
   const committed={revision:saved.revision,data:next};
   recordRef.current=committed;engineRef.current=eng;setRecord(committed);setEngine(eng);setClock(nowISO());return true;
  }catch(e){
   if(inlineError){
    // Leave the editor and draft intact. The revision check prevents overwriting newer data.
    if(e instanceof LocalConflict)throw new LocalizedError('editor.saveConflict');
    throw new LocalizedError('editor.detailError',{detail:message(e,stage)});
   }
   if(e instanceof LocalConflict){setFatal(t('storage.conflict'))}
   notify(t('storage.saveFailed',{error:message(e)}));return false;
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
 if(fatal)return <div className="app"><header><Brand/></header><main><h1>{t('storage.unavailable')}</h1><p role="alert" className="error">{fatal}</p><p>{t('storage.protected')}</p><button className="primary" onClick={()=>location.reload()}>{t('common.retry')}</button></main></div>;
 if(!record||!engine)return <div className="brand-splash" role="status" aria-label={t('storage.loading')}>
  <div className="brand-splash-content">
   <img className="brand-light" src="/brand/launch-lockup-light.svg" alt={BRAND_NAME+' — '+BRAND_TAGLINE} width="720" height="236"/>
   <img className="brand-dark" src="/brand/launch-lockup-dark.svg" alt={BRAND_NAME+' — '+BRAND_TAGLINE} width="720" height="236"/>
   <span className="brand-loader" aria-hidden="true"><span/><span/><span/></span>
  </div>
 </div>;
 const data=record.data,session=data.session,q=stats?.q,snap=stats?.s,card=snap&&currentCard(snap,data),word=data.library.words.find(w=>w.id===card?.seed.wordId),prompt:Prompt|undefined=card&&word?getPrompt(word,card.seed):undefined;
 const grades=(['good','again','easy','hard'] as GradeName[]).filter(name=>engine.liveGrades.includes(name));
 const available=q?.items.length??0,reviewed=stats?.reviewed??0;
 const activeFilter=data.library.categories.some(c=>c.id===filter)?filter:'';
 const hasSession=!!session;
 const canResume=!!session&&(!session.finished||session.reviewIds.length>0);
 const start=async()=>{if(toastTimer.current)clearTimeout(toastTimer.current);setToast('');if(await commit((d,e)=>startSession(e,d)))if(recordRef.current?.data.session){setReviewOpen(true);setTab('today')}};
 const pause=()=>{setReviewOpen(false);setTab('today')};
 const finish=async()=>{if(await commit(d=>endSession(d))){setReviewOpen(false);setTab('today')}};
 const doGrade=async(name:GradeName)=>{if(toastTimer.current)clearTimeout(toastTimer.current);setToast('');await commit((d,e)=>{if(d!==data||e!==engine)throw new LocalizedError('review.cardChanged');return grade(e,d,name)})};
 let preview:Readonly<Record<GradeName,string>>|undefined;
 if(card&&snap&&session?.revealed){try{preview=engine.preview(snap,card.seed.id,clock)}catch{}}
 const selectedWord=data.library.words.find(w=>w.id===editor);
 const openNewWord=(category?:string)=>{setEditorCategory(category??(tab==='words'&&activeFilter||FALLBACK_ID));setEditor(null)};
 return <><div className="app" hidden={settings||managing}>
 <header><button ref={settingsTrigger} className="icon" aria-label={t('common.settings')} onClick={()=>setSettings(true)}><Icon name="settings"/></button><Brand/></header>
 <main>{tab==='today'?<>
 <h1 className="title">{t('today.title')}</h1>
 <section className="hero">
  <div className="hero-figure"><div>
   {stats&&available>0?<><div className="due">{fa(available)}</div><h2>{t('today.cardsDue')}</h2></>:
    stats&&data.library.words.length>0&&!canResume?<h2>{t('today.noCards')}</h2>:null}
   {stats&&!available&&q?.nextDueAt&&<p>{t('today.nextDue',{when:relative(q.nextDueAt,clock)})}</p>}
  </div><div className="card-art" aria-hidden="true"><span>Aa</span></div></div>
  {canResume||available>0?<button className="primary" disabled={busy} onClick={()=>void start()}>{canResume?t('today.resume'):t('today.start')}</button>:
   !data.library.words.length?<button className="primary" disabled={busy} onClick={()=>openNewWord()}>{t('today.firstWord')}</button>:null}
 </section>
 {stats&&(data.library.words.length>0||reviewed>0)&&<div className="progress-info"><b>{t('today.reviewedCount',{count:fa(reviewed)})}</b></div>}
 {!stats&&<p className="error" role="alert">{t('today.clockWarning')}</p>}
 {!data.library.words.length&&<button className="quiet sample-button" disabled={busy} onClick={()=>{void(async()=>{if(await commit(d=>seedSamples(d)))notify(t('today.samplesAdded'))})()}}>{t('today.startSamples')}</button>}
 </>:<>
 <Vocabulary data={data} busy={busy} save={commit} filter={activeFilter} onFilter={setFilter}
  search={search} setSearch={setSearch} onManage={()=>setManaging(true)} onEdit={setEditor} notify={notify}/>
 </>}</main>
 <nav aria-label={t('nav.label')}>
  <button className="tab" aria-label={t('nav.today')} aria-current={tab==='today'?'page':'false'} onClick={()=>setTab('today')}><Icon name="home"/></button>
  <button className="addfab" aria-label={t('nav.addWord')} onClick={()=>openNewWord()}><Icon name="plus"/></button>
  <button className="tab" aria-label={t('common.myWords')} aria-current={tab==='words'?'page':'false'} onClick={()=>setTab('words')}><Icon name="words"/></button>
 </nav>
 </div>
 {reviewOpen&&hasSession&&<section className="review" aria-label={t('review.label')}>
 {session!.finished||!card||!prompt?
 <ReviewCompletion count={session!.reviewIds.length} nextDue={q?.nextDueAt?relative(q.nextDueAt,clock):null} busy={busy} onFinish={()=>void finish()}/>:
 <>
 <div className="review-head"><button className="icon" aria-label={t('review.pause')} onClick={pause}>Ⅱ</button><div className="review-heading"><b>{t('review.title')}</b><br/><small>{fa(session!.reviewIds.length+1)} · {modeName[card.seed.kind]}</small></div></div>
 <div className="track" role="progressbar" aria-label={t('review.progress')} aria-valuenow={Math.min(99,Math.round(session!.reviewIds.length/Math.max(1,session!.initialCount)*100))} aria-valuemin={0} aria-valuemax={100}><i style={{width:Math.min(99,session!.reviewIds.length/Math.max(1,session!.initialCount)*100)+'%'}}/></div>
 <div className="review-center"><div className="card-wrap"><div key={card.seed.id+String(session!.revealed)} className={'flash card-enter '+(!session!.revealed&&card.seed.kind!=='listening'?'tap':'')} data-side={session!.revealed?'back':'front'} onClick={()=>{if(!session!.revealed&&card.seed.kind!=='listening')void commit(d=>reveal(d))}}>
 {!session!.revealed&&card.schedule.isNew&&<span className="prompt">{t('review.fresh')}</span>}
 {prompt.question!==null?<div className={'term '+(prompt.questionLanguage==='fa'?'persian-term':'')} dir={prompt.questionLanguage==='fa'?'rtl':'ltr'} lang={prompt.questionLanguage}>{prompt.question}</div>:!session!.revealed?<><div className="term persian-term">{t('review.listen')}</div><Speak term={word!.english} notify={notify}/></>:null}
 {session!.revealed?<><div className={'meaning '+(prompt.answerLanguage==='en'?'english-answer':'')} dir={prompt.answerLanguage==='en'?'ltr':'rtl'} lang={prompt.answerLanguage}>{prompt.answer}</div><OtherAnswers prompt={prompt}/>{word!.ipa&&<span className="ipa-review" dir="ltr">{word!.ipa}</span>}<Speak term={word!.english} notify={notify}/>
 {word!.example&&<div className="example" lang="en">{word!.example}</div>}{word!.exampleTranslation&&<div className="thin" lang="fa" dir="rtl">{word!.exampleTranslation}</div>}</>:card.seed.kind==='context'?<div className="hint">{t('review.contextHint')}</div>:null}
 </div></div></div>
 <div className="review-footer">{session!.revealed?<div className={'grade-row '+(grades.length>2?'expanded':'')}>{grades.map(name=><button key={name} className={'grade '+name} data-grade={name} disabled={busy} onClick={()=>void doGrade(name)}>{gradeLabel[name]}{preview?.[name]&&<small>{relative(preview[name],clock)}</small>}</button>)}</div>:
 <button className="primary" disabled={busy} onClick={()=>void commit(d=>reveal(d))}>{t('review.reveal')}</button>}</div>
 </>}
 </section>}
 {managing&&<CategoryManager data={data} busy={busy} save={commit} onClose={()=>setManaging(false)} onAddWord={openNewWord}/>}
 {editor!==undefined&&<WordEditor ipaOpen={ipaOpen} setIpaOpen={setIpaOpen} onListeningInfo={()=>setListeningInfo(true)} categories={data.library.categories} initialCategory={selectedWord?data.library.membership[selectedWord.id]!:(editorCategory??FALLBACK_ID)} key={editor??'new'} word={selectedWord} busy={busy} onClose={()=>setEditor(undefined)} onSave={async(w,reset,category)=>{if(await commit(d=>{
   const saved=w===selectedWord?d:saveWord(d,w,nowISO(),reset);
   return saved.library.membership[w.id]===category?saved:moveWords(saved,[w.id],category);
  },false,true)){setEditor(undefined);notify(t('editor.saved'))}} } onDelete={async id=>{if(await commit(d=>deleteWord(d,id))){setEditor(undefined);notify(t('editor.deleted'))}}}/>}
 {editor!==undefined&&listeningInfo&&<ListeningInfo onClose={()=>setListeningInfo(false)}/>}
 {settings&&<SettingsPage key={restoreEpoch} revision={record.revision} onBackup={setBackupMode} onMethodInfo={setMethodInfo} onNotificationInfo={setNotificationInfo} onSavingChange={saving=>{settingsSavingRef.current=saving;setSettingsSaving(saving)}} data={data} busy={busy} onClose={()=>setSettings(false)} onSave={async(prefs,limit,method)=>{
  if(!await commit(d=>{
   if(d!==data)throw new LocalizedError('settings.changed');
   return applyPreferences(d,prefs,limit,method);
  }))throw new LocalizedError('settings.saveFailed');
 }}/>}
 {settings&&backupMode!==null&&<PersonalBackupSheet mode={backupMode} data={data} onClose={()=>setBackupMode(null)} onBusy={saving=>{settingsSavingRef.current=saving;setSettingsSaving(saving)}} onDone={text=>{setBackupMode(null);notify(text)}} onRestore={async(next,theme)=>{
  // Revalidate/replay before an atomic revision-protected replacement.
  // Device notification settings are already preserved by the backup parser.
  // Current data and appearance become the local rollback source in the same transaction.
  if(!await commit(current=>{if(current!==data)throw new LocalizedError('settings.changed');return next},true,true,getSavedTheme()))throw new LocalizedError('backup.restoreFailed');
  saveTheme(theme);setRestoreEpoch(value=>value+1);
 }}/>}
 {settings&&methodInfo!==null&&<MethodInfo method={methodInfo} onClose={()=>setMethodInfo(null)}/>}
 {settings&&notificationInfo!==null&&<NotificationInfo kind={notificationInfo} onClose={()=>setNotificationInfo(null)}/>}
 {toast&&<div className={'toast '+(reviewOpen?'review-toast':'')} role="status">{toast}</div>}
 </>;
}
