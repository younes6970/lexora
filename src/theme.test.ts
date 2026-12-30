import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeTheme,THEME_KEY} from './theme.ts';

const css=readFileSync(new URL('../public/theme.css',import.meta.url),'utf8');
const readTokens=(block:string)=>Object.fromEntries([...block.matchAll(/--color-([\w-]+):\s*(#[\da-f]{6,8})\s*;/gi)].map(m=>[m[1],m[2]]));
const light=readTokens(css.split(':root[data-theme="dark"]')[0]!);
const dark=readTokens(css.split(':root[data-theme="dark"]')[1]!);
function luminance(hex:string){
 const linear=hex.slice(1).match(/../g)!.slice(0,3).map(v=>parseInt(v,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
 return 0.2126*linear[0]!+0.7152*linear[1]!+0.0722*linear[2]!;
}
function contrast(a:string,b:string){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05)}
test('valid appearance choices and safe migration from no preference',()=>{
 assert.equal(normalizeTheme('dark'),'dark');
 for(const value of [null,undefined,'light','invalid',1,{}])assert.equal(normalizeTheme(value),'light');
 assert.match(readFileSync(new URL('../index.html',import.meta.url),'utf8'),new RegExp(THEME_KEY.replaceAll('.','\\.')));
});
test('both themes define the same semantic roles and accessible color pairs',()=>{
 assert.deepEqual(Object.keys(light).sort(),Object.keys(dark).sort());
 for(const tokens of [light,dark]){
  function pair(fg:string,bg:string,min=4.5){assert.ok(tokens[fg]&&tokens[bg],fg+' '+bg);const result=contrast(tokens[fg]!,tokens[bg]!);assert.ok(result>=min,fg+' on '+bg+': '+result.toFixed(2))}
  for(const bg of ['background','surface','review','card-front','primary-subtle','elevated']){
   pair('text',bg);pair('muted',bg);pair('primary',bg);
  }
  pair('primary','primary-soft');pair('text','primary-soft');pair('text','primary-pressed');
  pair('on-primary','primary');pair('on-accent','accent');
  pair('success','success-soft');pair('error','error-soft');pair('warning','warning-soft');
  pair('border','background',3);pair('border','surface',3);pair('border','review',3);
  pair('switch-thumb','switch-track',3);pair('on-primary','primary',3);
  pair('art-text','art-face');pair('on-hero','hero-start');pair('hero-muted','hero-start');pair('on-hero','hero-glow');pair('hero-muted','hero-glow');
 }
});
test('component styles cannot reintroduce raw branded colors',()=>{
 for(const file of ['style','controls','hero','ipa']){
  const content=readFileSync(new URL('./'+file+'.css',import.meta.url),'utf8');
  assert.doesNotMatch(content, /#[\da-f]{3,8}\b|\b(?:background|color|border):\s*(?:white|black)\b/i,file);
  for(const match of content.matchAll(/var\(--color-([\w-]+)\)/g))assert.ok(light[match[1]!],file+': '+match[1]);
 }
});
