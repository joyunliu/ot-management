const {test}=require('node:test');const assert=require('node:assert/strict');const OT=require('../shared/domain.js');
for(const [dob,expected] of [['2023/06/26','3 歲 5 個月'],['2022/12/04','4 歲 0 個月'],['2022/12/05','3 歲 11 個月'],['2024/02/29','2 歲 9 個月'],['2026/11/05','0 歲 0 個月'],['2026/11/04','0 歲 1 個月']])test('要求年齡案例 '+dob,()=>assert.equal(OT.age(dob,'2026-12-04'),expected));
test('月底、閏日、跨年與無效生日',()=>{
 assert.equal(OT.age('2024-02-29','2025-02-28'),'1 歲 0 個月');
 assert.equal(OT.age('2024-01-31','2024-02-28'),'0 歲 0 個月');
 assert.equal(OT.age('2024-01-31','2024-02-29'),'0 歲 1 個月');
 assert.equal(OT.age('2025-12-31','2026-01-31'),'0 歲 1 個月');
 for(const d of ['',null,'2023-02-29','2026-13-01','abc','2027-01-01'])assert.equal(OT.age(d,'2026-12-04'),'未設定');
});
test('台灣跨日、跨年週區間',()=>{
 assert.equal(OT.today(new Date('2026-12-03T16:01:00Z')),'2026-12-04');
 assert.deepEqual(OT.weekRange(new Date('2027-01-01T00:00:00Z')),{startISO:'2026-12-28',endISO:'2027-01-03',label:'2026-12-28–2027-01-03'});
});
test('精確出生日期排序與缺值在末端',()=>{
 const ds=['','2022-12-01','2022-12-20','2024-03-01'];
 assert.deepEqual(ds.slice().sort((a,b)=>OT.compareDob(a,b)),['2024-03-01','2022-12-20','2022-12-01','']);
 assert.deepEqual(ds.slice().sort((a,b)=>OT.compareDob(a,b,true)),['2022-12-01','2022-12-20','2024-03-01','']);
});
for(const [n,v] of [[100000,60000],[100001,60000.65],[101000,60650],[105000,63250],[110000,66500],[120000,73000],[150000,92500],[200000,125000]])test('超額累進 '+n,()=>assert.ok(Math.abs(OT.commissionRaw(n,60,true)-v)<1e-8));
test('沿用取整方式、低額比例與歷史月份',()=>{
 assert.equal(OT.commission(99999,'2026-12',{commissionRate:55}),Math.round(99999*.55));
 assert.equal(OT.commission(200000,'2026-11',{commissionRate:60}),120000);
 assert.equal(OT.commission(200000,'2026-12',{commissionRate:60}),125000);
 assert.equal(OT.commission(100001,'2026-12'),60001);
});
test('複製白名單排除歷史、重複收入與團體衝突',()=>{
 const a={id:'old',caseId:'a',date:'2026-12-04',time:'14:00',duration:50,fee:1200,status:'done',note:'private history',paid:true};
 assert.deepEqual(OT.copyFixed(a),{caseId:'a',time:'14:00',duration:50,fee:1200});
 assert.equal(OT.uniqueAppointments([a,{...a}]).length,1);
 assert.equal(OT.isDuplicate(a,{...a,id:'new'}),true);
 assert.equal(OT.overlaps(a,{...a,time:'14:49'}),true);
 assert.equal(OT.overlaps(a,{...a,time:'14:50'}),false);
 assert.equal(OT.groupCompatible({...a,type:'group'},{...a,caseId:'b',type:'group'}),true);
});
