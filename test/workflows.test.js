import test from 'node:test';
import assert from 'node:assert/strict';
import '../assets/workflows.js';
const W=globalThis.OTWorkflows;
const cases=[{id:'a',name:'測試甲',status:'active'},{id:'b',name:'測試乙',status:'active'}];
const event=(extra={})=>({id:'event1',summary:'測試甲',status:'confirmed',start:{dateTime:'2026-12-02T08:00:00Z'},end:{dateTime:'2026-12-02T08:50:00Z'},...extra});
const plan=(events,appts=[],selection={event1:['a']})=>W.importPlan(events,'calendar1',selection,appts,cases,()=>1200);
test('Taipei week boundaries, Sunday and previous/next weeks',()=>{
  assert.deepEqual(W.week(0,new Date('2026-12-06T15:59:00Z')),['2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05','2026-12-06']);
  assert.equal(W.week(0,new Date('2026-12-06T16:00:00Z'))[0],'2026-12-07');
  assert.equal(W.week(-1,new Date('2026-12-02T00:00:00Z'))[0],'2026-11-23');
  assert.equal(W.week(1,new Date('2026-12-02T00:00:00Z'))[0],'2026-12-07');
});
test('Week grouping follows actual date, sorts times, keeps repeated visits and excludes cancelled/orphaned',()=>{
  const groups=W.weekGroups(cases,[{caseId:'a',date:'2026-12-02',time:'17:00'},{caseId:'b',date:'2026-12-02',time:'09:00'},{caseId:'a',date:'2026-12-03',time:'10:00'},{caseId:'a',date:'2026-12-02',time:'08:00',status:'cancelled'},{caseId:'missing',date:'2026-12-02',time:'07:00'}],['2026-12-02','2026-12-03']);
  assert.deepEqual(groups.map(g=>g.appointments.map(a=>a.caseId)),[['b','a'],['a']]);
});
test('Google times convert to Taipei, ignore all-day and invalid events',()=>{
  assert.deepEqual(W.eventTime(event()),{date:'2026-12-02',time:'16:00',duration:50});
  assert.equal(W.eventTime(event({start:{date:'2026-12-02'}})),null);
  assert.equal(W.eventTime(event({end:{dateTime:'invalid'}})),null);
});
test('Repeated import is idempotent, reschedules preserve fee, notes and ID',()=>{
  const first=plan([event()]);assert.equal(first.length,1);
  const saved={...first[0].next,id:'stable',fee:1800,note:'保留的註記'};
  assert.equal(plan([event()],[saved]).length,0);
  const moved=event({start:{dateTime:'2026-12-03T09:00:00Z'},end:{dateTime:'2026-12-03T10:00:00Z'}});
  const [op]=plan([moved],[saved]);
  assert.equal(op.action,'update');assert.equal(op.next.date,'2026-12-03');assert.equal(op.next.time,'17:00');
  assert.equal(op.next.fee,1800);assert.equal(op.next.note,'保留的註記');assert.equal(op.next.id,'stable');
});
test('Completed appointments are untouched, cancellations only remove linked upcoming appointments',()=>{
  const upcoming={...plan([event()])[0].next,id:'stable'};
  const done={...upcoming,status:'done'};
  assert.equal(plan([event({status:'cancelled'})],[done]).length,0);
  assert.equal(plan([event()],[done]).length,0);
  assert.equal(plan([event({status:'cancelled'})],[upcoming])[0].action,'remove');
  assert.equal(plan([event({status:'cancelled'})],[{...upcoming,googleCalendarId:'other'}]).length,0);
});
test('Matching requires explicit selection for ambiguous or unrelated events, series mapping includes calendar',()=>{
  assert.deepEqual(W.suggestedCases(event(),cases,{},'c'),['a']);
  assert.deepEqual(W.suggestedCases(event({summary:'測試甲、測試乙'}),cases,{},'c'),[]);
  const repeating=event({summary:'不含姓名',recurringEventId:'series'});
  const mappings={[W.mappingKey('c',repeating)]:['a']};
  assert.deepEqual(W.suggestedCases(repeating,cases,mappings,'c'),['a']);
  assert.deepEqual(W.suggestedCases(repeating,cases,mappings,'other'),[]);
  assert.equal(plan([event()],[],{}).length,0);
});
test('Adopts a single manual appointment, avoids duplicate completed or ambiguous manual bookings',()=>{
  const manual={id:'manual',caseId:'a',date:'2026-12-02',time:'16:00',duration:50,status:'upcoming',fee:900};
  const [op]=plan([event()],[manual]);assert.equal(op.action,'update');assert.equal(op.next.id,'manual');assert.equal(op.next.fee,900);
  assert.equal(plan([event()],[manual,{...manual,id:'second'}]).length,0);
  assert.equal(plan([event()],[{...manual,status:'done'}]).length,0);
});
test('Explicit group selection produces one appointment per case with shared event identity',()=>{
  const ops=plan([event()],[],{event1:['a','b']});
  assert.equal(ops.length,2);assert.ok(ops.every(o=>o.next.type==='group'&&o.next.groupSize===2));
});
