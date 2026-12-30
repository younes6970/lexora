import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {newLocal} from '../src/domain.ts';
import {serializeBackup} from '../src/backup-format.ts';
import {createCardSeeds} from '../src/lexora-learning-engine.ts';
import {seed,snapshot} from './local-fixture.mjs';
const url=process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
const at='2026-03-01T10:00:00.000Z',now='2026-12-30T06:45:00.000Z';
function fixture(size,method){
 const d=newLocal();d.library.words=Array.from({length:size},(_,i)=>({id:'w'+i,english:'Word '+i,persian:'واژه '+i}));
 d.library.membership=Object.fromEntries(d.library.words.map(w=>[w.id,'uncategorized']));
 const j=d.library.engine;j.schedulerId=method;j.seeds=d.library.words.flatMap(w=>createCardSeeds(w,at));
 j.events=j.seeds.filter(s=>s.kind==='recognition').map((s,i)=>({id:'r'+i,cardId:s.id,type:'review',at,rating:'good',assessment:'self'}));
 return JSON.parse(serializeBackup(d,now));
}
const summary=a=>({median:Math.round([...a].sort((a,b)=>a-b)[Math.floor(a.length/2)]),max:Math.round(Math.max(...a))});
try{
 for(const [size,method,throttle,rounds] of [[100,'fsrs:7',4,8],[1000,'fsrs:7',4,12],[5000,'fsrs:7',1,5],[1000,'sm2:1',4,5],[1000,'leitner:1',4,5]]){
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'fa-IR'});const p=await ctx.newPage();p.setDefaultTimeout(30000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('crash',()=>errors.push('Page crashed'));
  await p.addInitScript(()=>{window.__long=[];try{new PerformanceObserver(l=>window.__long.push(...l.getEntries().map(e=>e.duration))).observe({type:'longtask',buffered:true})}catch{}});
  await p.clock.setFixedTime(new Date(now));await p.goto(url);await seed(p,fixture(size,method));
  const cdp=await ctx.newCDPSession(p);await cdp.send('Emulation.setCPUThrottlingRate',{rate:throttle});
  await p.evaluate(()=>{window.__long=[]});
  const before=await snapshot(p);await p.getByRole('button',{name:'شروع مرور',exact:true}).click();
  const reveal=[],grade=[];
  for(let i=0;i<rounds;i++){
   let start=performance.now();await p.getByRole('button',{name:'نمایش پاسخ',exact:true}).click();await p.locator('[data-grade=good]:enabled').waitFor();reveal.push(performance.now()-start);
   start=performance.now();await p.locator('[data-grade=good]').click();await p.getByRole('button',{name:'نمایش پاسخ',exact:true}).waitFor();grade.push(performance.now()-start);
  }
  await p.getByRole('button',{name:'توقف و ادامه بعداً',exact:true}).click();await p.reload();await p.getByRole('button',{name:'ادامه تمرین',exact:true}).waitFor();
  const after=await snapshot(p);assert.equal(after.data.library.words.length,size);assert.equal(after.data.library.engine.events.length,before.data.library.engine.events.length+rounds);assert.equal(after.data.session.reviewIds.length,rounds);assert.deepEqual(errors,[]);
  const long=await p.evaluate(()=>window.__long);console.log(JSON.stringify({size,method,throttle,reveal:summary(reveal),grade:summary(grade),reloadLongTasks:long.length,reloadMax:Math.round(Math.max(0,...long))}));
  await ctx.close();
 }
}finally{await browser.close()}
