import {t,formatNumber} from './i18n.ts';
import {useEffect,useMemo,useRef,useState} from 'react';
import {useLayerViewport} from './Sheet.tsx';
import {useCategoryDrag} from './useCategoryDrag.ts';
import {normalizeAnswer} from './lexora-learning-engine.ts';
import {uid,type LocalData} from './domain.ts';
import {createCategory,deleteCategory,FALLBACK_ID,moveWords,renameCategory,reorderCategory,type Category} from './categories.ts';

type Save=(change:(data:LocalData)=>LocalData)=>Promise<boolean>;
type Props={data:LocalData;save:Save;busy:boolean};
const fa=formatNumber;
const categoryName=(category:Category)=>category.id===FALLBACK_ID?t('categories.uncategorized'):category.name;

export function CategorySelect({categories,value,onChange,label,placeholder,disabled=false}:{categories:readonly Category[];value:string;onChange:(id:string)=>void;label:string;placeholder?:string;disabled?:boolean}){
 return <span className="category-picker">
  <select className="category-select" aria-label={label} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>
   {placeholder&&<option value="" disabled>{placeholder}</option>}
   {categories.map(c=><option key={c.id} value={c.id}>{categoryName(c)}</option>)}
  </select>
  <span className="category-chevron" aria-hidden="true"/>
 </span>;
}

export function CategoryManager({data,save,busy,onClose,onAddWord}:Props&{onClose:()=>void;onAddWord:(categoryId:string)=>void}){
 const {categories,words,membership}=data.library;
 const wordCounts=useMemo(()=>{
  const counts=new Map<string,number>();
  for(const word of words){
   const id=membership[word.id]??FALLBACK_ID;
   counts.set(id,(counts.get(id)??0)+1);
  }
  return counts;
 },[words,membership]);
 const [name,setName]=useState(''),[editing,setEditing]=useState('');
 const reset=()=>{setName('');setEditing('')};
 const page=useRef<HTMLElement>(null),heading=useRef<HTMLHeadingElement>(null),input=useRef<HTMLInputElement>(null);
 useLayerViewport(page);
 const drag=useCategoryDrag(categories,(id,index)=>save(d=>reorderCategory(d,id,index)));
 useEffect(()=>{
  const trigger=document.querySelector<HTMLButtonElement>('.vocab-heading .tool');
  heading.current?.focus({preventScroll:true});
  return ()=>trigger?.focus({preventScroll:true});
 },[]);
 useEffect(()=>{
  // Saving can disable the focused button and move focus back to the document.
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!e.defaultPrevented&&!busy&&!document.querySelector('dialog[open]')&&!drag.cancel())onClose()};
  window.addEventListener('keydown',escape);
  return ()=>window.removeEventListener('keydown',escape);
 },[busy,drag.cancel,onClose]);
 return <section ref={page} className="app settings-page category-page" aria-labelledby="category-title">
  <header className="settings-head">
   <button className="icon" aria-label={t('common.back')} disabled={busy} onClick={onClose}>
    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>
   </button>
   <h1 id="category-title" ref={heading} tabIndex={-1}>{t('common.manageCategories')}</h1>
  </header>
  <div className="settings-body">
   <p className="thin">{t('categories.priorityHint')}</p>
   <span className="sr" id="drag-keys">{t('categories.dragKeys')}</span>
   <span className="sr" role="status">{drag.position!==null?t('categories.position',{position:fa(drag.position+1),count:fa(categories.length)}):''}</span>
   <div className="category-list">
   {categories.map((c,i)=><div className="category-row" key={c.id} data-editing={editing===c.id}>
    <button className="category-grip" aria-label={t('categories.drag',{name:categoryName(c)})} aria-describedby="drag-keys"
     disabled={busy||categories.length===1} {...drag.handle(i)}>
     <svg aria-hidden="true" viewBox="0 0 24 24">{[6,12,18].map(y=><g key={y}><circle cx="9" cy={y} r="1.6"/><circle cx="15" cy={y} r="1.6"/></g>)}</svg>
    </button>
    <div className="category-summary">
     <strong dir="auto">{categoryName(c)}</strong>
     <small className="category-count">{t('vocab.count.words',{count:fa(wordCounts.get(c.id)??0)})}</small>
    </div>
    <div className="category-tools">
     <button type="button" className="category-add-word" aria-haspopup="dialog" aria-label={t('categories.addWord',{name:categoryName(c)})} disabled={busy} onClick={e=>{
      drag.cancel();e.currentTarget.focus({preventScroll:true});onAddWord(c.id);
     }}>
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg>
     </button>
     {c.id!==FALLBACK_ID&&<>
     <button aria-label={t('categories.rename')} disabled={busy} onClick={()=>{setEditing(c.id);setName(c.name);input.current?.focus()}}>
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4"/></svg>
     </button>
     <button className="danger" aria-label={t('common.delete')} disabled={busy} onClick={async()=>{
      if(window.confirm(t('categories.confirmDelete',{name:categoryName(c),fallback:t('categories.uncategorized')}))){
       if(await save(d=>deleteCategory(d,c.id,true))&&editing===c.id)reset();
      }
     }}>
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 6h18M9 6V3h6v3M5 6l1 13q0 2 2 2h8q2 0 2-2l1-13M10 10v7m4-7v7"/></svg>
     </button>
    </>}
    </div>
   </div>)}
   </div>
  </div>
  <form className="settings-footer category-form" onSubmit={async e=>{
   e.preventDefault();
   if(!name.trim()||busy)return;
   const id=editing||uid();
   if(await save(d=>editing?renameCategory(d,id,name):createCategory(d,id,name))){
    if(!editing)requestAnimationFrame(()=>page.current?.querySelector('.category-row:last-child')?.scrollIntoView({block:'nearest'}));
    reset();
   }
  }}>
   <input ref={input} id="category-name" aria-label={t('categories.name')} placeholder={t('categories.name')} required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/>
   <button className="tool" disabled={busy||!name.trim()}>{editing?t('categories.saveName'):t('common.add')}</button>
   {editing&&<button type="button" className="tool" onClick={reset}>{t('common.cancel')}</button>}
  </form>
 </section>;
}

