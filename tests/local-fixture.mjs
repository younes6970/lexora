import {parseBackup,serializeBackup} from '../src/backup-format.ts';
import {newLocal} from '../src/domain.ts';

// Only for isolated Playwright contexts. No test hooks in the production app.
async function activeRecord(page,data){
 return page.evaluate(value=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('lexora.local.v1',1);
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result;
   const tx=db.transaction('state',value?'readwrite':'readonly');
   const store=tx.objectStore('state'),read=store.get('active');
   read.onsuccess=()=>{
    if(value)store.put({revision:(read.result?.revision??0)+1,data:value},'active');
   };
   tx.oncomplete=()=>{db.close();resolve(read.result?.data)};
   tx.onabort=()=>{db.close();reject(tx.error)};
  };
 }),data);
}
export async function snapshot(page){
 return JSON.parse(serializeBackup(await activeRecord(page)));
}
export async function seed(page,fixture){
 await page.locator('.app').first().waitFor({state:'attached'});
 const data=await parseBackup(JSON.stringify(fixture),await activeRecord(page)??newLocal());
 await activeRecord(page,data);
 await page.reload();
 await page.getByRole('button',{name:'تنظیمات',exact:true}).waitFor();
}
