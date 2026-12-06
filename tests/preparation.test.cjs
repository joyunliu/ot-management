const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),C=require('../shared/clinical.js'),{harness}=require('./support.cjs');
test('備課：私有活動、多清單、分享、個案獨立、重試與再做一次',()=>{
 const h=harness();h.enableClinical();h.login();h.tables.個案.push(['c2','乙']);
 h.tables.預約.push(['p','c1','2099-01-01','09:00',50,1000,'','upcoming','individual',1,'day','once','']);
 const send=(op,data,id=crypto.randomUUID())=>{const load=h.auth({action:'load'});const r=h.auth({action:'clinical',revision:load.clinicalRevision,command:{op,data,requestId:id}});assert.ok(r.state,JSON.stringify(r));assert.equal(r.revision,h.auth({action:'load'}).clinicalRevision);return r.state;};
 let s=send('caseActivity',{caseId:'c1',title:'積木',description:'輪流',tagIds:['ability-0-2'],individualNotes:'甲提示',destinations:['suitable','pending','next']});
 assert.equal(s.activities.length,1);assert.equal(s.activities[0].libraryScope,'case');assert.equal(s.assignments.length,3);assert.equal(C.recommend(s,'c2').length,0);
 const a=s.activities[0],scheduled=s.assignments.find(a=>a.status==='scheduled'),pending=s.assignments.find(a=>a.status==='pending');
 s=send('repeatActivity',{id:scheduled.id});assert.equal(s.assignments.filter(a=>a.status==='pending').length,1);
 s=send('assignment',{id:pending.id,action:'cancel'});const rid=crypto.randomUUID();s=send('repeatActivity',{id:scheduled.id},rid);s=send('repeatActivity',{id:scheduled.id},rid);
 assert.equal(s.assignments.filter(a=>a.status==='pending').length,1);assert.equal(s.assignments.find(a=>a.status==='pending').individualNotes,'甲提示');assert.equal(s.assignments.find(a=>a.id===scheduled.id).status,'scheduled');assert.equal(s.executions.length,0);
 s=send('publishActivity',{activityId:a.id,caseId:'c1'});assert.equal(s.activities[0].libraryScope,'shared');assert.equal(s.activities[0].notes,'');
 s=send('caseActivity',{activityId:a.id,caseId:'c2',individualNotes:'乙提示',destinations:['suitable','pending']});
 s=send('editCaseActivity',{id:scheduled.id,title:'積木',description:'輪流',tagIds:[],individualNotes:'甲新提示'});
 assert.equal(s.assignments.find(a=>a.caseId==='c2').individualNotes,'乙提示');assert.equal(s.activities.length,1);
 s=send('clearPlanned',{caseId:'c1',appointmentId:'p'});assert.equal(s.assignments.filter(a=>a.caseId==='c1'&&a.status==='suitable').length,1);assert.equal(s.assignments.filter(a=>a.caseId==='c1'&&a.status==='pending').length,1);
 assert.deepEqual(h.auth({action:'load'}).clinical,s);
});
test('共用建立及事後連結不複製主資料；取消／出席／改期保留備課',()=>{
 let s=C.seeded('now');const ctx={now:'now',today:'2026-01-01',uid:()=>crypto.randomUUID(),validDate:()=>true,cases:[{id:'c'}],goals:[],appts:[{id:'p',caseId:'c',date:'2099-01-01',time:'09:00',status:'upcoming'}]};
 const run=(op,data)=>s=C.apply(s,{op,data,requestId:crypto.randomUUID()},ctx);
 run('caseActivity',{caseId:'c',title:'A',share:true,destinations:['pending','next']});assert.equal(s.activities[0].libraryScope,'shared');
 ctx.appts[0].status='done';C.reconcile(s,ctx.appts);assert.equal(s.assignments[1].status,'scheduled');assert.equal(s.executions.length,0);
 ctx.appts[0].date='2099-02-01';C.reconcile(s,ctx.appts);assert.equal(s.assignments[1].plannedDate,'2099-02-01');
 ctx.appts[0].status='cancelled';C.reconcile(s,ctx.appts);assert.equal(s.activities.length,1);assert.equal(s.assignments.length,2);
 run('caseActivity',{caseId:'c',title:'B',destinations:['suitable']});const b=s.activities[1];
 run('publishActivity',{caseId:'c',activityId:b.id,targetId:s.activities[0].id});assert.equal(s.assignments.at(-1).activityId,s.activities[0].id);assert.equal(s.activities.length,2);
});
