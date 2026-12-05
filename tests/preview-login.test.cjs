const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{createPreview}=require('../tools/preview-server.cjs');
test('隔離測試單鍵登入：HTTPS 來源、重新整理、錯誤提示與來源驗證',async()=>{
 const origin='https://isolated-preview.example.invalid',app=createPreview({port:3036,host:'127.0.0.1',origin});await app.listen();const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 try{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await context.route(origin+'/**',async route=>{const url=new URL(route.request().url()),response=await route.fetch({url:'http://127.0.0.1:3036'+url.pathname+url.search});await route.fulfill({response});});
 await page.goto(origin+'/?test=login-fix');await page.locator('#test-enter').waitFor({state:'visible'});
 assert.equal(await page.inputValue('#login-email'),'tester@example.invalid');assert.equal(await page.locator('#login-email').getAttribute('readonly'),'');
 assert.equal(await page.locator('script[src]').count(),0);
 const denied=await page.evaluate(async()=>{const r=await fetch('/api/bridge',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"action":"load"}'});return r.status;});assert.equal(denied,401);
 await page.getByRole('button',{name:'直接進入測試（虛構資料）',exact:true}).click();await page.locator('#app').waitFor({state:'visible'});assert.equal(await page.locator('#bn-activities').count(),1);
 await page.click('#bn-activities');await page.getByRole('button',{name:'＋ 新增活動',exact:true}).click();await page.locator('#p2-panel [name=title]').fill('登入修復後新增活動');await page.locator('#p2-panel').getByRole('button',{name:'儲存活動',exact:true}).click();await page.waitForFunction(()=>P2.activities.some(a=>a.title==='登入修復後新增活動'));
 await page.reload();await page.locator('#app').waitFor({state:'visible'});assert.equal(await page.evaluate(()=>P2.activities.some(a=>a.title==='登入修復後新增活動')),true);
 await page.click('#bn-settings');await page.getByRole('button',{name:'登出',exact:true}).click();await page.locator('#test-enter').waitFor({state:'visible'});
 await page.route(origin+'/__test/login',route=>route.fulfill({status:503,contentType:'application/json',body:'{"error":"模擬測試服務暫停"}'}));await page.click('#test-enter');await page.waitForFunction(()=>document.getElementById('test-login-status').textContent.includes('模擬測試服務暫停'));assert.equal(await page.locator('#test-enter').isEnabled(),true);assert.deepEqual(errors,[]);
 const bad=await page.request.post('http://127.0.0.1:3036/__test/login',{headers:{Origin:'https://untrusted.invalid'}});assert.equal(bad.status(),403);
 await context.close();
 }finally{await browser.close();await app.close();}
});
