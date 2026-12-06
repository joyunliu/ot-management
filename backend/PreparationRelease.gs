/* Owner-only preparation release helpers. Not exposed by the web API. */
function preparationSnapshot_(ss){
 return ss.getSheets().map(function(sh){
  var n=sh.getLastRow(),w=sh.getLastColumn(),r=n&&w?sh.getRange(1,1,n,w):null;
  return {name:sh.getName(),rows:n,columns:w,maxRows:sh.getMaxRows(),maxColumns:sh.getMaxColumns(),values:revision(r?r.getValues():[]),formulas:revision(r?r.getFormulas():[]),formats:revision(r?r.getNumberFormats():[])};
 });
}
function preparationMigrate_(ss){
 ['activities','assignments'].forEach(function(k){
  var sh=clinicalSheet(k,ss),fields=Clinical.schema[k],head=sh.getRange(1,1,1,fields.length).getValues()[0];
  if(JSON.stringify(head)===JSON.stringify(fields))return;
  releaseAssert(JSON.stringify(head.slice(0,-1))===JSON.stringify(fields.slice(0,-1))&&head.at(-1)==='','表頭不相容，停止');
  sh.getRange(1,fields.length,1,1).setValues([[fields.at(-1)]]);
 });
 SpreadsheetApp.flush();
}
function stagePreparationRelease(){return releaseLock(function(){
 assertWritable();var source=releaseSource(),baseline=preparationSnapshot_(source),folder=DriveApp.createFolder('OT-preparation-private-'+Utilities.formatDate(new Date(),'Asia/Taipei','yyyyMMdd-HHmmss'));
 releaseAssert(releasePrivate(folder),'資料夾必須私人存取');
 var backup=DriveApp.getFileById(source.getId()).makeCopy('OT-before-preparation',folder);
 releaseAssert(releasePrivate(backup),'備份必須私人存取');
 releaseAssert(revision(preparationSnapshot_(SpreadsheetApp.openById(backup.getId())))===revision(baseline),'備份與來源不一致');
 var test=backup.makeCopy('OT-preparation-isolated-test',folder),ss=SpreadsheetApp.openById(test.getId());
 releaseAssert(releasePrivate(test)&&ss.getId()!==source.getId(),'測試目標不安全');
 preparationMigrate_(ss);preparationMigrate_(ss);
 var uid=Utilities.getUuid(),c1='PREP-'+uid+'-A',c2='PREP-'+uid+'-B',p='PREP-'+uid+'-P';
 releaseAppendFixture(ss,'cases',[[c1,'虛構備課甲','2020-01-01','','','','','',0,'active','#7BAF8E','','',''],[c2,'虛構備課乙','2020-01-01','','','','','',0,'active','#7BAF8E','','','']]);
 releaseAppendFixture(ss,'appts',[[p,c1,'2099-01-01','09:00',50,2000,'','upcoming','individual',1,'day','once','']]);
 var ctx=clinicalContext(ss);ctx.today='2099-01-01T08:00';
 var s=releaseFreshClinical(ss),executions=s.executions.length,checks=0;
 function check(ok,msg){releaseAssert(ok,msg);checks++;}
 function command(op,data,requestId){
  var before=releaseFreshClinical(ss),next=Clinical.apply(before,{op:op,data:data,requestId:requestId||Utilities.getUuid()},ctx);
  clinicalCommit(before,next,ss);s=releaseFreshClinical(ss);
  check(clinicalVersion(s)===clinicalVersion(next),'讀回版本不一致');
 }
 command('caseActivity',{caseId:c1,title:'虛構備課',description:'通用玩法',individualNotes:'甲專屬',destinations:['suitable','pending','next']});
 var activity=s.activities.at(-1),rows=s.assignments.filter(function(a){return a.activityId===activity.id;}),planned=rows.find(function(a){return a.status==='scheduled';}),pending=rows.find(function(a){return a.status==='pending';});
 check(rows.length===3&&activity.libraryScope==='case','多清單或私有範圍錯誤');
 command('repeatActivity',{id:planned.id});check(s.assignments.filter(function(a){return a.activityId===activity.id&&a.status==='pending';}).length===1,'重複待安排');
 command('assignment',{id:pending.id,action:'cancel'});var retry=Utilities.getUuid();
 command('repeatActivity',{id:planned.id},retry);var count=s.assignments.length;
 command('repeatActivity',{id:planned.id},retry);check(s.assignments.length===count,'重試重複');
 pending=s.assignments.find(function(a){return a.activityId===activity.id&&a.status==='pending';});
 check(pending.individualNotes==='甲專屬','備註未保留');
 command('publishActivity',{caseId:c1,activityId:activity.id});
 command('caseActivity',{caseId:c2,activityId:activity.id,individualNotes:'乙專屬',destinations:['suitable']});
 command('editCaseActivity',{id:planned.id,title:'虛構備課更新',description:'通用玩法',tagIds:[],individualNotes:'甲更新'});
 check(s.assignments.find(function(a){return a.caseId===c2&&a.activityId===activity.id;}).individualNotes==='乙專屬','個案備註互相覆蓋');
 command('assignment',{id:planned.id,action:'cancel'});
 command('assignment',{id:pending.id,action:'schedule',appointmentId:p});
 command('assignment',{id:pending.id,action:'pending'});
 command('assignment',{id:pending.id,action:'schedule',appointmentId:p});
 command('assignment',{id:pending.id,action:'move',direction:-1});
 command('clearPlanned',{caseId:c1,appointmentId:p});
 check(s.assignments.some(function(a){return a.caseId===c1&&a.activityId===activity.id&&a.status==='suitable';}),'清空影響收藏');
 check(s.executions.length===executions,'備課新增了執行紀錄');
 check(revision(preparationSnapshot_(source))===revision(baseline),'正式來源在測試期間變動');
 putJSON('OT_PREPARATION_RELEASE',{sourceId:source.getId(),backupId:backup.getId(),testId:test.getId(),baseline:baseline,checks:checks,passedAt:new Date().toISOString()});
 console.log(JSON.stringify({backupVerified:true,privateCopies:true,realSheetsTests:checks,sourceUnchanged:true}));
});}
function enablePreparationRelease(){return releaseLock(function(){
 assertWritable();var r=getJSON('OT_PREPARATION_RELEASE'),source=releaseSource();
 releaseAssert(r&&r.sourceId===source.getId()&&r.checks>0,'請先完成本版副本測試');
 releaseAssert(releasePrivate(DriveApp.getFileById(r.backupId)),'備份權限已變更');
 releaseAssert(revision(preparationSnapshot_(source))===revision(r.baseline),'來源已更新，請重新建立本版備份與副本驗證');
 preparationMigrate_(source);
 var expected=JSON.parse(JSON.stringify(r.baseline));
 ['activities','assignments'].forEach(function(k){
  var row=expected.find(function(x){return x.name==='P2_'+k;}),sh=source.getSheetByName(row.name),w=Clinical.schema[k].length-1;
  var n=sh.getLastRow(),range=sh.getRange(1,1,n,w);
  releaseAssert(revision(range.getValues())===row.values&&revision(range.getFormulas())===row.formulas&&revision(range.getNumberFormats())===row.formats,'原欄位驗證失敗');
 });
 var after=preparationSnapshot_(source);
 r.baseline.forEach(function(row){if(['P2_activities','P2_assignments'].includes(row.name))return;releaseAssert(revision(after.find(function(x){return x.name===row.name;}))===revision(row),'非目標資料有變動');});
 r.enabledAt=new Date().toISOString();putJSON('OT_PREPARATION_RELEASE',r);
 console.log(JSON.stringify({enabled:true,appendedColumns:2,existingDataPreserved:true,realSheetsTests:r.checks}));
});}
