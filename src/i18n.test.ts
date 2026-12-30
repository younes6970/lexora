import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createTranslator,formatNumber,t,uiLocale,uiMessage,LocalizedError,type MessageCatalog} from './i18n.ts';

test('Persian catalog is complete, nonempty and supports named interpolation',()=>{
 assert.equal(uiLocale.language,'fa');
 assert.equal(uiLocale.direction,'rtl');
 assert.ok(Object.values(uiLocale.messages).every(value=>typeof value==='string'&&value.trim().length>0));
 assert.equal(t('time.minutes',{count:formatNumber(12)}),'حدود ۱۲ دقیقه دیگر');
 assert.equal(t('categories.drag',{name:'My {count}'}),'جابه‌جایی My {count}');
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

test('word and storage failures have safe, actionable Persian diagnostics',()=>{
 assert.equal(uiMessage(new RangeError('Use exactly one ___ blank in the cloze sentence')),t('editor.clozeBlank'));
 assert.equal(uiMessage(new RangeError('Cloze needs one blank and at least one curated answer')),t('editor.clozeAnswerRequired'));
 assert.equal(uiMessage(new RangeError('Queue time predates journal')),t('errors.clock'));
 for(const [name,key] of [['QuotaExceededError','storage.full'],['SecurityError','storage.denied'],['AbortError','storage.interrupted'],['DataCloneError','storage.invalidData'],['InvalidStateError','storage.closed']] as const){
  assert.equal(uiMessage(new DOMException('private data',name)),t(key));
 }
 assert.equal(uiMessage(new Error('private data'),'editor.storageFailed'),t('editor.storageFailed'));
});
