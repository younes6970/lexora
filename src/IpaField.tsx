import {useRef,useState,useLayoutEffect,useEffect,type PointerEvent} from 'react';
import {Sheet} from './Sheet.tsx';
import {t} from './i18n.ts';
import {editIpa,ipaCaret,ipaGroups,IPA_LIMIT,relatedIpa} from './ipa.ts';
import {ipaHaptic} from './ipa-haptics.ts';
import './ipa.css';

type Group=keyof typeof ipaGroups;
const labels:Record<Group,string>={
 common:t('ipa.common'),vowels:t('ipa.vowels'),consonants:t('ipa.consonants'),
 other:t('ipa.other'),marks:t('ipa.marks'),prosody:t('ipa.prosody'),
};
export const fieldProps={dir:'ltr',maxLength:IPA_LIMIT,autoComplete:'off',autoCapitalize:'none',autoCorrect:'off',spellCheck:false,placeholder:'/ˈbjuːtɪfəl/'} as const;

const examples:Record<string,string>={
 ə:'about',ɪ:'sit',ʊ:'put',æ:'cat',ʌ:'sun',ɒ:'hot',ɔ:'law',ɑ:'palm',ɜ:'bird',ɚ:'water',ɝ:'turn',ɛ:'bed',
 ɹ:'red',ʃ:'ship',ʒ:'vision',θ:'think',ð:'this',ŋ:'sing',tʃ:'chair',dʒ:'jam',eɪ:'day',aɪ:'my',ɔɪ:'boy',
 aʊ:'now',oʊ:'go',əʊ:'home',ɪə:'near',eə:'hair',ʊə:'tour','iː':'see','uː':'blue',
 p:'pen',b:'bat',t:'tea',d:'dog',k:'key',ɡ:'get',f:'fish',v:'van',s:'sea',z:'zoo',h:'hat',m:'man',
 n:'no',l:'leg',w:'wet',j:'yes',i:'happy',e:'bed',
};
type Edit={value:string;start:number;end:number};
type Held={id:number;x:number;y:number;button:HTMLButtonElement};
function KeyIcon({name}:{name:'undo'|'left'|'right'|'erase'|'space'|'check'}){
 return <svg aria-hidden="true" viewBox="0 0 24 24">{name==='undo'?<path d="M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3"/>:name==='left'?<path d="m14 6-6 6 6 6"/>:name==='right'?<path d="m10 6 6 6-6 6"/>:name==='erase'?<path d="M9 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-7-7 7-7Zm3 4 6 6m0-6-6 6"/>:name==='space'?<path d="M4 10v5h16v-5"/>:<path d="m5 12 4 4L19 6"/>}</svg>
}
export function IpaKeyboard({word,initial,selection,close,apply}:{word:string;initial:string;selection:[number,number];close:()=>void;apply:(value:string)=>void}){
 const [group,setGroup]=useState<Group>('common');
 const history=useRef<Edit[]>([]);
 const [canUndo,setCanUndo]=useState(false);
 const [full,setFull]=useState(false);
 const [related,setRelated]=useState<string|null>(null);
 const input=useRef<HTMLInputElement>(null);
 const [start,end]=selection;
 useLayoutEffect(()=>{input.current?.setSelectionRange(start,end)},[start,end]);
 const grid=useRef<HTMLDivElement>(null),relatedPanel=useRef<HTMLDivElement>(null),keyboardOrigin=useRef<HTMLButtonElement|null>(null);
 useLayoutEffect(()=>{if(related&&keyboardOrigin.current)relatedPanel.current?.querySelector<HTMLButtonElement>('.ipa-related-keys button')?.focus({preventScroll:true})},[related]);
 const held=useRef<Held|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const suppressed=useRef<HTMLButtonElement|null>(null);
 function stopHold(){
  if(timer.current!==null)clearTimeout(timer.current);
  timer.current=null;held.current=null;
 }
 useEffect(()=>{
  const cancel=()=>{stopHold();suppressed.current=null};
  window.addEventListener('blur',cancel);document.addEventListener('visibilitychange',cancel);
  return()=>{cancel();window.removeEventListener('blur',cancel);document.removeEventListener('visibilitychange',cancel)};
 },[]);
 function remember(){
  const el=input.current!;
  if(history.current.length>=80)history.current.shift();
  history.current.push({value:el.value,start:el.selectionStart??0,end:el.selectionEnd??0});
  setCanUndo(true);
 }
 function select(start:number,end=start){
  const el=input.current!;
  el.focus({preventScroll:true});
  el.setSelectionRange(start,end);
 }
 function move(direction:-1|1){
  const el=input.current!,a=el.selectionStart??0,b=el.selectionEnd??0;
  select(a===b?ipaCaret(el.value,a,direction):direction===1?b:a);
  setRelated(null);ipaHaptic();
 }
 function undo(){
  const last=history.current.pop();
  if(!last)return;
  input.current!.value=last.value;
  select(last.start,last.end);
  setFull(false);setCanUndo(history.current.length>0);setRelated(null);ipaHaptic();
 }
 function press(key:string){
  const el=input.current;
  if(!el)return false;
  const result=editIpa(el.value,el.selectionStart??0,el.selectionEnd??0,key);
  setFull(!result);
  if(!result)return false;
  if(result.value===el.value){select(result.caret);return false}
  remember();el.value=result.value;select(result.caret);ipaHaptic();return true;
 }
 function openRelated(key:string,origin:HTMLButtonElement|null=null){keyboardOrigin.current=origin;setRelated(key);ipaHaptic()}
 function dismissRelated(){keyboardOrigin.current?.focus({preventScroll:true});keyboardOrigin.current=null;setRelated(null)}
 function startHold(e:PointerEvent<HTMLButtonElement>,key:string){
  if(!e.isPrimary||e.button!==0)return;
  stopHold();suppressed.current=null;
  const button=e.currentTarget;
  if(key!==''&&!relatedIpa(key).length)return;
  held.current={id:e.pointerId,x:e.clientX,y:e.clientY,button};
  timer.current=setTimeout(()=>{
   if(!held.current)return;
   suppressed.current=button;
   if(key!==''){openRelated(key);return}
   setRelated(null);
   const repeat=()=>{if(held.current&&press(''))timer.current=setTimeout(repeat,95)};
   repeat();
  },key===''?400:480);
 }
 function moveHold(e:PointerEvent<HTMLButtonElement>){
  const h=held.current;
  if(h&&h.id===e.pointerId&&Math.hypot(e.clientX-h.x,e.clientY-h.y)>10){suppressed.current=h.button;stopHold()}
 }
 function releaseHold(e:PointerEvent<HTMLButtonElement>){if(held.current?.id===e.pointerId)stopHold()}
 function keyEvents(key:string){return {
  'aria-keyshortcuts':relatedIpa(key).length?'Alt+ArrowDown':undefined,
  'data-related':relatedIpa(key).length>0||undefined,
  onMouseDown:(e:React.MouseEvent)=>e.preventDefault(),
  onPointerDown:(e:PointerEvent<HTMLButtonElement>)=>startHold(e,key),onPointerMove:moveHold,
  onPointerUp:releaseHold,onPointerCancel:releaseHold,onPointerLeave:releaseHold,onLostPointerCapture:releaseHold,
  onContextMenu:(e:React.MouseEvent)=>{e.preventDefault();if(relatedIpa(key).length){suppressed.current=e.currentTarget as HTMLButtonElement;stopHold();openRelated(key)}},
  onKeyDown:(e:React.KeyboardEvent<HTMLButtonElement>)=>{if(e.altKey&&e.key==='ArrowDown'&&relatedIpa(key).length){e.preventDefault();openRelated(key,e.currentTarget)}},
  onClick:(e:React.MouseEvent<HTMLButtonElement>)=>{
   if(suppressed.current===e.currentTarget&&e.detail!==0){suppressed.current=null;return}
   suppressed.current=null;setRelated(null);press(key);
  },
 }}
 return <Sheet title={t('ipa.open')} onClose={close} footer={
  <button type="button" className="primary ipa-confirm" onClick={()=>apply(input.current!.value)}><KeyIcon name="check"/>{t('ipa.done')}</button>
 }>
  <div className="ipa-pad" onKeyDown={e=>{if(e.key==='Enter'&&e.target===input.current){e.preventDefault();apply(input.current.value)}}}>
   <div className="ipa-preview">
    {word&&<div className="ipa-word" dir="ltr" lang="en">{word}</div>}
    <div className="ipa-display" dir="ltr">
     <input {...fieldProps} inputMode="none" aria-label={t('ipa.draft')} defaultValue={initial}
      ref={input} onBeforeInput={remember} onInput={()=>{setFull(false);setRelated(null)}}/>
    </div>
    {full&&<span role="alert" className="ipa-limit">{t('ipa.limit')}</span>}
    <div className="ipa-edit-tools" dir="ltr">
     <button type="button" className="ipa-undo" aria-label={t('ipa.undo')} onMouseDown={e=>e.preventDefault()} onClick={undo} disabled={!canUndo}><KeyIcon name="undo"/></button>
     <div className="ipa-caret-tools">
      <button type="button" aria-label={t('ipa.left')} onMouseDown={e=>e.preventDefault()} onClick={()=>move(-1)}><KeyIcon name="left"/></button>
      <button type="button" aria-label={t('ipa.right')} onMouseDown={e=>e.preventDefault()} onClick={()=>move(1)}><KeyIcon name="right"/></button>
     </div>
     <button type="button" className="ipa-erase" aria-label={t('ipa.erase')} {...keyEvents('')}><KeyIcon name="erase"/></button>
    </div>
   </div>
   <div className="ipa-tabs">
    {(Object.keys(labels) as Group[]).map(id=><button type="button" key={id} aria-pressed={group===id}
     onClick={e=>{stopHold();setRelated(null);setGroup(id);grid.current!.scrollTop=0;e.currentTarget.scrollIntoView({block:'nearest',inline:'nearest'})}}>{labels[id]}</button>)}
   </div>
   <div className="ipa-keyboard">
    {related!==null&&<div className="ipa-related" ref={relatedPanel} role="group" aria-label={t('ipa.related')}>
     <div className="ipa-related-head"><span>{t('ipa.related')} <b dir="ltr">{related}</b></span><button type="button" onClick={dismissRelated} aria-label={t('ipa.relatedDismiss')}><KeyIcon name="left"/></button></div>
     <div className="ipa-related-keys" dir="ltr">{[related,...relatedIpa(related)].map(key=><button type="button" key={key} aria-label={key} onMouseDown={e=>e.preventDefault()} onClick={()=>{press(key);setRelated(null)}}>{key}</button>)}</div>
    </div>}
    <div className="ipa-grid" dir="ltr" ref={grid}>
     {ipaGroups[group].split(' ').map(key=><button type="button" key={key} aria-label={key} {...keyEvents(key)}>
      <span>{key}</span>{group==='common'&&examples[key]&&<small lang="en">{examples[key]}</small>}
     </button>)}
    </div>
    <div className="ipa-tools" dir="ltr">
     {['/','ˈ','ˌ','ː',' '].map(key=><button type="button" key={key} aria-label={key===' '?t('ipa.space'):key} {...keyEvents(key)}>{key===' '?<><KeyIcon name="space"/><span>{t('ipa.space')}</span></>:key}</button>)}
    </div>
   </div>
   <p className="ipa-tip">{t('ipa.holdHint')}</p>
  </div>
 </Sheet>;
}
