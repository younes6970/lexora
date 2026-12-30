import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {NOTIFICATION_SOUND,NOTIFICATION_ICON,planAndroidChannel} from './notification-style.ts';
import config from '../capacitor.config.ts';

test('both native assets are exactly the approved Silk High, in the sound locations and iOS resource target',()=>{
 const read=(name:string)=>readFileSync(new URL('../'+name,import.meta.url));
 const a=read('android/app/src/main/res/raw/'+NOTIFICATION_SOUND),i=read('ios/App/App/'+NOTIFICATION_SOUND);
 assert.deepEqual(i,a);
 assert.equal(createHash('sha256').update(a).digest('hex'),'341bbde034b7ed9184c311bbec72342b576ce3af4a39e4541c5fe957ec383dc4');
 assert.equal(a.toString('ascii',0,4),'RIFF');assert.equal(a.toString('ascii',8,12),'WAVE');
 const p=read('ios/App/App.xcodeproj/project.pbxproj').toString();
 assert.match(p,/path = lexeno_silk\.wav/);
 assert.match(p,/AB1000000000000000000003 \/\* lexeno_silk\.wav in Resources \*\/,/);
 assert.match(read('android/app/src/main/res/drawable/'+NOTIFICATION_ICON+'.xml').toString(),/fillColor="#FFFFFFFF"/);
 assert.equal(config.plugins?.LocalNotifications?.smallIcon,NOTIFICATION_ICON);
});

test('stable review and daily channels share the custom sound without overwriting user choices',()=>{
 const review=planAndroidChannel('review',[]),daily=planAndroidChannel('daily',[]);
 assert.notEqual(review.id,daily.id);
 assert.equal(review.create?.sound,NOTIFICATION_SOUND);
 assert.equal(daily.create?.sound,NOTIFICATION_SOUND);
 assert.deepEqual(planAndroidChannel('review',[{...review.create!,importance:0}]),{id:review.id});
 const defaultSound='content://settings/system/notification_sound';
 const previous={id:'reviews',name:'Old',importance:4 as const,sound:defaultSound,vibration:false,visibility:0 as const};
 const migrated=planAndroidChannel('review',[previous]);
 assert.equal(migrated.id,review.id);
 assert.equal(migrated.create?.importance,4);
 assert.equal(migrated.create?.vibration,false);
 for(const old of [{...previous,importance:0 as const},{...previous,sound:undefined},{...previous,sound:'content://media/1'}])
  assert.deepEqual(planAndroidChannel('review',[old]),{id:'reviews'});
 assert.equal(planAndroidChannel('daily',[{id:'default',name:'Default',sound:defaultSound,importance:3}]).create?.sound,NOTIFICATION_SOUND);
});
