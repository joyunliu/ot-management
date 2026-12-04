function clinicalVersion(state){return revision(Object.keys(Clinical.schema).map(function(k){return state[k].map(function(r){return Clinical.schema[k].map(function(f){return r[f]==null?'':r[f];});});}));}
/* Add shared/clinical.js as ClinicalDomain.gs as well. Setup is TEST ONLY. */
function clinicalAvailable(){return props().getProperty('OT_PHASE2_READY')==='1';}
function clinicalRead(){
 var s=Clinical.empty();Object.keys(Clinical.schema).forEach(function(k){var sh=clinicalSheet(k),n=sh.getLastRow();if(n<2)return;var fields=Clinical.schema[k],raw=sh.getRange(2,1,n-1,fields.length).getValues();assertIds(raw);s[k]=raw.map(function(row){var r={};fields.forEach(function(f,i){var v=row[i];r[f]=v instanceof Date?Utilities.formatDate(v,'Asia/Taipei','yyyy-MM-dd'):v;});['isPrimary','ready','nextAppointmentPending'].forEach(function(f){if(f in r)r[f]=r[f]===true||String(r[f])==='true';});return r;});});return s;
}
function clinicalSheet(k){var sh=SpreadsheetApp.openById(props().getProperty('OT_SHEET_ID')).getSheetByName('P2_'+k);if(!sh)fail('第二階段資料表尚未建立',503);return sh;}
function clinicalContext(){var today=Utilities.formatDate(new Date(),'Asia/Taipei',"yyyy-MM-dd'T'HH:mm");return {now:new Date().toISOString(),today:today,uid:Utilities.getUuid,cases:read('cases').map(function(r){return {id:r[0]};}),appts:read('appts').map(rowAppt),goals:read('goals').map(function(r){return {id:r[0]};}),milestoneIds:clinicalMilestoneIds(),validDate:function(v){return !!OT.parseDate(v);}};}
function clinicalMilestoneIds(){
 // Stable IDs are based on the original, unchanged reference order, not item text.
 var lengths={'0-6m':[5,5,4,3,2],'6-12m':[5,5,4,4,3],'1-1.5y':[4,4,4,3,3],'1.5-2y':[4,4,4,3,4],'2-2.5y':[4,4,4,4,4],'2.5-3y':[4,4,5,4,4],'3-4y':[4,5,4,4,4],'4-5y':[4,5,4,4,4],'5-6y':[4,5,4,4,4],'6y+':[4,4,4,4,4]},ids=[];
 Object.keys(lengths).forEach(function(g){['gross','fine','cognitive','social','selfcare'].forEach(function(k,j){for(var i=0;i<lengths[g][j];i++)ids.push(g+':'+k+':'+i);});});return ids;
}
function clinicalCommand(q){
 if(!clinicalAvailable())fail('請先啟用獨立測試後端',503);
 if(!q.command||typeof q.command.requestId!=='string')fail('缺少提交識別碼');
 var before=clinicalRead();
 function response(state){var r={state:state,revision:clinicalVersion(state)};if(q.command.op==='goal'){r.goals=read('goals');r.goalsRevision=revision(r.goals);}return r;}
 if(before.receipts.some(function(r){return r.id===q.command.requestId;}))return response(before);
 if(q.revision!==clinicalVersion(before))fail('其他裝置已更新備課資料，請同步後重試',409);
 var context=clinicalContext(),command=q.command,goalRequests=[];
 if(command.op==='goal'){
  var d=command.data||{},oldGoals=read('goals');assertIds(oldGoals);
  if(q.goalsRevision!==revision(oldGoals))fail('其他裝置已更新目標，請同步後重試',409);
  if(!/^[-a-zA-Z0-9]{1,80}$/.test(d.id||'')||!context.cases.some(function(c){return c.id===d.caseId;})||!String(d.goal||'').trim()||!['active','done'].includes(d.status)||!Number.isFinite(+d.progress)||+d.progress<0||+d.progress>100||(d.target&&!OT.parseDate(d.target)))fail('治療目標格式錯誤');
  var index=oldGoals.findIndex(function(g){return g[0]===d.id;}),oldGoal=index<0?null:oldGoals[index];
  if(oldGoal&&oldGoal[1]!==d.caseId)fail('目標個案不符');
  var goal=[d.id,d.caseId,oldGoal?oldGoal[2]:'',String(d.goal).trim(),String(d.target||''),String(+d.progress),d.status],goals=oldGoals.map(function(g){return g.slice();});
  if(index<0){goals.push(goal);context.goals.push({id:d.id});}else goals[index]=goal;
  goalRequests=rowWriteRequests('goals',safeRows(goals,7),oldGoals.length);
  command={op:'goalTags',requestId:command.requestId,data:{goalId:d.id,tagIds:d.tagIds||[]}};
 }
 var after;try{after=Clinical.apply(before,command,context);}catch(e){fail(e.message,400);}
 var requests=goalRequests.concat(clinicalWriteRequests(before,after));if(requests.length)atomicWrite(requests);return response(after);
}
function clinicalWriteRequests(before,after){
 var requests=[];Object.keys(Clinical.schema).forEach(function(k){if(JSON.stringify(before[k])===JSON.stringify(after[k]))return;var sh=clinicalSheet(k),fields=Clinical.schema[k],n=Math.max(before[k].length,after[k].length);if(!n)return;
 if(n+1>sh.getMaxRows())requests.push({appendDimension:{sheetId:sh.getSheetId(),dimension:'ROWS',length:n+1-sh.getMaxRows()}});
 requests.push({updateCells:{range:{sheetId:sh.getSheetId(),startRowIndex:1,endRowIndex:n+1,startColumnIndex:0,endColumnIndex:fields.length},rows:after[k].map(function(r){return cells(fields.map(function(f){return r[f]==null?'':r[f];}));}),fields:'userEnteredValue'}});
 });return requests;
}
function clinicalCommit(before,after){var requests=clinicalWriteRequests(before,after);if(requests.length)atomicWrite(requests);}
function setupPhase2Test(){
 if(props().getProperty('OT_ENVIRONMENT')!=='test')fail('此初始化僅供獨立測試試算表，請設定 OT_ENVIRONMENT=test');
 assertWritable();if(clinicalAvailable())return;
 // Fail closed on name collisions. Never overwrite a pre-existing table.
 var ss=SpreadsheetApp.openById(props().getProperty('OT_SHEET_ID'));
 Object.keys(Clinical.schema).forEach(function(k){var name='P2_'+k,sh=ss.getSheetByName(name);if(sh){var head=sh.getRange(1,1,1,Clinical.schema[k].length).getValues()[0];if(JSON.stringify(head)!==JSON.stringify(Clinical.schema[k]))fail('既有第二階段表頭不符，停止初始化');}else{sh=ss.insertSheet(name);sh.getRange(1,1,1,Clinical.schema[k].length).setValues([Clinical.schema[k]]);}});
 var before=clinicalRead(),seed=Clinical.seeded(new Date().toISOString());seed.tags.forEach(function(t){if(!before.tags.some(function(x){return x.id===t.id||x.name===t.name;}))before.tags.push(t);});
 var old=clinicalRead();clinicalCommit(old,before);props().setProperty('OT_PHASE2_READY','1');
}
