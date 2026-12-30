import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.LEXORA_BROWSER_PATH});
const scenarios=[
 ['fsrs:7','FSRS-7 (پیشنهادی)',/۹۰٪/],
 ['sm2:1','SM-2 (کلاسیک)',/۱ و ۶ روز/],
 ['leitner:1','لایتنر (Leitner)',/۱، ۳، ۷، ۱۴ و ۳۰ روز/],
];
try{
 for(const width of [320,390,430]){
  const p=await browser.newPage({viewport:{width,height:640},isMobile:true,hasTouch:true,locale:'fa-IR',reducedMotion:'reduce'});
  p.setDefaultTimeout(5000);
  const errors=[];p.on('pageerror',err=>errors.push(err.message));
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  const settings=p.locator('.settings-page'),sheet=p.locator('dialog.bottom-sheet');
  const radio=id=>p.locator('input[name=scheduler][value="'+id+'"]');
  const info=name=>settings.getByRole('button',{name:'درباره روش '+name,exact:true});
  await p.goto(process.env.LEXORA_TEST_URL||'http://127.0.0.1:4175');
  await click('تنظیمات');await settings.waitFor();
  await p.context().setOffline(true);
  await p.locator('input[name=daily-limit][value="75"]').check();
  assert.ok(await radio('fsrs:7').isChecked());
  const cdp=await p.context().newCDPSession(p);
  for(const [index,[id,title,pattern]] of scenarios.entries()){
   const button=info(title);
   assert.ok(await button.evaluate(el=>el.clientWidth>=44&&el.clientHeight>=44));
   await button.tap();
   await sheet.getByRole('heading',{name:title,exact:true}).waitFor();
   const article=sheet.locator('.method-guide'),body=sheet.locator('.sheet-body');
   assert.match(await article.innerText(),pattern);
   assert.equal(await article.locator('h3').count(),5);
   assert.equal(await sheet.getByRole('button').count(),0);
   assert.ok(await sheet.getByRole('heading',{name:title,exact:true}).evaluate(el=>document.activeElement===el));
   assert.ok(await radio('fsrs:7').isChecked());
   const head=sheet.locator('.sheet-head'),y=(await head.boundingBox()).y;
   await body.evaluate(el=>el.scrollTop=el.scrollHeight);
   assert.ok(await body.evaluate(el=>el.scrollTop>0&&el.scrollWidth<=el.clientWidth+1&&getComputedStyle(el).direction==='rtl'));
   assert.ok(Math.abs((await head.boundingBox()).y-y)<1);
   if(index===0)await p.keyboard.press('Escape');
   else if(index===1)await p.touchscreen.tap(width-45,20);
   else {
    const rect=await head.boundingBox(),x=Math.round(rect.x+rect.width/2),top=Math.round(rect.y+18);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:top}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:top+110}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   }
   await sheet.waitFor({state:'hidden'});
   assert.ok(await settings.isVisible());
   assert.ok(await button.evaluate(el=>document.activeElement===el));
   assert.ok(await radio('fsrs:7').isChecked());
   assert.equal(await p.locator('input[name=daily-limit]:checked').inputValue(),'75');
  }
  // A saved choice remains intact; just reading a different method does not choose or save it.
  p.once('dialog',d=>d.accept());await radio('sm2:1').check();
  await info(scenarios[2][1]).click();
  await sheet.waitFor();
  await p.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});
  assert.ok(await radio('sm2:1').isChecked());
  await click('بازگشت');await settings.waitFor({state:'hidden'});
  await click('تنظیمات');
  assert.ok(await radio('sm2:1').isChecked());
  assert.equal(await p.locator('input[name=daily-limit]:checked').inputValue(),'75');
  assert.deepEqual(errors,[]);
  console.log(width,'method guides, offline reading, three dismissal paths, focus and saved choices passed');
  await p.close();
 }
}finally{await browser.close()}
