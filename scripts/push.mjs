import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import push from 'web-push';

const db=new DatabaseSync(process.env.PUSH_DB||'/data/push.sqlite');
db.exec('CREATE TABLE IF NOT EXISTS config(keys TEXT); CREATE TABLE IF NOT EXISTS jobs(endpoint TEXT PRIMARY KEY, sub TEXT, times TEXT, due INTEGER); CREATE INDEX IF NOT EXISTS byDue ON jobs(due)');
let keys=db.prepare('SELECT keys FROM config').get();
if(!keys){
 keys={keys:JSON.stringify(push.generateVAPIDKeys())};
 db.prepare('INSERT INTO config VALUES (?)').run(keys.keys);
}
const {publicKey,privateKey}=JSON.parse(keys.keys);
push.setVapidDetails(process.env.PUSH_CONTACT,publicKey,privateKey);
const remove=db.prepare('DELETE FROM jobs WHERE endpoint=?');
const save=db.prepare('INSERT OR REPLACE INTO jobs VALUES (?,?,?,?)');
const hosts=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'];
createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 if(req.url==='/push/key'&&req.method==='GET')return res.end(publicKey);
 try{
  if(req.url!=='/push/schedule'||req.method!=='POST'||req.headers['content-type']!=='application/json')throw Error();
  let payload='';
  for await(const chunk of req){payload+=chunk;if(payload.length>8192)throw Error()}
  const {subscription,times}=JSON.parse(payload);
  const {endpoint,keys}=subscription;
  const u=new URL(endpoint);
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.href!==endpoint||
    !(hosts.includes(u.hostname)||u.hostname.endsWith('.notify.windows.com'))||
    !/^[\w-]{87}$/.test(keys.p256dh)||!/^[\w-]{22}$/.test(keys.auth))throw Error();
  if(!Array.isArray(times)||times.length>48||!times.every(t=>Number.isSafeInteger(t)&&t>0&&t<8640000000000000))throw Error();
  times.sort((a,b)=>a-b);
  if(times.length)save.run(endpoint,JSON.stringify({endpoint,keys}),JSON.stringify(times),times[0]);
  else remove.run(endpoint);
  res.writeHead(204).end();
 }catch{res.writeHead(400).end()}
}).listen(8080);
const ready=db.prepare('SELECT * FROM jobs WHERE due<=? LIMIT 50');
let active=false;
setInterval(async()=>{
 if(active)return;
 active=true;
 try{
  const now=Date.now();
  await Promise.all(ready.all(now).map(async job=>{
   const {endpoint,sub,due}=job;
   const remaining=JSON.parse(job.times).filter(t=>t>now);
   if(remaining.length)save.run(endpoint,sub,JSON.stringify(remaining),remaining[0]);
   else remove.run(endpoint);
   if(now-due>3600000)return;
   try{await push.sendNotification(JSON.parse(sub),'review',{TTL:3600,urgency:'high',timeout:10000})}
   catch(e){if([404,410].includes(e.statusCode))remove.run(endpoint);else console.warn('Push failed',e.statusCode)}
  }));
 }finally{active=false}
},2000);
