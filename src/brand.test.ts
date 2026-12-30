import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BRAND_NAME,BRAND_WORDMARK,BRAND_TAGLINE} from './brand.ts';
import {t} from './i18n.ts';
import {BACKUP_FORMAT} from './backup-format.ts';
import config from '../capacitor.config.ts';

test('Lexeno is consistent in web, native labels, notifications and locale',()=>{
 const read=(file:string)=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
 const manifest=JSON.parse(read('public/manifest.webmanifest'));
 assert.equal(BRAND_WORDMARK,BRAND_NAME.toLowerCase());
 assert.equal(BRAND_TAGLINE,'Learn it. Remember it.');
 assert.equal(manifest.short_name,BRAND_NAME);
 assert.equal(manifest.name,t('app.installName'));
 assert.ok(t('app.title').startsWith(BRAND_NAME));
 assert.equal(config.appName,BRAND_NAME);
 assert.match(read('index.html'),/<title>Lexeno \|/);
 assert.match(read('index.html'),/name="apple-mobile-web-app-title" content="Lexeno"/);
 assert.match(read('android/app/src/main/res/values/strings.xml'),/<string name="app_name">Lexeno<\/string>/);
 assert.match(read('ios/App/App/Info.plist'),/<key>CFBundleDisplayName<\/key>\s*<string>Lexeno<\/string>/);
 assert.match(read('scripts/alerts-sw.js'),/showNotification\('Lexeno'/);
 assert.doesNotMatch(read('src/locales/fa.json'),/Lexora|لکسورا/);
});
test('rebranding does not fork the installed app, local storage or portable backups',()=>{
 assert.equal(config.appId,'ir.lexora.app');
 assert.equal(config.server?.hostname,'localhost');
 assert.equal(config.server?.androidScheme,'https');
 assert.equal(config.server?.iosScheme,'capacitor');
 assert.equal(BACKUP_FORMAT,'lexora-backup');
});
