import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
try{
 for(const width of [320,390,430]){
  const p=await browser.newPage({viewport:{width,height:740},isMobile:true,hasTouch:true,locale:'fa-IR'});
  p.setDefaultTimeout(4500);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  const filter=name=>p.locator('.category-filters').getByRole('button',{name,exact:true}).click();
  const row=term=>p.locator('.word-row').filter({hasText:term});
  async function checkPicker(){
   const select=p.locator('.category-select');
   await select.waitFor();
   // The sheet slides in. Measure the chevron only after its parent has settled.
   await select.evaluate(async el=>{
    const sheet=el.closest('dialog');
    if(sheet)await Promise.all(sheet.getAnimations().map(animation=>animation.finished));
    await document.fonts.ready;
   });
   await select.scrollIntoViewIfNeeded();
   const {rect,icon,x,y}=await select.evaluate(el=>{
    const rect=el.getBoundingClientRect(),icon=el.parentElement.querySelector('.category-chevron').getBoundingClientRect();
    return {rect:rect.toJSON(),icon:icon.toJSON(),
     x:icon.x+icon.width/2-rect.x-el.clientLeft,y:icon.y+icon.height/2-rect.y-el.clientTop};
   });
   assert.ok(rect.height>=48 && icon.x-rect.x>=14);
   assert.ok(Math.abs(icon.y+icon.height/2-rect.y-rect.height/2)<3);
   assert.ok(await select.evaluate(el=>parseFloat(getComputedStyle(el).paddingInlineEnd)>=44));
   if(await p.evaluate(()=>CSS.supports('(appearance: base-select) and selector(select::picker(select))'))){
    const value=await select.inputValue();
    await select.tap({position:{x,y}});
    await p.locator('.category-select:open').waitFor();
    assert.ok(await select.locator('option:checked').evaluate(el=>el.getBoundingClientRect().height>=44));
    await p.keyboard.press('Escape');
    await p.locator('.category-select:open').waitFor({state:'detached'});
    assert.equal(await select.inputValue(),value);
   }
  }
  async function fit(){
   assert.ok(await p.evaluate(()=>Array.from(document.querySelectorAll('main,dialog,.sheet,.vocab-search,.category-tools,.word-row')).every(el=>el.scrollWidth<=el.clientWidth+1&&getComputedStyle(el).direction==='rtl')));
  }
  await p.goto(process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175');
  await click('واژه‌های من');
  await p.getByText('هنوز واژه‌ای نیست.',{exact:true}).waitFor();
  await p.getByText('۰ واژه',{exact:true}).waitFor();
  assert.equal(await p.locator('#search').getAttribute('placeholder'),'جست‌وجو');
  await click('دسته‌ها');
  await p.getByRole('heading',{name:'مدیریت دسته‌ها',exact:true}).waitFor();
  await p.getByText('اولویت کارت‌های تازه از بالا به پایین است.',{exact:true}).waitFor();
  for(const name of ['خانه','سفر']){
   await p.locator('#category-name').fill(name);
   await click('افزودن');
   await p.locator('.category-row strong').getByText(name,{exact:true}).waitFor();
  }
  const grip=p.getByRole('button',{name:'جابه‌جایی سفر'});
  const touch=await p.context().newCDPSession(p);
  const drag=async end=>{
   const {x,y}=await grip.boundingBox();
   const send=(type,dy)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:dy===null?[]:[{x:x+22,y:y+22+dy}]});
   await send('touchStart',0);
   await send('touchMove',-70);
   await p.locator('.category-row.lifted').waitFor();
   await send(end,null);
   await p.locator('.category-row.lifted').waitFor({state:'detached'});
  };
  await drag('touchCancel');
  assert.equal(await p.locator('.category-row strong').nth(2).innerText(),'سفر');
  await drag('touchEnd');
  await p.waitForFunction(()=>document.querySelectorAll('.category-row strong')[1]?.textContent==='سفر');
  await grip.focus();
  await p.keyboard.press('Space');await p.keyboard.press('ArrowDown');await p.keyboard.press('Escape');
  assert.equal(await p.locator('.category-row strong').nth(1).innerText(),'سفر');
  await p.locator('.category-row').filter({hasText:'سفر'}).getByRole('button',{name:'تغییر نام'}).click();
  await p.locator('#category-name').fill('سفرها');
  await click('ذخیره نام');
  await p.getByText('سفرها',{exact:true}).last().waitFor();
  await fit();
  await p.keyboard.press('Escape');
  await filter('خانه');
  for(const term of ['Lake','River']){
   await click('افزودن واژه');
   await checkPicker();
   assert.equal(await p.locator('.category-select option:checked').innerText(),'خانه');
   await p.locator('#term').fill(term);
   await p.locator('#meaning').fill('آب');
   await fit();
   await click('ذخیره واژه');
   await row(term).waitFor();
  }
  await p.getByText('۲ واژه',{exact:true}).waitFor();
  assert.equal(await p.locator('.word-row .status-tag,.word-row .word-category').count(),0);
  assert.equal(await p.locator('main .sub').innerText(),'۲ واژه');
  await p.locator('#search').fill('not-found');
  await p.getByText('واژه‌ای پیدا نشد.',{exact:true}).waitFor();
  await p.locator('#search').fill('آب');
  assert.equal(await p.locator('.word-row').count(),2);
  await p.locator('#search').fill('lake');
  assert.equal(await p.locator('.word-row').count(),1);
  await p.locator('#search').fill('');
  await click('انتقال واژه‌ها');
  assert.equal(await p.getByLabel('دسته مقصد').inputValue(),'');
  assert.equal(await p.getByLabel('دسته مقصد').locator('option').filter({hasText:'خانه'}).count(),0);
  await row('Lake').click();await row('River').click();
  assert.ok(await p.getByRole('button',{name:'انتقال (۲)',exact:true}).isDisabled());
  await checkPicker();
  await p.getByLabel('دسته مقصد').selectOption({label:'سفرها'});
  await fit();
  await click('انتقال (۲)');
  await p.getByText('۲ واژه منتقل شد.',{exact:true}).waitFor();
  await p.locator('.word-row').first().waitFor({state:'hidden'});
  await filter('سفرها');
  assert.equal(await p.locator('.word-row').count(),2);
  await row('Lake').click();
  await p.locator('.category-select').selectOption({label:'خانه'});
  await click('ذخیره واژه');
  await row('Lake').waitFor({state:'hidden'});
  await filter('خانه');
  await row('Lake').waitFor();
  await row('Lake').click();
  await p.locator('#meaning').fill('دریاچه');
  p.once('dialog',d=>d.accept());
  await click('ذخیره واژه');
  await row('Lake').getByText('دریاچه').waitFor();
  await filter('همه');
  assert.equal(await p.locator('.word-row').count(),2);
  assert.equal(await p.locator('.word-row .status-tag').count(),0);
  assert.equal(await row('Lake').locator('.word-category').innerText(),'خانه');
  assert.equal(await row('River').locator('.word-category').innerText(),'سفرها');
  await click('انتقال واژه‌ها');
  await row('Lake').click();
  await p.getByLabel('دسته مقصد').selectOption({label:'خانه'});
  assert.ok(await p.getByRole('button',{name:'انتقال (۰)',exact:true}).isDisabled());
  await click('لغو');
  assert.equal(await row('Lake').locator('.word-category').innerText(),'خانه');
  await fit();
  await filter('بدون دسته‌بندی');
  await click('امروز');
  await click('شروع مرور');
  assert.equal(await p.locator('.term').innerText(),'River');
  assert.deepEqual(errors,[]);
  console.log(width,'passed');
  await p.close();
 }
}finally{await browser.close()}
