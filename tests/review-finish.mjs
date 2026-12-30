import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {snapshot} from './local-fixture.mjs';

const url=process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
try{
 for(const [width,height,theme] of [[320,568,'light'],[390,844,'dark']]){
  const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,locale:'fa-IR',colorScheme:theme,reducedMotion:'reduce'});
  try{
   await context.addInitScript(theme=>{localStorage.setItem('lexeno.theme.v1',theme)},theme);
   const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
   const click=name=>p.getByRole('button',{name,exact:true}).click();
   await p.goto(url);await p.getByRole('heading',{name:'امروز'}).waitFor();
   await click('اولین واژه‌ات را اضافه کن');await p.locator('#term').fill('Window');await p.locator('#meaning').fill('پنجره');await click('ذخیره واژه');
   await click('شروع مرور');await click('نمایش پاسخ');await p.locator('[data-grade=good]:enabled').waitFor();
   assert.equal(await p.locator('.grade[data-grade] small').count(),4,'Actual scheduling previews remain visible');
   await p.locator('[data-grade=good]').click();
   const heading=p.getByRole('heading',{name:'تمرین تمام شد',exact:true});await heading.waitFor();
   await p.waitForFunction(()=>document.activeElement?.matches('.finish h2'));
   const summary=p.locator('.finish-summary');assert.match(await summary.innerText(),/۱ پاسخ ثبت شد/);assert.match(await summary.innerText(),/مرور بعدی/);
   assert.equal(await p.locator('.finish h2').count(),1);
   const review=p.locator('.review'),close=review.getByRole('button',{name:'بستن تمرین',exact:true}),check=review.locator('.finish-symbol svg');
   const closeBox=await close.boundingBox(),xBox=await close.locator('svg').boundingBox(),checkBox=await check.boundingBox(),actionBox=await review.locator('.finish-actions').boundingBox();
   assert.ok(closeBox.width>=48&&closeBox.height>=48,'Accessible close target');
   assert.ok(xBox.width>=26&&xBox.height>=26,'Prominent vector close symbol');
   assert.ok(checkBox.width>=39&&checkBox.height>=39,'Prominent vector success symbol');
   assert.ok(actionBox.y+actionBox.height<=height,'Actions visible within viewport');
   assert.ok(await review.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1&&getComputedStyle(el).direction==='rtl'));
   assert.equal(await review.evaluate(el=>getComputedStyle(el).backgroundColor),theme==='light'?'rgb(250, 248, 245)':'rgb(20, 24, 41)');
   const completed=(await snapshot(p)).data;assert.equal(completed.session.reviewIds.length,1);assert.equal(completed.library.engine.events.length,1);
   // No undo or rating controls remain. Relaunching the completed session cannot modify the response.
   assert.equal(await p.locator('.finish-actions button').count(),1);
   assert.equal(await p.locator('[data-grade]').count(),0);
   assert.equal(await p.getByRole('button',{name:'لغو آخرین پاسخ',exact:true}).count(),0);
   assert.equal(completed.library.engine.events[0].type,'review');
   await p.reload();await click('ادامه تمرین');await heading.waitFor();
   const beforeClose=(await snapshot(p)).data;assert.deepEqual(beforeClose,completed);
   if(theme==='light')await close.click();else await click('بازگشت');
   await review.waitFor({state:'hidden'});await p.getByRole('heading',{name:'امروز'}).waitFor();
   const closed=(await snapshot(p)).data;assert.equal(closed.session,null);assert.deepEqual(closed.library,beforeClose.library);
   assert.deepEqual(errors,[]);
   console.log(width+'×'+height,theme,'completion layout, SVGs, focus, final grading and data-safe exit passed');
  }finally{await context.close()}
 }
}finally{await browser.close()}
