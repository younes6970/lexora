import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import config from '../capacitor.config.ts';

const id='ir.lexora.app';
const read=(path:string)=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('native install identity and WebView origin remain stable across releases',()=>{
 assert.equal(config.appId,id);
 assert.equal(config.webDir,'dist');
 assert.equal(config.server?.hostname,'localhost');
 assert.equal(config.server?.androidScheme,'https');
 assert.equal(config.server?.iosScheme,'capacitor');
 assert.equal(config.server?.url,undefined,'Do not move production storage to a remote origin');
 const android=read('android/app/build.gradle');
 assert.deepEqual([...android.matchAll(/\bapplicationId\s*(?:=\s*)?["']([^"']+)["']/g)].map(m=>m[1]),[id]);
 // A release suffix would create a new sandbox rather than an in-place update.
 assert.doesNotMatch(android,/\bapplicationIdSuffix\b/);
 const ios=read('ios/App/App.xcodeproj/project.pbxproj');
 const ids=[...ios.matchAll(/PRODUCT_BUNDLE_IDENTIFIER\s*=\s*([^;]+);/g)].map(m=>m[1]?.trim().replace(/^"|"$/g,''));
 assert.ok(ids.length>=2);
 assert.ok(ids.every(value=>value===id),'Keep the same bundle ID in Debug and Release');
});
