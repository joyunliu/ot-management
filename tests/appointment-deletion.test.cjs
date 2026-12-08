const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{harness}=require('./support.cjs');
function setup(){const h=harness();h.login();h.tables.預約.push(['a','c1','2026-12-08','10:00',50,2000,'','upcoming','individual',1,'day','once',''],['old','c1','2020-01-01','9:00 AM','','舊費用','','upcoming','舊課型','','','',''],['b','c1','2026-12-08','11:00',50,1500,'','upcoming','group',1,'day','once','']);return h;}
const normalize=r=>[r[0],r[1],r[2]||'',r[3]||'',+r[4]||50,+r[5]||0,r[6]||'',r[7]||'upcoming',r[8]||'individual',+r[9]||1,r[10]||'weekday',r[11]||'once',r[12]||''];
function deletion(h,ids){const l=h.auth({action:'load'});return {action:'save',table:'appts',revision:l.versions.appts,rows:l.tables.appts.filter(r=>!ids.includes(r[0])).map(normalize)};}
test('刪除不受未修改的舊格式預約阻擋，僅刪目標列，其他原生值不重寫',()=>{
 const h=setup(),date=new h.c.Date('2020-01-01T00:00:00Z');h.tables.預約[2][2]=date;const old=h.tables.預約[2],last=h.tables.預約[3],q=deletion(h,['a']);assert.throws(()=>h.c.validateAppt(h.c.rowAppt(h.auth({action:'load'}).tables.appts[1])),/格式錯誤/);
 const r=h.auth(q);assert.ok(r.revision,JSON.stringify(r));assert.equal(h.tables.預約[1],old);assert.equal(h.tables.預約[1][2],date);assert.equal(h.tables.預約[2],last);
 assert.equal(h.writes.length,1);assert.deepEqual(h.writes[0],{deleteDimension:{range:{sheetId:1,dimension:'ROWS',startIndex:1,endIndex:2}}});assert.equal(r.revision,h.auth({action:'load'}).versions.appts);
});
test('批次刪除按反向列號，只刪指定 ID；可刪舊格式目標及全部預約',()=>{
 const h=setup(),r=h.auth(deletion(h,['a','b']));assert.ok(r.revision);assert.deepEqual(h.tables.預約.slice(1).map(r=>r[0]),['old']);assert.deepEqual(h.writes.map(r=>r.deleteDimension.range.startIndex),[3,1]);assert.ok(h.auth(deletion(h,['old'])).revision);assert.equal(h.tables.預約.length,1);
});
test('登入、備份、版本及唯一 ID 保護不放寬；修改仍需驗證；失敗不刪資料',()=>{
 const h=setup(),q=deletion(h,['a']);assert.equal(h.post(q).status,401);h.data.delete('OT_BACKUP_READY');assert.equal(h.auth(q).status,503);h.data.set('OT_BACKUP_READY','backup');assert.equal(h.auth({...q,revision:'stale'}).status,409);
 const changed=structuredClone(q);changed.rows[0][3]='bad';assert.equal(h.auth(changed).status,400);
 const before=JSON.stringify(h.tables);h.c.UrlFetchApp.fetch=()=>({getResponseCode:()=>503});assert.equal(h.auth(q).status,503);assert.equal(JSON.stringify(h.tables),before);
 const dup=setup();dup.tables.預約.push([...dup.tables.預約[1]]);assert.equal(dup.auth(deletion(dup,['a'])).status,409);
});
test('刪除預約與備課移回待安排同一交易；收藏及病歷資料不刪除',()=>{
 const h=setup();h.enableClinical();let l=h.auth({action:'load'}),r=h.auth({action:'clinical',revision:l.clinicalRevision,command:{op:'caseActivity',requestId:crypto.randomUUID(),data:{caseId:'c1',title:'備課',appointmentId:'a',destinations:['suitable','next'],individualNotes:'保留提示'}}});assert.ok(r.state);
 r=h.auth(deletion(h,['a']));assert.ok(r.revision,JSON.stringify(r));const rows=r.clinical.assignments;assert.equal(rows.filter(a=>a.status==='suitable').length,1);assert.equal(rows.filter(a=>a.status==='pending').length,1);assert.equal(rows.find(a=>a.status==='pending').individualNotes,'保留提示');assert.equal(r.clinical.activities.length,1);assert.equal(r.clinical.executions.length,0);
});
