/* Owner-run release checks. No secrets or clinical content are written to logs.
 * Real-data fixtures are written ONLY to a separately verified private test copy. */
var PHASE2_RELEASE_ID='2026-12-05-phase2-r1';
function releaseAssert(ok,message){if(!ok)fail(message,409);}
function releaseLock(fn){var lock=LockService.getScriptLock();if(!lock.tryLock(20000))fail('系統忙碌，請稍後再執行',503);try{return fn();}finally{lock.releaseLock();}}
function releaseSource(){return SpreadsheetApp.openById(props().getProperty('OT_SHEET_ID'));}
function releaseSnapshot(ss){
 var added=Object.keys(Clinical.schema).map(function(k){return 'P2_'+k;});
 return ss.getSheets().filter(function(sh){return added.indexOf(sh.getName())<0;}).map(function(sh){var n=sh.getLastRow(),w=sh.getLastColumn(),range=n&&w?sh.getRange(1,1,n,w):null;return {name:sh.getName(),rows:n,columns:w,maxRows:sh.getMaxRows(),maxColumns:sh.getMaxColumns(),values:revision(range?range.getValues():[]),formulas:revision(range?range.getFormulas():[]),formats:revision(range?range.getNumberFormats():[])};});
}
function releasePreflight(ss){
 var counts={};Object.keys(TABLES).forEach(function(k){var rows=read(k,ss);if(k!=='settings')assertIds(rows);counts[k]=rows.length;});return counts;
}
function releasePrivate(file){return file.getSharingAccess()===DriveApp.Access.PRIVATE&&file.getEditors().length===0&&file.getViewers().length===0;}
function preparePhase2Release(){return releaseLock(function(){
 assertWritable();var source=releaseSource();releasePreflight(source);var baseline=releaseSnapshot(source),folder=DriveApp.createFolder('OT-phase2-private-'+Utilities.formatDate(new Date(),'Asia/Taipei','yyyyMMdd-HHmmss'));
 releaseAssert(releasePrivate(folder),'備份資料夾不是擁有者私人存取，停止上線');
 var backup=DriveApp.getFileById(source.getId()).makeCopy('OT-before-phase2',folder);releaseAssert(releasePrivate(backup),'備份不是擁有者私人存取，停止上線');
 var backupSS=SpreadsheetApp.openById(backup.getId());releaseAssert(revision(releaseSnapshot(backupSS))===revision(baseline),'來源與備份內容或結構不一致，停止上線');
 var test=backup.makeCopy('OT-phase2-isolated-release-test',folder);releaseAssert(releasePrivate(test),'測試副本不是私人存取');releaseAssert(test.getId()!==source.getId(),'測試副本不得為正式來源');
 putJSON('OT_PHASE2_RELEASE',{release:PHASE2_RELEASE_ID,sourceId:source.getId(),backupId:backup.getId(),testId:test.getId(),baseline:baseline,counts:releasePreflight(source),preparedAt:new Date().toISOString()});props().deleteProperty('OT_PHASE2_RELEASE_TEST_OK');
 var result={backupVerified:true,privateCopies:true,originalTableCount:baseline.length,counts:releasePreflight(source)};console.log(JSON.stringify(result));return result;
});}
function releaseFreshRows(ss,definitions){
 var metadata=Sheets.Spreadsheets.get(ss.getId(),{fields:'sheets(properties(title,gridProperties(rowCount)))'}),grid={};metadata.sheets.forEach(function(s){grid[s.properties.title]=s.properties.gridProperties.rowCount;});
 var keys=Object.keys(definitions),ranges=keys.map(function(k){var d=definitions[k],col='';for(var w=d[1];w;w=Math.floor((w-1)/26))col=String.fromCharCode(65+(w-1)%26)+col;return "'"+d[0].replace(/'/g,"''")+"'!A2:"+col+Math.min(grid[d[0]],20001);});
 var response=Sheets.Spreadsheets.Values.batchGet(ss.getId(),{ranges:ranges,valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:'FORMATTED_STRING'}),result={};keys.forEach(function(k,i){result[k]=((response.valueRanges[i]||{}).values||[]).map(function(r){return Array.from({length:definitions[k][1]},function(_,j){return r[j]==null?'':r[j];});});});return result;
}
function releaseFreshClinical(ss){var definitions={};Object.keys(Clinical.schema).forEach(function(k){definitions[k]=['P2_'+k,Clinical.schema[k].length];});var rows=releaseFreshRows(ss,definitions),state=Clinical.empty();Object.keys(rows).forEach(function(k){state[k]=rows[k].map(function(row){var r={};Clinical.schema[k].forEach(function(f,i){r[f]=row[i];});['isPrimary','ready','nextAppointmentPending'].forEach(function(f){if(f in r)r[f]=r[f]===true||String(r[f])==='true';});return r;});});return state;}
function releaseAppendFixture(ss,key,rows){var sh=sheet(key,ss),start=sh.getLastRow()-1,requests=[];rows.forEach(function(row,i){requests=requests.concat(singleRecordWriteRequests(key,row,start+i,ss));});atomicWrite(requests,ss.getId());return start;}
function runPhase2ReleaseTests(){return releaseLock(function(){
 var release=getJSON('OT_PHASE2_RELEASE');releaseAssert(release&&release.release===PHASE2_RELEASE_ID,'請先完成本版私人備份');releaseAssert(release.testId!==props().getProperty('OT_SHEET_ID'),'禁止在正式表建立測試資料');
 var ss=SpreadsheetApp.openById(release.testId);releaseAssert(releasePrivate(DriveApp.getFileById(ss.getId())),'測試表必須私人存取');
 provisionClinicalTables(ss);var state=seedClinicalTables(ss),n=Utilities.getUuid(),c1='TEST-'+n+'-A',c2='TEST-'+n+'-B',p1='TEST-'+n+'-P1',p2='TEST-'+n+'-P2',p3='TEST-'+n+'-P3',g1='TEST-'+n+'-G';
 releaseAppendFixture(ss,'cases',[[c1,'虛構釋出測試甲','2021-12-05','','','','','',0,'active','#7BAF8E','','',''],[c2,'虛構釋出測試乙','2022-12-05','','','','','',0,'active','#9B8EC4','','','']]);
 releaseAppendFixture(ss,'appts',[[p1,c1,'2099-01-01','09:00',50,2000,'測試備註','upcoming','individual',1,'day','once',''],[p2,c1,'2099-01-01','10:00',50,2000,'','upcoming','individual',1,'day','once',''],[p3,c2,'2099-01-01','11:00',50,1500,'','upcoming','group',1,'day','once','']]);
 releaseAppendFixture(ss,'goals',[[g1,c1,'保留原分類','虛構測試目標','',20,'active']]);
 releaseAppendFixture(ss,'notes',[['TEST-'+n+'-N',c1,'2099-01-01','present','虛構目標','[]','','','','','測試']]);
 releaseAppendFixture(ss,'assessments',[['TEST-'+n+'-AS',c1,'PDMS','2099-01-01','{}','{}','{}','虛構評估','']]);
 releaseAppendFixture(ss,'milestones',[['TEST-'+n+'-M',c1,'2099-01-01','5-6y','{}','{}','{}','{}','{}','虛構檢核']]);
 releaseAppendFixture(ss,'initialAssessments',[['TEST-'+n+'-I',c1,'{"shortTermGoal":"虛構目標"}']]);SpreadsheetApp.flush();
 var old=releaseFreshRows(ss,TABLES),ctx={now:new Date().toISOString(),today:'2099-01-01T08:00',uid:Utilities.getUuid,validDate:function(v){return !!OT.parseDate(v);},cases:old.cases.map(function(r){return {id:r[0]};}),appts:old.appts.map(rowAppt),goals:old.goals.map(function(r){return {id:r[0]};}),milestoneIds:clinicalMilestoneIds()},checks=0;
 function check(ok,message){releaseAssert(ok,message);checks++;}
 function command(op,data,requestId){var next=Clinical.apply(state,{op:op,data:data,requestId:requestId||Utilities.getUuid()},ctx);clinicalCommit(state,next,ss);state=next;return next;}
 command('activity',{title:'虛構三色積木測試',tagIds:['ability-0-2'],materials:'骰子\n積木',caseIds:[c1,c2],mode:'next'});var activity=state.activities[state.activities.length-1],a1=state.assignments.filter(function(a){return a.activityId===activity.id&&a.caseId===c1;})[0],a2=state.assignments.filter(function(a){return a.activityId===activity.id&&a.caseId===c2;})[0];check(!!a1&&!!a2,'多人分配失敗');
 command('directions',{caseId:c1,tagIds:['ability-0-2']});check(Clinical.recommend(state,c1).some(function(r){return r.activity.id===activity.id;}),'推薦比對失敗');
 command('goalTags',{goalId:g1,tagIds:['ability-0-2']});command('document',{caseId:c1,name:'虛構文件',url:'https://example.invalid/record',isPrimary:true});
 command('assignment',{id:a1.id,individualDifficulty:'三步驟',individualNotes:'只屬於甲的虛構備註'});check(state.assignments.filter(function(a){return a.id===a2.id;})[0].individualDifficulty==='','個別化資料不獨立');
 command('assignment',{id:a1.id,action:'defer'});check(state.assignments.filter(function(a){return a.id===a1.id;})[0].appointmentId===p2,'順延未使用下一個預約 ID');
 command('assignment',{id:a1.id,action:'execute'});var execution=state.executions.filter(function(e){return e.assignmentId===a1.id;})[0];check(!!execution,'執行歷史缺失');
 command('activity',{id:activity.id,title:'修改後的虛構玩法',tagIds:['ability-0-2'],materials:'積木'});check(JSON.parse(execution.activitySnapshot).title==='虛構三色積木測試','歷史快照被覆蓋');
 var executionCount=state.executions.length;command('prepare',{date:'2099-01-01',material:'積木',ready:true});check(state.executions.length===executionCount,'教具準備誤改執行狀態');
 command('assess',{caseId:c1,milestoneId:'5-6y:fine:0',status:'partial',date:'2099-01-01',tagId:'ability-2-0'});
 var retry=Utilities.getUuid();command('assign',{activityId:activity.id,caseIds:[c1],mode:'next',repeat:true},retry);var count=state.assignments.length;command('assign',{activityId:activity.id,caseIds:[c1],mode:'next',repeat:true},retry);check(state.assignments.length===count,'重試產生重複安排');
 var persisted=releaseFreshClinical(ss);check(clinicalVersion(persisted)===clinicalVersion(state),'真實試算表讀回與提交快照不一致');
 var goalCommand={op:'goal',requestId:Utilities.getUuid(),data:{id:g1,caseId:c1,goal:'經人工編輯的虛構目標',target:'',progress:50,status:'active',tagIds:['ability-0-2']}};var freshGoalRows=read('goals',ss),savedGoal=clinicalCommand({revision:clinicalVersion(state),goalsRevision:revision(freshGoalRows),command:goalCommand},ss);state=savedGoal.state;check(savedGoal.goals.some(function(g){return g[0]===g1&&g[2]==='保留原分類'&&g[3]==='經人工編輯的虛構目標';}),'真實目標與標籤原子寫入失敗');
 // Original status function on the private copy; no changes to real appointments.
 setAppointmentStatus({id:p1,status:'done'},ss);setAppointmentStatus({id:p3,status:'done'},ss);setAppointmentStatus({id:p1,status:'upcoming'},ss);var actual=releaseFreshRows(ss,{appts:TABLES.appts,goals:TABLES.goals});check(actual.appts.filter(function(r){return r[0]===p3;})[0][7]==='done','連續狀態寫入失敗');check(actual.appts.filter(function(r){return r[0]===p1;})[0][7]==='upcoming','取消完成失敗');check(actual.goals.filter(function(r){return r[0]===g1;})[0][2]==='保留原分類','舊目標分類未保留');
 release.testedAt=new Date().toISOString();release.realCopyChecks=checks;putJSON('OT_PHASE2_RELEASE',release);props().setProperty('OT_PHASE2_RELEASE_TEST_OK',PHASE2_RELEASE_ID);var result={privateTestCopy:true,realSheetsWritesVerified:true,checks:checks,originalDataUntouched:true};console.log(JSON.stringify(result));return result;
});}
function enablePhase2Production(){return releaseLock(function(){
 var release=getJSON('OT_PHASE2_RELEASE');releaseAssert(release&&release.release===PHASE2_RELEASE_ID&&props().getProperty('OT_PHASE2_RELEASE_TEST_OK')===PHASE2_RELEASE_ID,'本版尚未通過私人副本實際測試');
 var ss=releaseSource();releaseAssert(ss.getId()===release.sourceId&&ss.getId()!==release.testId,'來源設定不符');releaseAssert(releasePrivate(DriveApp.getFileById(release.backupId)),'私人備份權限已改變');
 var before=releaseSnapshot(ss);releaseAssert(revision(before)===revision(release.baseline),'備份後既有資料已變動，請重新備份後再啟用');releasePreflight(ss);
 provisionClinicalTables(ss);var seeded=seedClinicalTables(ss),persisted=releaseFreshClinical(ss);releaseAssert(clinicalVersion(seeded)===clinicalVersion(persisted),'初始化讀回不一致，尚未啟用');releaseAssert(revision(releaseSnapshot(ss))===revision(before),'既有資料或結構比對不一致，尚未啟用');
 props().setProperty('OT_PHASE2_READY','1');release.enabledAt=new Date().toISOString();putJSON('OT_PHASE2_RELEASE',release);var result={enabled:true,oldTablesPreserved:true,newTables:Object.keys(Clinical.schema).length,tags:persisted.tags.length,realCopyChecks:release.realCopyChecks};console.log(JSON.stringify(result));return result;
});}
function verifyPhase2Production(){return releaseLock(function(){var release=getJSON('OT_PHASE2_RELEASE'),ss=releaseSource();releaseAssert(release&&clinicalAvailable(),'第二階段尚未啟用');releaseAssert(revision(releaseSnapshot(ss))===revision(release.baseline),'既有資料與上線前快照有差異');var result={enabled:true,oldDataMatchesBackup:true,counts:releasePreflight(ss),clinicalTables:Object.keys(Clinical.schema).length,tags:clinicalRead(ss).tags.length};console.log(JSON.stringify(result));return result;});}

function auditPhase2Baseline(){return releaseLock(function(){var release=getJSON('OT_PHASE2_RELEASE'),current=releaseSnapshot(releaseSource());var differences=current.map(function(s){var b=release.baseline.filter(function(x){return x.name===s.name;})[0];return {table:s.name,changedFields:Object.keys(s).filter(function(k){return !b||s[k]!==b[k];})};}).filter(function(x){return x.changedFields.length;});console.log(JSON.stringify({differences:differences,counts:releasePreflight(releaseSource())}));return differences;});}
