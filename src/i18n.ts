import fa from './locales/fa.json' with {type:'json'};

export type MessageKey=keyof typeof fa.messages;
export type MessageCatalog=Readonly<Record<MessageKey,string>>;
export type LocaleResource=Readonly<{language:string;locale:string;direction:'ltr'|'rtl';messages:MessageCatalog}>;
export type MessageParams=Readonly<Record<string,string|number>>;

// V1 intentionally ships Persian only. Add a complete catalog and locale selection
// in a separate feature; locale is UI-only, never a vocabulary/scheduler setting.
const direction=fa.direction;
if(direction!=='rtl'&&direction!=='ltr')throw new Error('Invalid UI locale direction');
export const uiLocale:LocaleResource={...fa,direction};
export function createTranslator(catalog:MessageCatalog){
 return (key:MessageKey,params:MessageParams={}):string=>{
  const template=catalog[key];
  return template.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g,(_,name:string)=>{
   if(!Object.hasOwn(params,name))throw new Error('Missing translation parameter: '+key+'.'+name);
   return String(params[name]);
  });
 };
}
export const t=createTranslator(uiLocale.messages);
const numberFormatter=new Intl.NumberFormat(uiLocale.locale);
export const formatNumber=(value:number)=>numberFormatter.format(value);
export class LocalizedError extends Error{
 readonly key:MessageKey;
 readonly params:MessageParams;
 constructor(key:MessageKey,params:MessageParams={}){
  super(t(key,params));this.name='LocalizedError';this.key=key;this.params=params;
 }
}
const diagnosticMessages:Readonly<Partial<Record<string,MessageKey>>>={
 'Invalid category name':'errors.invalidCategoryName',
 'Invalid category list':'errors.categoryList',
 'Cannot rename category':'errors.categoryRename',
 'Invalid category position':'errors.categoryPosition',
 'Unknown target category':'errors.categoryTarget',
 'Unknown category':'errors.categoryTarget',
 'Unknown word':'errors.unknownWord',
 'Category deletion requires confirmation and a non-default category':'errors.categoryDelete',
 'Review must be revealed before rating':'errors.reviewReveal',
 'Last review changed; cannot undo safely':'errors.undoConflict',
 'Use exactly one ___ blank in the cloze sentence':'editor.clozeBlank',
 'Cloze needs one blank and at least one curated answer':'editor.clozeAnswerRequired',
 'cloze answer must be nonempty text':'editor.clozeAnswerRequired',
 'English must be nonempty text':'errors.englishRequired',
 'Persian must be nonempty text':'errors.persianRequired',
 'Queue time predates journal':'errors.clock',
 'Event time predates journal':'errors.clock',
 'Storage write aborted':'storage.interrupted',
 'Local state changed in another tab. Reload before continuing.':'storage.conflict',
 'Meaning or term changed; confirm reset of the review history':'errors.resetConfirmation',
};
const storageMessages:Readonly<Partial<Record<string,MessageKey>>>={
 QuotaExceededError:'storage.full',SecurityError:'storage.denied',NotAllowedError:'storage.denied',
 AbortError:'storage.interrupted',DataCloneError:'storage.invalidData',InvalidStateError:'storage.closed',
 TransactionInactiveError:'storage.interrupted',VersionError:'storage.closed',NotFoundError:'storage.closed',
};
export function uiMessage(error:unknown,fallback:MessageKey='errors.operationFailed'):string{
 if(error instanceof LocalizedError)return t(error.key,error.params);
 if(error instanceof Error){
  const key=Object.hasOwn(diagnosticMessages,error.message)?diagnosticMessages[error.message]:undefined;
  return t(key??(Object.hasOwn(storageMessages,error.name)?storageMessages[error.name]:undefined)??fallback);
 }
 return t(fallback==='errors.operationFailed'?'common.unknownError':fallback);
}
