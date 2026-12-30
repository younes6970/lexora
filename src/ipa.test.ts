import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editIpa,ipaGroups,ipaCaret,relatedIpa} from './ipa.ts';

test('IPA inserts at caret and replaces selected text including diphthongs',()=>{
 assert.deepEqual(editIpa('/wnd/',2,2,'ɪ'),{value:'/wɪnd/',caret:3});
 assert.deepEqual(editIpa('/wɪndə/',5,6,'oʊ'),{value:'/wɪndoʊ/',caret:7});
 assert.deepEqual(editIpa('abc',0,2,''),{value:'c',caret:0});
 assert.deepEqual(editIpa('abc',0,0,''),{value:'abc',caret:0});
});
test('IPA removes a whole grapheme and never inserts dotted placeholders',()=>{
 assert.equal(editIpa('a',1,1,'◌̃')?.value,'ã');
 assert.equal(editIpa('ts',1,1,'◌͡◌')?.value,'t͡s');
 assert.equal(editIpa('bã',3,3,'')?.value,'b');
 assert.equal(editIpa('a😀',3,3,'')?.value,'a');
});
test('IPA respects storage length without splitting multi-character keys',()=>{
 assert.equal(editIpa('a'.repeat(79),79,79,'dʒ'),null);
 assert.equal(editIpa('a'.repeat(80),78,80,'dʒ')?.value.length,80);
 for(const keys of Object.values(ipaGroups)){
  const list=keys.split(' ');
  assert.equal(new Set(list).size,list.length);
  assert.ok(list.every(k=>editIpa('',0,0,k)?.value));
 }
});

test('caret steps over combined diacritics and stops at input boundaries',()=>{
 const word='ãb';
 assert.equal(ipaCaret(word,0,1),2);
 assert.equal(ipaCaret(word,2,-1),0);
 assert.equal(ipaCaret(word,3,1),3);
 assert.equal(ipaCaret(word,0,-1),0);
 assert.equal(ipaCaret('',0,1),0);
});


test('related IPA shortcuts retain the original inventory and never include the pressed key',()=>{
 const inventory=new Set([...Object.values(ipaGroups).flatMap(keys=>keys.split(' ')),'ˈ','ˌ','ː']);
 for(const key of inventory){
  const related=relatedIpa(key);
  assert.equal(related.includes(key),false);
  assert.equal(new Set(related).size,related.length);
  assert.ok(related.every(symbol=>inventory.has(symbol)));
 }
 assert.ok(relatedIpa('ɪ').includes('iː'));
 assert.ok(relatedIpa('ʃ').includes('tʃ'));
 assert.deepEqual(relatedIpa('/'),[]);
});
