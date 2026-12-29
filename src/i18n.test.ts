import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createTranslator,formatNumber,t,uiLocale,uiMessage,LocalizedError,type MessageCatalog} from './i18n.ts';

test('Persian catalog is complete, nonempty and supports named interpolation',()=>{
 assert.equal(uiLocale.language,'fa');
 assert.equal(uiLocale.direction,'rtl');
 assert.ok(Object.values(uiLocale.messages).every(value=>typeof value==='string'&&value.trim().length>0));
 assert.equal(t('time.minutes',{count:formatNumber(12)}),'حدود ۱۲ دقیقه دیگر');
 assert.equal(t('categories.moveUp',{name:'My {count}'}),'بالا بردن My {count}');
 assert.throws(()=>t('time.minutes'),/Missing translation parameter/);
 const alternative:MessageCatalog={...uiLocale.messages,'time.minutes':'{count} minutes later'};
 assert.equal(createTranslator(alternative)('time.minutes',{count:3}),'3 minutes later');
 assert.equal(uiMessage(new LocalizedError('backup.invalidJson')),t('backup.invalidJson'));
 assert.equal(uiMessage(new Error('Invalid category name')),t('errors.invalidCategoryName'));
 assert.equal(uiMessage(new Error('unexpected diagnostic')),t('errors.operationFailed'));
});
test('static Persian platform defaults match the catalog',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const manifest=JSON.parse(readFileSync(new URL('../public/manifest.webmanifest',import.meta.url),'utf8'));
 assert.ok(html.includes('lang="'+uiLocale.language+'"'));
 assert.ok(html.includes('dir="'+uiLocale.direction+'"'));
 assert.ok(html.includes('<title>'+t('app.title')+'</title>'));
 assert.equal(manifest.name,t('app.installName'));
 assert.equal(manifest.description,t('app.description'));
 assert.equal(manifest.lang,uiLocale.language);
 assert.equal(manifest.dir,uiLocale.direction);
});
