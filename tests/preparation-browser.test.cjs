const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{createPreview}=require('../tools/preview-server.cjs');
test('桌面與手機：新增、個案獨立、再做一次、排序、重整與共用狀態',async()=>{
 const app=createPreview({port:3060});await app.listen();const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 try{for(const width of [1280,390]){
 const page=await browser.newPage({viewport:{width,height:844}}),errors=[];page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:3060');await page.click('#test-enter');await page.waitForFunction(()=>!!P2);
 await page.evaluate(()=>{navToCase('c1');selectCaseCategory('activities');});
 await page.getByRole('button',{name:'＋ 新增活動',exact:true}).first().click();
 const dialog=page.locator('#preparation-dialog');await dialog.locator('[name=title]').fill('私有備課 '+width);await dialog.locator('[name=description]').fill('一般玩法');await dialog.locator('[name=individualNotes]').fill('只有甲的提示');
 assert.equal(await dialog.locator('[name=share]').isChecked(),false);await dialog.locator('[name=destinations][value=pending]').check();await dialog.locator('[name=destinations][value=next]').check();await dialog.getByRole('button',{name:'儲存活動',exact:true}).click();
 await page.waitForFunction(title=>P2.activities.some(a=>a.title===title)&&!p2Busy,'私有備課 '+width);
 const result=await page.evaluate(title=>{const a=P2.activities.find(a=>a.title===title);return {a,rows:P2.assignments.filter(r=>r.activityId===a.id)};},'私有備課 '+width);
 assert.equal(result.a.libraryScope,'case');assert.equal(result.rows.length,3);assert.ok(result.rows.every(r=>r.individualNotes==='只有甲的提示'));
 await page.evaluate(()=>nav('dashboard'));await page.locator('[data-lesson=p1] summary').first().click();
 const card=page.locator('[data-lesson=p1] [data-assignment]').first();await card.getByRole('button',{name:'再做一次',exact:true}).click();
 await page.waitForFunction(()=>!p2Busy);assert.match(await page.locator('#toast').textContent(),/已加入待安排/);
 const before=await page.evaluate(()=>P2.assignments.filter(a=>a.status==='pending').length);await card.getByRole('button',{name:'再做一次',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('此活動已在待安排清單中'),{},{timeout:8000});assert.equal(await page.evaluate(()=>P2.assignments.filter(a=>a.status==='pending').length),before);
 await page.evaluate(async()=>{const source=P2.assignments.find(r=>r.appointmentId==='p1'&&r.status==='scheduled');const pending=P2.assignments.find(r=>r.caseId===source.caseId&&r.activityId===source.activityId&&r.status==='pending');await p2AssignmentAction(pending.id,'cancel');await p2Repeat(source.id);});
 assert.match(await page.locator('#toast').textContent(),/已加入待安排/);
 await page.evaluate(async()=>{const source=P2.assignments.find(r=>r.appointmentId==='p1'&&r.status==='scheduled');const pending=P2.assignments.find(r=>r.caseId===source.caseId&&r.activityId===source.activityId&&r.status==='pending');await p2AssignmentAction(pending.id,'cancel');});
 await page.reload();await page.waitForFunction(()=>!!P2);assert.ok(await page.evaluate(title=>P2.activities.some(a=>a.title===title),'私有備課 '+width));assert.equal(await page.evaluate(()=>P2.executions.length),0);
 await page.evaluate(()=>{navToCase('c1');selectCaseCategory('activities');});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
 await page.screenshot({path:'/tmp/preparation-'+width+'.png',fullPage:true});await page.close();
 }}finally{await browser.close();await app.close();}
});