export function Vocabulary({data,save,busy,filter,onFilter,search,setSearch,onManage,onEdit,notify}:Props&{
 search:string;setSearch:(value:string)=>void;filter:string;onFilter:(id:string)=>void;onManage:()=>void;onEdit:(id:string)=>void;notify:(message:string)=>void;
}){
 const {words,categories,membership}=data.library;
 const [chosen,setChosen]=useState<string[]|null>(null);
 const [target,setTarget]=useState('');
 const selected=new Set(chosen);
 const names=new Map(categories.map(c=>[c.id,categoryName(c)]));
 const scoped=words.filter(w=>!filter||membership[w.id]===filter);
 const destinations=categories.filter(c=>c.id!==filter);
 const moving=(chosen??[]).filter(id=>Object.hasOwn(membership,id)&&membership[id]!==target);
 const en=normalizeAnswer(search,'en'),faSearch=normalizeAnswer(search,'fa');
 const filtered=scoped.filter(w=>!search.trim()||normalizeAnswer(w.english,'en').includes(en)||normalizeAnswer(w.persian,'fa').includes(faSearch));
 return <>
  <div className="vocab-heading">
   <h1 className="title">{t('common.myWords')}</h1>
   <button className="tool" onClick={()=>{setChosen(null);onManage()}}>
    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 8V6a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8h9"/></svg>
    {t('vocab.manageCategories')}
   </button>
  </div>
  <div className="vocab-search">
   <div className="search-field">
   <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg>
   <input aria-label={t('vocab.searchLabel')} id="search" type="search" className="search" placeholder={t('vocab.searchPlaceholder')} value={search} onChange={e=>setSearch(e.target.value)} autoComplete="off"/>
   </div>
   {categories.length>1&&<button className="tool" disabled={busy||(!chosen&&!scoped.length)} aria-pressed={chosen!==null} onClick={()=>{setChosen(chosen?null:[]);setTarget('')}}>{chosen?t('common.cancel'):t('vocab.select')}</button>}
  </div>
  <div className="category-filters" role="group" aria-label={t('categories.filter')}>
   {[{id:'',name:t('categories.all')},...categories].map(c=><button key={c.id} aria-pressed={filter===c.id} onClick={()=>{onFilter(c.id);setChosen(null)}}>{categoryName(c)}</button>)}
  </div>
  {chosen&&<div className="vocab-search">
   <CategorySelect categories={destinations} label={t('categories.destination')} placeholder={t('categories.destination')} value={target} onChange={setTarget} disabled={busy}/>
   <button className="tool" disabled={!target||!moving.length||busy} onClick={async()=>{
    if(await save(d=>moveWords(d,moving,target))){setChosen(null);notify(t('vocab.moved',{count:fa(moving.length)}))}
   }}>{t('vocab.move',{count:fa(moving.length)})}</button>
  </div>}
  <p className="sub vocab-count">{t('vocab.count.words',{count:fa(scoped.length)})}</p>
  <div className="word-list">
  {filtered.map(w=>{
   const checked=selected.has(w.id);
   return <button className="word-row" key={w.id} aria-pressed={chosen?checked:undefined} disabled={busy} onClick={()=>chosen?
    setChosen(checked?chosen.filter(id=>id!==w.id):[...chosen,w.id]):onEdit(w.id)}>
    {chosen&&<span className="initial" aria-hidden="true">{checked?'✓':''}</span>}
    <span className="word-body"><b lang="en" dir="ltr">{w.english}</b><small lang="fa" dir="rtl">{w.persian}</small>
     {!filter&&categories.length>1&&<small className="word-category" dir="auto">{names.get(membership[w.id]!)}</small>}</span>
   </button>
  })}
  {!filtered.length&&<p className="thin">{search?t('vocab.emptySearch'):t('vocab.empty')}</p>}
  </div>
 </>;
}
