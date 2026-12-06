const {test}=require('node:test'),fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{createPreview}=require('../tools/preview-server.cjs');
test('總覽順序、四項月收入、靈感卡片儲存與底部導覽貼齊',async()=>{
 const app=createPreview({port:3046});await app.listen();const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 try{const p=await b.newPage({viewport:{width:393,height:852},isMobile:true});await p.goto('http://localhost:3046');await p.click('#test-enter');await p.waitForFunction(()=>!!P2);
 // Model CSS safe-area values explicitly; this Chromium has no inset emulation API.
 const source=fs.readFileSync('index.html','utf8').split('</head>')[0];const css=[...source.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m=>m[1]).join('\n')+'\n'+fs.readFileSync('ui.css','utf8');await p.addStyleTag({content:css.replaceAll('env(safe-area-inset-top)','47px').replaceAll('env(safe-area-inset-bottom)','34px')});
 assert.deepEqual(await p.locator('.monthly-income-item>span').allTextContents(),['本月已收','本月預定總收入','本月已抽成','本月預計總抽成']);
 const before=await p.evaluate(()=>({sum:OT.uniqueAppointments(DB.appts).filter(a=>a.date.slice(0,7)===OT.today().slice(0,7)&&['done','upcoming'].includes(a.status)).reduce((s,a)=>s+a.fee,0),month:OT.today().slice(0,7)}));
 assert.match(await p.locator('[data-income=scheduled]').textContent(),new RegExp(before.sum.toLocaleString()));assert.equal(await p.locator('[data-income=forecast]>strong').textContent(),await p.evaluate(v=>'$'+OT.commission(v.sum,v.month,DB.settings).toLocaleString(),before));
 assert(await p.evaluate(()=>{const nodes=Array.from(document.getElementById('main').children),lesson=document.querySelector('.today-lessons'),button=document.getElementById('quick-idea-button'),materials=nodes.find(e=>e.matches('details')&&e.textContent.includes('教具準備清單')),income=document.querySelector('.dashboard-income');return nodes.indexOf(lesson)<nodes.indexOf(button)&&nodes.indexOf(button)<nodes.indexOf(materials)&&nodes.indexOf(materials)<nodes.indexOf(income)&&income===nodes.at(-1)}));
 const nav=await p.locator('#bnav').boundingBox();assert.equal(Math.round(nav.height),76);assert.equal(Math.round(nav.y+nav.height),852);assert.equal(await p.locator('#topbar').evaluate(el=>getComputedStyle(el).backgroundImage),'none');
 await p.getByRole('button',{name:'快速新增活動靈感',exact:true}).click();await p.locator('#idea-dialog').waitFor({state:'visible'});await p.locator('#idea-dialog [name=title]').fill('新的虛構活動靈感');await p.locator('#idea-dialog').getByRole('button',{name:'儲存活動靈感',exact:true}).click();await p.waitForFunction(()=>P2.activities.some(a=>a.title==='新的虛構活動靈感'));await p.locator('#idea-dialog').waitFor({state:'hidden'});
 await p.getByRole('button',{name:'快速新增活動靈感',exact:true}).click();await p.keyboard.press('Escape');await p.locator('#idea-dialog').waitFor({state:'hidden'});assert.equal(await p.evaluate(()=>document.activeElement.id),'quick-idea-button');assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.screenshot({path:'docs/ui-after/dashboard-spacing-393.png'});
 }finally{await b.close();await app.close()}
});
