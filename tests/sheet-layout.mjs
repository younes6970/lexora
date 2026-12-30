import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
try{
 for(const width of [320,390,430]){
  const p=await browser.newPage({viewport:{width,height:700},isMobile:true,hasTouch:true,locale:'fa-IR',reducedMotion:'reduce'});
  p.setDefaultTimeout(5000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  const sheet=p.locator('dialog.bottom-sheet'),settings=p.locator('.settings-page');
  const box=async l=>{const b=await l.boundingBox();assert.ok(b);return b};
  const fixed=async(root,head,body,foot)=>{
   const h=await box(root.locator(head)),f=await box(root.locator(foot));
   const b=root.locator(body);
   assert.ok(await b.evaluate(el=>el.scrollHeight>el.clientHeight));
   await b.evaluate(el=>el.scrollTop=el.scrollHeight);
   assert.ok(await b.evaluate(el=>el.scrollTop>0));
   assert.ok(Math.abs((await box(root.locator(head))).y-h.y)<1);
   assert.ok(Math.abs((await box(root.locator(foot))).y-f.y)<1);
   assert.ok(f.y+f.height<=700+1);
   assert.ok(await root.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&getComputedStyle(el).direction==='rtl'));
  };
  await p.goto(process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175');
  await click('واژه‌های من');
  await click('تنظیمات');
  await settings.waitFor();
  assert.equal(await sheet.count(),0);
  assert.equal(await p.locator('nav').isVisible(),false);
  assert.equal(Math.round((await box(settings)).height),700);
  await p.locator('.backup-pane summary').click();
  assert.ok(await p.locator('.backup-pane').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  assert.equal(await settings.locator('.settings-footer').count(),0);
  const header=settings.locator('.settings-head'),settingsBody=settings.locator('.settings-body');
  const headerY=(await box(header)).y;
  await settingsBody.evaluate(el=>el.scrollTop=el.scrollHeight);
  assert.ok(await settingsBody.evaluate(el=>el.scrollTop>0&&el.scrollWidth<=el.clientWidth+1));
  assert.ok(Math.abs((await box(header)).y-headerY)<1);
  await p.locator('input[name=daily-limit][value="75"]').check();
  await click('بازگشت');await settings.waitFor({state:'hidden'});
  await p.locator('#search').waitFor();
  await click('تنظیمات');assert.equal(await p.locator('input[name=daily-limit]:checked').inputValue(),'75');
  await p.locator('input[name=daily-limit][value="75"]').check();
  await click('بازگشت');await settings.waitFor({state:'hidden'});
  await click('تنظیمات');assert.equal(await p.locator('input[name=daily-limit]:checked').inputValue(),'75');
  await click('بازگشت');await settings.waitFor({state:'hidden'});
  await click('افزودن واژه');await sheet.waitFor();
  assert.equal(await sheet.getByRole('button',{name:'بستن',exact:true}).count(),0);
  assert.ok(await sheet.locator('h2').evaluate(el=>document.activeElement===el));
  await p.locator('#term').fill('Screen');
  await p.locator('#meaning').fill('صفحه');
  await p.locator('#word-form summary').click();
  await fixed(sheet,'.sheet-head','.sheet-body','.sheet-footer');
  // Real touch input: a short movement returns the sheet, a longer downward drag dismisses.
  const cdp=await p.context().newCDPSession(p);
  const touch=async dy=>{
   const h=await box(sheet.locator('.sheet-head')),x=Math.round(h.x+h.width/2),y=Math.round(h.y+18);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+dy}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  await touch(25);assert.ok(await sheet.isVisible());
  await touch(115);await sheet.waitFor({state:'hidden'});
  assert.equal(await p.locator('.word-row').count(),0);
  await click('افزودن واژه');await sheet.waitFor();
  await p.locator('#term').fill('Saved');await p.locator('#meaning').fill('ذخیره');
  await click('ذخیره واژه');await sheet.waitFor({state:'hidden'});
  await p.locator('.word-row').filter({hasText:'Saved'}).waitFor();
  const categories=p.locator('.category-page');
  await click('دسته‌ها');await categories.waitFor();
  assert.equal(await sheet.count(),0);
  assert.equal(await p.locator('nav').isVisible(),false);
  for(let i=0;i<8;i++){
   await p.locator('#category-name').fill('دسته '+i);
   await click('افزودن');await p.locator('.category-row strong').getByText('دسته '+i,{exact:true}).waitFor();
  }
  await fixed(categories,'.settings-head','.settings-body','.settings-footer');
  const last=await box(categories.locator('.category-grip').last());
  const body=categories.locator('.settings-body');
  await p.mouse.move(last.x+22,last.y+22);await p.mouse.down();
  await p.mouse.move(last.x+22,(await box(body)).y+6,{steps:6});
  await p.waitForFunction(()=>document.querySelector('.category-page .settings-body').scrollTop===0);
  await p.mouse.up();
  await categories.locator('.category-row').first().getByText('دسته 7',{exact:true}).waitFor();
  await click('بازگشت');await categories.waitFor({state:'hidden'});
  await click('دسته‌ها');await categories.waitFor();
  assert.equal(await categories.locator('.category-row strong').first().innerText(),'دسته 7');
  await p.keyboard.press('Escape');await categories.waitFor({state:'hidden'});
  await click('افزودن واژه');await sheet.waitFor();
  await p.setViewportSize({width,height:370});
  await p.locator('#term').fill('Keyboard');await p.locator('#meaning').fill('صفحه‌کلید');
  // Wait for the visual viewport resize handler before measuring the footer.
  await p.waitForFunction(()=>document.querySelector('dialog.bottom-sheet')?.style.getPropertyValue('--layer-height')==='370px',null,{timeout:1000});
  // The visual-viewport listener can update the CSS variable before Chromium
  // has completed layout. Wait for the actual footer bounds, not a stale CDP box.
  await p.waitForFunction(()=>{const footer=document.querySelector('dialog.bottom-sheet .sheet-footer');return !!footer&&footer.getBoundingClientRect().bottom<=371},null,{timeout:1500});
  assert.ok(await sheet.locator('.sheet-footer').evaluate(el=>el.getBoundingClientRect().bottom<=371));
  await click('ذخیره واژه');await sheet.waitFor({state:'hidden'});
  await p.locator('.word-row').filter({hasText:'Keyboard'}).waitFor();
  assert.deepEqual(errors,[]);
  console.log(width,'settings, fixed regions, touch swipe/backdrop, keyboard viewport passed');
  await p.close();
 }
}finally{await browser.close()}
