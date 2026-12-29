import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
try{
 for(const width of [320,390,430]){
  const page=await browser.newPage({viewport:{width,height:720},isMobile:true,hasTouch:true,locale:'fa-IR'});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const open=()=>click('تنظیمات');
  const radio=id=>page.locator('input[name=scheduler][value="'+id+'"]');
  const save=()=>click('ذخیره تنظیمات');
  const pause=()=>click('توقف و ادامه بعداً');
  const confirm=async accept=>{
   const dialog=page.waitForEvent('dialog');
   const submit=save();
   const d=await dialog;
   const message=d.message();
   await (accept?d.accept():d.dismiss());
   await submit;
   if(accept)await page.locator('.settings-page').waitFor({state:'hidden'});
   return message;
  };
  await page.goto(process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175');
  await click('واژه‌های نمونه');
  await click('شروع مرور');
  await click('نمایش پاسخ');
  await page.locator('[data-grade=good]').waitFor();
  assert.deepEqual(await page.locator('[data-grade]').evaluateAll(els=>els.map(el=>el.dataset.grade)),['good','again','easy','hard']);
  await pause();
  await open();
  assert.ok(await radio('fsrs:7').isChecked());
  assert.ok(await page.locator('.settings-page').evaluate(d=>getComputedStyle(d).direction==='rtl'&&d.scrollWidth<=d.clientWidth));
  assert.ok(await page.locator('.method').evaluateAll(rows=>rows.length===3&&rows.every(r=>r.clientHeight>=44&&r.scrollWidth<=r.clientWidth)));
  await radio('sm2:1').focus();
  assert.ok(await radio('sm2:1').evaluate(r=>r===document.activeElement));
  await radio('sm2:1').check();
  assert.match(await confirm(false),/جلسه/);
  assert.ok(await radio('fsrs:7').isChecked());
  await click('بازگشت');
  await click('ادامه تمرین');
  await page.locator('.meaning').waitFor();
  await pause();
  await open();
  assert.equal(await page.getByLabel(/۴ گزینه پاسخ/).count(),0);
  await radio('sm2:1').check();
  assert.match(await confirm(true),/جلسه/);
  for(const [id,count] of [['sm2:1',4],['leitner:1',2],['fsrs:7',4]]){
   if(id!=='sm2:1'){
    await open();
    await radio(id).check();
    await confirm(true);
   }
   await page.reload();
   await open();
   assert.ok(await radio(id).isChecked());
   assert.equal(await page.getByLabel(/۴ گزینه پاسخ/).count(),0);
   assert.equal(await page.getByText('لایتنر دو گزینه دارد.',{exact:false}).count(),0);
   await click('بازگشت');
   await click('شروع مرور');
   await click('نمایش پاسخ');
   await page.locator('[data-grade=good]').waitFor();
   assert.deepEqual(await page.locator('[data-grade]').evaluateAll(els=>els.map(el=>el.dataset.grade)),count===4?['good','again','easy','hard']:['good','again']);
   assert.ok(await page.locator('[data-grade]').evaluateAll(els=>els.every(el=>{const r=el.getBoundingClientRect();return r.width>=44&&r.height>=44&&r.right<=innerWidth+1&&r.left>=-1})));
   assert.equal(await page.locator('[data-grade] small').count(),count);
   if(count===4)assert.match(await page.locator('[data-grade=easy]').innerText(),/^آسان بود/);
   if(id!=='fsrs:7')assert.match(await page.locator('[data-grade=good] small').innerText(),id==='sm2:1'?/۱ روز/:/۳ روز/);
   await pause();
  }
  assert.deepEqual(errors,[]);
  console.log(width,'passed');
  await page.close();
 }
}finally{await browser.close()}
