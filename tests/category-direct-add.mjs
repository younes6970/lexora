import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {snapshot} from './local-fixture.mjs';

const url=process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
try{
 for(const [width,height,theme] of [[320,568,'light'],[390,844,'dark']]){
  const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,locale:'fa-IR',reducedMotion:'reduce'});
  try{
   await context.addInitScript(theme=>localStorage.setItem('lexeno.theme.v1',theme),theme);
   const p=await context.newPage(),errors=[];p.setDefaultTimeout(7500);p.on('pageerror',e=>errors.push(e.message));
   const click=name=>p.getByRole('button',{name,exact:true}).click();
   const row=name=>p.locator('.category-row').filter({has:p.locator('strong', {hasText:new RegExp('^'+name+'$')})});
   const manager=p.locator('.category-page'),form=p.locator('#word-form');
   const add=name=>row(name).getByRole('button',{name:'افزودن واژه به '+name,exact:true});
   const count=async(name,value)=>row(name).locator('.category-count').getByText(value,{exact:true}).waitFor();
   const wordRow=term=>p.locator('.word-row').filter({hasText:term});
   async function fillWord(term,meaning){
    await p.locator('#term').fill(term);await p.locator('#meaning').fill(meaning);
    await click('ذخیره واژه');await form.waitFor({state:'detached'});
   }
   await p.goto(url);await click('واژه‌های من');await click('دسته‌ها');await manager.waitFor();
   await count('بدون دسته‌بندی','۰ واژه');
   // The default category is supported even when it is the only one.
   await add('بدون دسته‌بندی').click();await fillWord('Plain','ساده');await count('بدون دسته‌بندی','۱ واژه');
   assert.ok(await manager.isVisible());
   for(const name of ['خانه','سفر و گردشگری بین المللی']){
    await p.locator('#category-name').fill(name);await click('افزودن');await count(name,'۰ واژه');
   }
   const travel='سفر و گردشگری بین المللی';
   await add(travel).scrollIntoViewIfNeeded();const box=await add(travel).boundingBox();
   assert.ok(box.width>=44&&box.height>=44);
   assert.ok(await row(travel).evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.querySelector('.category-summary').clientWidth>60));
   // Existing filter must not override an explicit destination.
   await click('بازگشت');await p.locator('.category-filters').getByRole('button',{name:'خانه',exact:true}).click();
   await click('دسته‌ها');await add(travel).click();
   assert.equal(await p.locator('.category-select option:checked').innerText(),travel);
   await p.locator('#term').fill('Discard');await p.keyboard.press('Escape');
   await form.waitFor({state:'detached'});assert.ok(await manager.isVisible());await count(travel,'۰ واژه');
   assert.ok(await add(travel).evaluate(el=>document.activeElement===el));
   await add(travel).click();await p.locator('details summary').click();await p.getByLabel('تمرین شنیداری',{exact:true}).check();
   await fillWord('Ticket','بلیط');await count(travel,'۱ واژه');assert.ok(await manager.isVisible());
   await add(travel).click();await fillWord('Trip','سفر');await count(travel,'۲ واژه');
   await count('خانه','۰ واژه');
   const saved=(await snapshot(p)).data.library;
   const travelId=saved.categories.find(c=>c.name===travel).id;
   const ticket=saved.words.find(w=>w.english==='Ticket');
   assert.equal(saved.membership[ticket.id],travelId);
   assert.equal(saved.engine.seeds.filter(s=>s.wordId===ticket.id).length,3); // count words rather than cards
   await click('بازگشت');await click('افزودن واژه');
   assert.equal(await p.locator('.category-select option:checked').innerText(),'خانه');
   await fillWord('Home','خانه');await wordRow('Home').waitFor();
   await click('دسته‌ها');await count('خانه','۱ واژه');await count(travel,'۲ واژه');
   await click('بازگشت');await p.locator('.category-filters').getByRole('button',{name:'همه',exact:true}).click();
   await wordRow('Ticket').click();await p.locator('.category-select').selectOption({label:'خانه'});await click('ذخیره واژه');
   await form.waitFor({state:'detached'});await click('دسته‌ها');await count('خانه','۲ واژه');await count(travel,'۱ واژه');
   await click('بازگشت');await wordRow('Trip').click();p.once('dialog',d=>d.accept());await click('حذف واژه');
   await form.waitFor({state:'detached'});await click('دسته‌ها');await count(travel,'۰ واژه');
   // Reload offline, counts remain real and category context is retained on reopen.
   await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await p.reload();await p.waitForFunction(()=>navigator.serviceWorker.controller);
   await context.setOffline(true);await p.reload();await click('واژه‌های من');await click('دسته‌ها');
   await count('خانه','۲ واژه');await count('بدون دسته‌بندی','۱ واژه');await count(travel,'۰ واژه');
   await add(travel).click();await fillWord('Flight','پرواز');await count(travel,'۱ واژه');
   assert.ok(await manager.isVisible());assert.deepEqual(errors,[]);
   console.log(width+'×'+height,theme,'category counts, 44px add target, direct repeated adding, cancel/focus, destination override, move/delete and offline reload passed');
  }finally{await context.close()}
 }
}finally{await browser.close()}
