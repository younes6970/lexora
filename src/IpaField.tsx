import {useRef,useState,useLayoutEffect} from 'react';
import {Sheet} from './Sheet.tsx';
import {t} from './i18n.ts';
import {editIpa,ipaCaret,ipaGroups,IPA_LIMIT} from './ipa.ts';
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
 n:'no',l:'leg',w:'wet',j:'yes',i:'happy',
};
type Edit={value:string;start:number;end:number};
export function IpaKeyboard({word,initial,selection,close,apply}:{word:string;initial:string;selection:[number,number];close:()=>void;apply:(value:string)=>void}){
 const [group,setGroup]=useState<Group>('common');
 const history=useRef<Edit[]>([]);
 const [canUndo,setCanUndo]=useState(false);
 const [full,setFull]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 const [start,end]=selection;
 useLayoutEffect(()=>{input.current?.setSelectionRange(start,end)},[start,end]);
 const grid=useRef<HTMLDivElement>(null);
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
 }
 function undo(){
  const last=history.current.pop();
  if(!last)return;
  input.current!.value=last.value;
  select(last.start,last.end);
  setFull(false);setCanUndo(history.current.length>0);
 }
 function press(key:string){
  const el=input.current!;
  const result=editIpa(el.value,el.selectionStart??0,el.selectionEnd??0,key);
  setFull(!result);
  if(!result)return;
  if(result.value!==el.value)remember();
  el.value=result.value;
  select(result.caret);
 }
 return <Sheet title={t('ipa.open')} onClose={close} footer={<>
    <button type="button" className="ipa-undo" aria-label={t('ipa.undo')} onClick={undo} disabled={!canUndo}>↶</button>
  <button type="button" className="primary" onClick={()=>apply(input.current!.value)}>{t('ipa.done')}</button>
 </>}>
  <div className="ipa-pad" onKeyDown={e=>{if(e.key==='Enter'&&e.target===input.current){e.preventDefault();apply(input.current.value)}}}>
   {word&&<div className="ipa-word" dir="ltr" lang="en">{word}</div>}
   <div className="ipa-display" dir="ltr">
    <button type="button" aria-label={t('ipa.left')} onClick={()=>move(-1)}>‹</button>
    <input {...fieldProps} inputMode="none" aria-label={t('ipa.draft')} defaultValue={initial}
    ref={input} onBeforeInput={remember} onInput={()=>setFull(false)}/>
    <button type="button" aria-label={t('ipa.right')} onClick={()=>move(1)}>›</button>
   </div>
   {full&&<span role="alert" className="thin">{t('ipa.limit')}</span>}
   <div className="ipa-tabs">
    {(Object.keys(labels) as Group[]).map(id=><button type="button" key={id} aria-pressed={group===id}
     onClick={e=>{setGroup(id);grid.current!.scrollTop=0;e.currentTarget.scrollIntoView({block:'nearest',inline:'nearest'})}}>{labels[id]}</button>)}
   </div>
   <div className="ipa-grid" dir="ltr" ref={grid}>
    {ipaGroups[group].split(' ').map(key=><button type="button" key={key} aria-label={key} onMouseDown={e=>e.preventDefault()} onClick={()=>press(key)}>
     <span>{key}</span>{group==='common'&&examples[key]&&<small lang="en">{examples[key]}</small>}
    </button>)}
   </div>
   <div className="ipa-tools" dir="ltr">
    {['/','ˈ','ˌ','ː',' ',''].map(key=><button type="button" key={key} aria-label={key===''?t('ipa.erase'):key===' '?t('ipa.space'):undefined}
     onMouseDown={e=>e.preventDefault()} onClick={()=>press(key)}>{key===''?'⌫':key===' '?t('ipa.space'):key}</button>)}
   </div>
  </div>
 </Sheet>;
}
