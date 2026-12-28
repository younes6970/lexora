import type {LocalData} from './domain.ts';

export const FALLBACK_ID='uncategorized';
const fallback={id:FALLBACK_ID,name:'بدون دسته‌بندی'};
export type Category=Readonly<{id:string;name:string}>;
export interface Organization {
 // Array order is the user's priority. Membership always refers to stable IDs.
 categories:readonly Category[];
 membership:Readonly<Record<string,string>>;
}
const MAX_CATEGORIES=10_000;

export function initialOrganization(wordIds:Iterable<string>=[]):Organization{
 return {categories:[{...fallback}],membership:Object.fromEntries(Array.from(wordIds,id=>[id,FALLBACK_ID]))};
}

function checkName(name:string){
 if(typeof name!=='string'||!name.trim()||name.trim()!==name||name.length>120)
  throw new Error('Invalid category name');
}
function checkCategories(categories:readonly Category[]){
 if(!Array.isArray(categories)||categories.length>MAX_CATEGORIES)throw new Error('Invalid category list');
 const ids=new Set<string>();
 for(const c of categories){
  if(!c||typeof c.id!=='string'||!c.id||c.id.length>255||c.id.trim()!==c.id||ids.has(c.id))
   throw new Error('Invalid or duplicate category ID');
  checkName(c.name);
  if(c.id===FALLBACK_ID&&c.name!==fallback.name)throw new Error('Invalid fallback name');
  ids.add(c.id);
 }
 if(!ids.has(FALLBACK_ID))throw new Error('Missing fallback category');
 return ids;
}

export function validateOrganization({categories,membership}:Organization,words:ReadonlySet<string>){
 const ids=checkCategories(categories);
 if(!membership||typeof membership!=='object'||Array.isArray(membership)||Object.keys(membership).length!==words.size)
  throw new Error('Invalid category membership');
 for(const id of words){
  if(!Object.hasOwn(membership,id)||!ids.has(membership[id]!))throw new Error('Missing or unknown category reference');
 }
}

function replaceCategories(data:LocalData,categories:readonly Category[]):LocalData{
 checkCategories(categories);
 return {...data,library:{...data.library,categories}};
}
export function createCategory(data:LocalData,id:string,name:string){
 return replaceCategories(data,[...data.library.categories,{id,name:name.trim()}]);
}
export function renameCategory(data:LocalData,id:string,name:string){
 const {categories}=data.library;
 if(id===FALLBACK_ID||!categories.some(c=>c.id===id))throw new Error('Cannot rename category');
 return replaceCategories(data,categories.map(c=>c.id===id?{id,name:name.trim()}:c));
}
export function reorderCategory(data:LocalData,id:string,index:number){
 const categories=[...data.library.categories];
 const from=categories.findIndex(c=>c.id===id);
 if(from<0||!Number.isInteger(index)||index<0||index>=categories.length)throw new Error('Invalid category position');
 if(from===index)return data;
 const [item]=categories.splice(from,1);
 categories.splice(index,0,item!);
 return replaceCategories(data,categories);
}
export function moveWords(data:LocalData,wordIds:readonly string[],target:string):LocalData{
 if(!data.library.categories.some(c=>c.id===target))throw new Error('Unknown target category');
 const membership={...data.library.membership};
 for(const id of wordIds){
  if(typeof id!=='string'||!Object.hasOwn(membership,id))throw new Error('Unknown word');
  membership[id]=target;
 }
 return {...data,library:{...data.library,membership}};
}
export function deleteCategory(data:LocalData,id:string,confirmed=false){
 if(!confirmed||id===FALLBACK_ID)throw new Error('Category deletion requires confirmation and a non-default category');
 const {categories,membership}=data.library;
 if(!categories.some(c=>c.id===id))throw new Error('Unknown category');
 const affected=Object.keys(membership).filter(key=>membership[key]===id);
 return replaceCategories(moveWords(data,affected,FALLBACK_ID),categories.filter(c=>c.id!==id));
}
