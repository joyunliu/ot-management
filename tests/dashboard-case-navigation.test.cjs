const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{createPreview}=require('../tools/preview-server.cjs');
test('今日預約可點名稱、時間及鍵盤開啟正確個案；備課不誤跳轉，新增圖示不重複',async()=>{
 const app=createPreview({port:3062});await app.listen();const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 try{for(const width of [1280,390]){
  const p=await browser.newPage({viewport:{width,height:844}}),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('http://localhost:3062');await p.click('#test-enter');await p.waitForFunction(()=>!!P2);
  await p.evaluate(()=>caseCategoryMemory.set('c1','activities'));
  await p.locator('[data-lesson=p1] .lesson-case-link').click();
  assert.deepEqual(await p.evaluate(()=>[currentCase.id,currentNav,caseCategoryMemory.get(currentCase.id)]),['c1','cases','info']);
  for(const key of ['Enter','Space']){
   await p.click('#bn-dashboard');await p.locator('[data-lesson=p2] .lesson-case-link').press(key);
   await p.waitForFunction(()=>currentCase?.id==='c2'&&currentNav==='cases');
  }
  await p.click('#bn-dashboard');await p.locator('[data-lesson=p1] .lesson-heading>strong').click();assert.equal(await p.evaluate(()=>currentCase.id),'c1');
  await p.click('#bn-dashboard');await p.locator('[data-lesson=p1] .lesson-preparation>summary').click();assert.equal(await p.evaluate(()=>currentNav),'dashboard');
  let add=p.locator('[data-lesson=p1]').getByRole('button',{name:'新增活動',exact:true});assert.equal(await add.locator('svg').count(),1);assert.doesNotMatch(await add.textContent(),/[＋+➕]/);
  await add.click();await p.locator('#preparation-dialog').waitFor({state:'visible'});await p.locator('#preparation-dialog').getByRole('button',{name:'關閉',exact:true}).click();
  await p.click('#bn-activities');add=p.getByRole('button',{name:'新增活動',exact:true});assert.equal(await add.locator('svg').count(),1);assert.doesNotMatch(await add.textContent(),/[＋+➕]/);
  await p.evaluate(()=>{navToCase('c1');selectCaseCategory('activities');});
  const buttons=p.getByRole('button',{name:'新增活動',exact:true});for(const b of await buttons.all()){assert.equal(await b.locator('svg').count(),1);assert.doesNotMatch(await b.textContent(),/[＋+➕]/);}
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);await p.close();
 }}finally{await browser.close();await app.close();}
});
