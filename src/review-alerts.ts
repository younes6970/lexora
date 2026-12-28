// Only this range belongs to review alerts. Daily reminders and test alerts have separate IDs.
export const reviewBase=77200;
const slots=48;
export function upcoming(times:readonly number[],now:number){
 return [...new Set(times.filter(t=>Number.isSafeInteger(t)&&t>now))].sort((a,b)=>a-b).slice(0,slots);
}

interface NativeReviewPort {
 pending():Promise<readonly {id:number}[]>;
 cancel(ids:{id:number}[]):Promise<void>;
 schedule(entries:{id:number;at:Date}[]):Promise<void>;
}

export async function replaceNativeReviews(port:NativeReviewPort,times:readonly number[],stopped:()=>boolean){
 const old=(await port.pending()).filter(n=>n.id>=reviewBase&&n.id<reviewBase+slots);
 if(stopped())return;
 if(old.length)await port.cancel(old.map(({id})=>({id})));
 if(stopped())return;
 const entries=upcoming(times,Date.now()).map((time,i)=>({id:reviewBase+i,at:new Date(time)}));
 if(entries.length)await port.schedule(entries);
}
