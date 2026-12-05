const {test}=require('node:test');const assert=require('node:assert/strict');const http=require('node:http');const fs=require('node:fs');const path=require('node:path');const {chromium}=require('playwright');const {harness}=require('./support.cjs');
test('桌機、手機完整操作（隔離 Apps Script 替身）',async()=>{
 const h=harness();h.tables.個案[1]=['c1','測試甲','2023-06-26','female','','','','',0,'active','#7BAF8E','','yes',''];
 h.tables.個案.push(['c2','測試乙','2024-01-31','','','','','',0,'pending','#E8A87C','','','']);
 h.tables.預約.push(['old','c1','2026-12-04','14:00',60,110000,'不應複製的歷史內容','done','group',3,'day','once','']);
 const {default:handler}=await import('../api/bridge.js');
 const savedFetch=global.fetch;let nextLoadGate=null,failNextLoad=false;const releaseLoads=[];
 process.env.OT_BACKEND_URL='https://isolated-backend.invalid';process.env.OT_BACKEND_SECRET='test-only-secret';
 global.fetch=async(url,options)=>{
  assert.equal(url,process.env.OT_BACKEND_URL);const body=JSON.parse(options.body);
  if(body.action==='load'&&nextLoadGate){const gate=nextLoadGate;nextLoadGate=null;await gate;}
  if(body.action==='load'&&failNextLoad){failNextLoad=false;return {ok:true,json:async()=>({error:'測試同步失敗',status:503})};}
  return {ok:true,json:async()=>h.post(body)};
 };
 const server=http.createServer(async(req,res)=>{
  if(req.url==='/api/bridge'){
   let raw='';for await(const chunk of req)raw+=chunk;req.body=JSON.parse(raw);res.status=n=>(res.statusCode=n,res);res.json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};await handler(req,res);return;
  }
  const file=req.url==='/'?'index.html':req.url.slice(1);if(!['index.html','shared/domain.js','shared/clinical.js','phase2.js','phase2.css'].includes(file)){res.statusCode=404;res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(path.join(process.cwd(),file)));
 });
 await new Promise(resolve=>server.listen(3031,'127.0.0.1',resolve));process.env.OT_APP_ORIGIN='http://localhost:3031';
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),headless:true,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
   h.tables.預約.splice(2);h.tables.個案[1][8]=0;
   const context=await browser.newContext({viewport,timezoneId:'America/Los_Angeles'});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://localhost:3031');await page.locator('#pwd-screen').waitFor({state:'visible'});
   assert.equal(await page.evaluate(async()=>{const r=await fetch('/api/bridge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'load'})});return r.status;}),401);
   await page.fill('#login-email','tester@example.invalid');await page.click('#send-code');await page.waitForFunction(()=>document.querySelector('#send-code').disabled);
   const code=h.mails.at(-1).body.match(/\d{6}/)[0];await page.fill('#login-code',code);await page.getByRole('button',{name:'登入',exact:true}).click();await page.locator('#app').waitFor({state:'visible'});
   assert.equal(await page.locator('#main .stat-grid .stat').count(),2);
   assert.deepEqual(await page.locator('#topbar button').allTextContents(),['⟳ 同步']);
   assert.equal(await page.locator('#main').getByText('目標達成率').count(),0);
   await page.reload();await page.locator('#app').waitFor({state:'visible'});
   await page.click('#bn-cases');assert.equal(await page.locator('#caseGrid .case-card').count(),1);
   await page.click('#bn-income');const headings=await page.locator('#main .stitle').allTextContents();assert.ok(headings[0].includes('本週收入'));assert.ok(headings[1].includes('抽成計算'));assert.ok(headings[2].includes('年月收入'));
   assert.equal(await page.locator('#main').getByText('個案分佈').count(),0);
   // Calendar selection, including a year boundary, pre-fills the new appointment.
   await page.click('#bn-calendar');await page.evaluate(()=>{calYear=2026;calMonth=11;calSel=null;render();});
   await page.locator('.cal-grid .cell').filter({has:page.locator('.cnum',{hasText:/^31$/})}).click();
   await page.locator('#main').getByRole('button',{name:'+ 新增預約',exact:true}).click();
   assert.equal(await page.inputValue('#af-date'),'2026-12-31');
   await page.evaluate(()=>closeModal('modal-appt'));await page.locator('.cal-nav').last().click();
   await page.locator('.cal-grid .cell').filter({has:page.locator('.cnum',{hasText:/^4$/})}).click();
   await page.locator('#main').getByRole('button',{name:'+ 新增預約',exact:true}).click();
   assert.equal(await page.inputValue('#af-date'),'2027-01-04');
   await page.selectOption('#af-recurring','multiple');assert.equal(await page.evaluate(()=>multiMonth),'2027-01');
   await page.evaluate(()=>closeModal('modal-appt'));
   await page.locator('.cal-grid .cell.sel').click();
   await page.locator('#main').getByRole('button',{name:'+ 新增預約',exact:true}).click();
   assert.equal(await page.inputValue('#af-date'),await page.evaluate(()=>OT.today()));
   await page.evaluate(()=>closeModal('modal-appt'));
   await page.evaluate(()=>openEditApptModal('old'));await page.getByRole('button',{name:'複製預約',exact:true}).click();
   assert.equal(await page.inputValue('#af-fee'),'110000');assert.equal(await page.inputValue('#af-duration'),'60');assert.equal(await page.inputValue('#af-note'),'');assert.equal(await page.inputValue('#af-date'),'');
   assert.equal(await page.locator('#af-duration').isVisible(),false);
   assert.equal(await page.locator('#af-gsize').isVisible(),false);
   assert.equal(await page.inputValue('#af-gsize'),'3');
   await page.selectOption('#af-recurring','multiple');
   await page.evaluate(()=>{multiMonth='2027-01';renderMultiCalendar();});
   await page.getByRole('button',{name:'2027-01-11',exact:true}).click();await page.getByRole('button',{name:'下月 ›',exact:true}).click();await page.getByRole('button',{name:'2027-02-08',exact:true}).click();
   assert.equal(await page.evaluate(()=>selectedApptDates.size),2);
   let releaseLoad;nextLoadGate=new Promise(resolve=>{releaseLoad=resolve;releaseLoads.push(resolve);});
   await page.getByRole('button',{name:'一鍵新增預約',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#batch-result').textContent.includes('新增成功'));
   assert.match(await page.locator('#batch-result').textContent(),/略過 \d+ 筆/);
   assert.equal(new Set(h.tables.預約.slice(1).map(r=>r[0])).size,h.tables.預約.length-1);
   assert.equal(h.tables.預約[2][4],60);assert.equal(h.tables.預約[2][9],3);
   await page.waitForFunction(()=>!document.getElementById('modal-appt').classList.contains('open'));
   assert.match(await page.locator('#toast').textContent(),/新增成功/);
   assert.equal(await page.evaluate(()=>batchBusy),true); // Full reload is still held.
   releaseLoad();await page.waitForFunction(()=>!batchBusy);
   // A successful single appointment closes as well.
   await page.evaluate(()=>openApptModal('c1'));await page.fill('#af-date','2027-03-08');
   await page.click('#batch-submit');await page.waitForFunction(()=>!document.getElementById('modal-appt').classList.contains('open'));
   await page.waitForFunction(()=>!batchBusy);
   // An all-duplicate submission closes, with skipped dates still visible in the toast.
   await page.evaluate(()=>openApptModal('c1'));await page.fill('#af-date','2027-03-08');
   await page.click('#batch-submit');await page.waitForFunction(()=>!document.getElementById('modal-appt').classList.contains('open'));
   assert.match(await page.locator('#toast').textContent(),/新增成功 0 筆，略過 1 筆/);
   assert.match(await page.locator('#toast').textContent(),/2027-03-08/);
   await page.waitForFunction(()=>!batchBusy);
   // A partial conflict keeps only the failed date selected and allows safe retry.
   await page.evaluate(()=>openApptModal('c1'));await page.fill('#af-time','14:10');await page.selectOption('#af-recurring','multiple');
   await page.evaluate(()=>{selectedApptDates=new Set(['2027-01-11','2027-01-12']);renderMultiCalendar();});
   await page.click('#batch-submit');await page.waitForFunction(()=>!batchBusy&&document.getElementById('batch-result').textContent.includes('失敗 1 筆'));
   assert.equal(await page.locator('#modal-appt').evaluate(el=>el.classList.contains('open')),true);
   assert.deepEqual(await page.evaluate(()=>[...selectedApptDates]),['2027-01-11']);
   await page.check('#af-allow-conflicts');await page.click('#batch-submit');
   await page.waitForFunction(()=>!document.getElementById('modal-appt').classList.contains('open'));
   await page.waitForFunction(()=>!batchBusy);
   // A successful write must not be reported as a failed creation if reload fails.
   await page.evaluate(()=>openApptModal('c1'));await page.fill('#af-date','2027-04-05');failNextLoad=true;
   await page.click('#batch-submit');await page.waitForFunction(()=>!batchBusy);
   assert.equal(await page.locator('#modal-appt').evaluate(el=>el.classList.contains('open')),false);
   assert.match(await page.locator('#toast').textContent(),/資料同步未完成/);
   assert.equal(h.tables.預約.filter(r=>r[2]==='2027-04-05').length,1);
   await page.evaluate(async()=>{await loadAll({interactive:false});render();});
   // Real calendar controls use the same guarded actions as the dashboard.
   h.tables.預約.push(['legacy-init','c1','2027-05-03','09:00',50,3100,'','upcoming','assess_init',1,'day','once','']);
   h.tables.預約.push(['legacy-follow','c1','2027-05-03','10:00',50,2100,'','upcoming','assess_follow',1,'day','once','']);
   await page.evaluate(async()=>{await loadAll({interactive:false});nav('calendar');calYear=2027;calMonth=4;calSel=3;render();});
   const initialRow=page.locator('[data-calendar-appt="legacy-init"]'),followRow=page.locator('[data-calendar-appt="legacy-follow"]');
   assert.match(await initialRow.textContent(),/評估/);assert.doesNotMatch(await followRow.textContent(),/追蹤評估/);
   await initialRow.getByRole('button',{name:'✅ 完成',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('[data-calendar-appt="legacy-init"] .tag')?.textContent==='已完成');
   assert.equal(await page.evaluate(()=>currentNav),'calendar');
   assert.equal(h.tables.預約.find(r=>r[0]==='legacy-init')[7],'done');
   await followRow.getByRole('button',{name:'✏️ 編輯',exact:true}).click();
   assert.deepEqual(await page.locator('#af-type option').allTextContents(),['👤 個別課','👥 團體課','🔬 評估']);
   assert.equal(await page.inputValue('#af-type'),'assess_follow');assert.equal(await page.inputValue('#af-fee'),'2100');
   await page.fill('#af-note','保留既有評估類型與費用');await page.getByRole('button',{name:'💾 儲存修改',exact:true}).click();
   await page.waitForFunction(()=>!document.getElementById('modal-appt').classList.contains('open'));
   assert.equal(h.tables.預約.find(r=>r[0]==='legacy-follow')[8],'assess_follow');
   assert.equal(+h.tables.預約.find(r=>r[0]==='legacy-follow')[5],2100);
   await initialRow.getByRole('button',{name:'🗑 刪除',exact:true}).click();await page.click('#cd-confirm');
   await page.waitForFunction(()=>!document.querySelector('[data-calendar-appt="legacy-init"]'));
   assert.equal(await followRow.count(),1);assert.equal(await page.evaluate(()=>currentNav),'calendar');
   await followRow.getByRole('button',{name:'✏️ 編輯',exact:true}).click();await page.getByRole('button',{name:'複製預約',exact:true}).click();
   assert.equal(await page.inputValue('#af-type'),'assess_follow');assert.equal(await page.inputValue('#af-fee'),'2100');
   assert.equal(await page.locator('#af-type option').count(),3);await page.evaluate(()=>closeModal('modal-appt'));
   await page.locator('#main').getByRole('button',{name:'+ 新增預約',exact:true}).click();
   await page.selectOption('#af-case','c1');await page.fill('#af-date','2027-05-04');await page.selectOption('#af-type',{label:'🔬 評估'});
   assert.equal(await page.inputValue('#af-fee'),'3000');await page.click('#batch-submit');
   await page.waitForFunction(()=>!batchBusy&&!document.getElementById('modal-appt').classList.contains('open'));
   assert.equal(h.tables.預約.find(r=>r[2]==='2027-05-04')[8],'assess_init');
   await page.waitForTimeout(350);await followRow.scrollIntoViewIfNeeded();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
   await page.screenshot({path:`/tmp/ot-calendar-actions-${viewport.width}.png`,fullPage:true});
   await page.click('#bn-dashboard');await page.waitForTimeout(350);await page.screenshot({path:`/tmp/ot-management-preview-${viewport.width}.png`,fullPage:true});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
   await page.click('#bn-settings');
   assert.doesNotMatch(await page.locator('#main').textContent(),/初評|追蹤評估/);
   assert.equal(await page.inputValue('#s-af-day'),'2000');
   await page.getByRole('button',{name:'管理登入裝置',exact:true}).click();
   await page.waitForFunction(()=>document.getElementById('ma-title').textContent==='登入裝置'&&document.getElementById('modal-appt').classList.contains('open'));
   assert.match(await page.locator('#ma-body').textContent(),/目前裝置/);
   await page.evaluate(()=>closeModal('modal-appt'));await page.waitForTimeout(350);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
   await page.screenshot({path:`/tmp/ot-settings-${viewport.width}.png`,fullPage:true});
   await page.getByRole('button',{name:'登出',exact:true}).click();await page.locator('#pwd-screen').waitFor({state:'visible'});assert.deepEqual(errors,[]);
   await context.close();h.advance(60000);
  }
 }finally{releaseLoads.forEach(release=>release());await browser.close();await new Promise(resolve=>server.close(resolve));global.fetch=savedFetch;}
});
