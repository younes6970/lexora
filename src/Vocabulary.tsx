import {t,formatNumber} from './i18n.ts';
import {useState} from 'react';
import {Sheet} from './Sheet.tsx';
import {normalizeAnswer} from './lexora-learning-engine.ts';
import {uid,type LocalData} from './domain.ts';
import {createCategory,deleteCategory,FALLBACK_ID,moveWords,renameCategory,reorderCategory,type Category} from './categories.ts';

type Save=(change:(data:LocalData)=>LocalData)=>Promise<boolean>;
type Props={data:LocalData;save:Save;busy:boolean};
const fa=formatNumber;
const categoryName=(category:Category)=>category.id===FALLBACK_ID?t('categories.uncategorized'):category.name;

export function CategorySelect({categories,value,onChange,label}:{categories:readonly Category[];value:string;onChange:(id:string)=>void;label:string}){
 return <select className="category-select" aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>
  {categories.map(c=><option key={c.id} value={c.id}>{categoryName(c)}</option>)}
 </select>;
}

export function CategoryManager({data,save,busy,onClose}:Props&{onClose:()=>void}){
 const {categories}=data.library;
 const [name,setName]=useState(''),[editing,setEditing]=useState('');
 const reset=()=>{setName('');setEditing('')};
 return <Sheet title={t('common.manageCategories')} onClose={onClose} busy={busy} footer={
  <form className="category-form" onSubmit={async e=>{
   e.preventDefault();
   if(!name.trim()||busy)return;
   const id=editing||uid();
   if(await save(d=>editing?renameCategory(d,id,name):createCategory(d,id,name)))reset();
  }}>
   <input id="category-name" aria-label={t('categories.name')} placeholder={t('categories.name')} required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/>
   <button className="tool" disabled={busy||!name.trim()}>{editing?t('categories.saveName'):t('common.add')}</button>
   {editing&&<button type="button" className="tool" onClick={reset}>{t('common.cancel')}</button>}
  </form>}>
  <p className="thin">{t('categories.priorityHint')}</p>
  {categories.map((c,i)=><div className="category-row" key={c.id}>
   <strong dir="auto">{categoryName(c)}</strong>
   <div className="category-tools">
    <button className="tool" aria-label={t('categories.moveUp',{name:categoryName(c)})} disabled={busy||i===0} onClick={()=>void save(d=>reorderCategory(d,c.id,i-1))}>↑</button>
    <button className="tool" aria-label={t('categories.moveDown',{name:categoryName(c)})} disabled={busy||i===categories.length-1} onClick={()=>void save(d=>reorderCategory(d,c.id,i+1))}>↓</button>
    {c.id!==FALLBACK_ID&&<>
     <button className="tool" disabled={busy} onClick={()=>{setEditing(c.id);setName(c.name);document.getElementById('category-name')?.focus()}}>{t('categories.rename')}</button>
     <button className="tool danger" disabled={busy} onClick={async()=>{
      if(window.confirm(t('categories.confirmDelete',{name:categoryName(c),fallback:t('categories.uncategorized')}))){
       if(await save(d=>deleteCategory(d,c.id,true))&&editing===c.id)reset();
      }
     }}>{t('common.delete')}</button>
    </>}
   </div>
  </div>)}
 </Sheet>;
}

export function Vocabulary({data,save,busy,filter,onFilter,search,setSearch,onManage,onEdit}:Props&{
 search:string;setSearch:(value:string)=>void;filter:string;onFilter:(id:string)=>void;onManage:()=>void;onEdit:(id:string)=>void;
}){
 const {words,categories,membership}=data.library;
 const [chosen,setChosen]=useState<string[]|null>(null);
 const [target,setTarget]=useState(FALLBACK_ID);
 const selected=new Set(chosen);
 const names=new Map(categories.map(c=>[c.id,categoryName(c)]));
 const scoped=words.filter(w=>!filter||membership[w.id]===filter);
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
   {categories.length>1&&<button className="tool" onClick={()=>{setChosen(chosen?null:[]);setTarget(categories.find(c=>c.id!==filter)?.id??FALLBACK_ID)}}>{chosen?t('common.cancel'):t('vocab.select')}</button>}
  </div>
  <div className="category-filters" role="group" aria-label={t('categories.filter')}>
   {[{id:'',name:t('categories.all')},...categories].map(c=><button key={c.id} aria-pressed={filter===c.id} onClick={()=>{onFilter(c.id);setChosen(null)}}>{categoryName(c)}</button>)}
  </div>
  {chosen&&<div className="vocab-search">
   <CategorySelect categories={categories} label={t('categories.destination')} value={target} onChange={setTarget}/>
   <button className="tool" disabled={!chosen.length||busy} onClick={async()=>{
    if(await save(d=>moveWords(d,chosen,target)))setChosen(null);
   }}>{t('vocab.move',{count:fa(chosen.length)})}</button>
  </div>}
  <p className="sub vocab-count">{t('vocab.count.words',{count:fa(scoped.length)})}</p>
  <div className="word-list">
  {filtered.map(w=>{
   const checked=selected.has(w.id);
   return <button className="word-row" key={w.id} aria-pressed={chosen?checked:undefined} onClick={()=>chosen?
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
