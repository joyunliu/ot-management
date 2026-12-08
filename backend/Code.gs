/* Deploy with shared/domain.js as a second Apps Script file named Domain.gs.
 * Script properties: OT_PROXY_SECRET, OT_SHEET_ID, OT_ALLOWED_EMAILS (JSON array).
 * Never deploy these values in Git or the browser. Execute as owner; web app access
 * can be anonymous only because EVERY request is authenticated by the proxy secret.
 */
var TABLES={cases:['個案',14],appts:['預約',13],goals:['目標',7],notes:['紀錄',11],assessments:['評估',9],milestones:['里程碑',10],settings:['設定',2],initialAssessments:['初評報告',3]};
function props(){return PropertiesService.getScriptProperties();}
function fail(message,status){var e=new Error(message);e.status=status||400;throw e;}
function digest(value){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value).map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');}
function same(a,b){a=String(a||'');b=String(b||'');var v=a.length^b.length;for(var i=0;i<Math.max(a.length,b.length);i++)v|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return v===0;}
function allowedEmail(email){var emails=JSON.parse(props().getProperty('OT_ALLOWED_EMAILS')||'[]');return emails.map(function(e){return e.toLowerCase().trim();}).indexOf(email)>=0;}
function getJSON(key){var value=props().getProperty(key);return value?JSON.parse(value):null;}
function putJSON(key,value){props().setProperty(key,JSON.stringify(value));}
function throttle(key,limit,windowMs){var n=Date.now(),b=getJSON(key)||{start:n,count:0};if(n-b.start>=windowMs)b={start:n,count:0};if(b.count>=limit)fail('操作太頻繁，請稍後重試',429);b.count++;putJSON(key,b);}
function sheet(key,spreadsheet){if(!TABLES[key])fail('資料表不存在');var s=(spreadsheet||SpreadsheetApp.openById(props().getProperty('OT_SHEET_ID'))).getSheetByName(TABLES[key][0]);if(!s)fail('既有資料表不存在，請先檢查設定',503);return s;}
function read(key,spreadsheet){var s=sheet(key,spreadsheet),n=s.getLastRow();if(n<2)return [];return s.getRange(2,1,n-1,TABLES[key][1]).getValues().map(function(row){return row.map(function(v){return v instanceof Date?Utilities.formatDate(v,'Asia/Taipei','yyyy-MM-dd'):String(v);});});}
function revision(rows){return digest(JSON.stringify(rows));}
function assertIds(rows){var seen={};rows.forEach(function(r){if(!r[0]||seen[r[0]])fail('資料存在空白或重複 ID，已停止寫入；請先檢查原始資料',409);seen[r[0]]=true;});}
function assertWritable(){if(!props().getProperty('OT_BACKUP_READY'))fail('正式資料尚未完成備份，已停止寫入',503);}
function safeRows(rows,width){if(!Array.isArray(rows)||rows.length>20000)fail('資料格式錯誤');return rows.map(function(row){if(!Array.isArray(row)||row.length!==width)fail('欄位數量不符');return row.map(function(v){if(!['string','number','boolean'].includes(typeof v)&&v!==null)fail('欄位格式錯誤');var text=v==null?'':String(v);if(text.length>45000)fail('欄位過長');return text;});});}
function cells(row){return {values:row.map(function(v){return {userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:String(v==null?'':v)}};})};}
function atomicWrite(requests,spreadsheetId){
 var response=UrlFetchApp.fetch('https://sheets.googleapis.com/v4/spreadsheets/'+(spreadsheetId||props().getProperty('OT_SHEET_ID'))+':batchUpdate',{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},payload:JSON.stringify({requests:requests}),muteHttpExceptions:true});
 if(response.getResponseCode()!==200)fail('資料寫入失敗，請同步後重試',503);
}
function rowWriteRequests(key,rows,oldLength,spreadsheet){
 var s=sheet(key,spreadsheet),w=TABLES[key][1],n=Math.max(rows.length,oldLength),requests=[];
 if(!n)return requests;
 if(n+1>s.getMaxRows())requests.push({appendDimension:{sheetId:s.getSheetId(),dimension:'ROWS',length:n+1-s.getMaxRows()}});
 requests.push({updateCells:{range:{sheetId:s.getSheetId(),startRowIndex:1,endRowIndex:n+1,startColumnIndex:0,endColumnIndex:w},rows:rows.map(cells),fields:'userEnteredValue'}});
 return requests;
}
function singleRecordWriteRequests(key,row,index,spreadsheet){
 var sh=sheet(key,spreadsheet),width=TABLES[key][1],requests=[];
 if(index+2>sh.getMaxRows())requests.push({appendDimension:{sheetId:sh.getSheetId(),dimension:'ROWS',length:index+2-sh.getMaxRows()}});
 requests.push({updateCells:{range:{sheetId:sh.getSheetId(),startRowIndex:index+1,endRowIndex:index+2,startColumnIndex:0,endColumnIndex:width},rows:safeRows([row],width).map(cells),fields:'userEnteredValue'}});return requests;
}
function writeRows(key,rows,oldLength){var requests=rowWriteRequests(key,rows,oldLength);if(requests.length)atomicWrite(requests);return revision(rows);}
function requireSession(q){if(!/^[a-f0-9]{64}$/.test(q.sessionHash||''))fail('請先登入',401);var session=getJSON('session:'+q.sessionHash);if(!session||!allowedEmail(session.email))fail('登入已失效，請重新登入',401);return session;}
function doPost(e){var result,lock=LockService.getScriptLock();try{
 var q=JSON.parse(e.postData.contents),secret=props().getProperty('OT_PROXY_SECRET');
 if(!secret||!same(digest(q.secret||''),digest(secret)))fail('拒絕存取',403);
 if(!lock.tryLock(20000))fail('服務忙碌，請重試',503);
 result=dispatch(q);
 }catch(err){result={error:err.status?err.message:'後端服務暫時無法使用',status:err.status||500};}finally{if(lock.hasLock())lock.releaseLock();}
 return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}
function dispatch(q){
 var n=Date.now();
 if(q.action==='sendCode'){
  throttle('limit:mail',30,3600000);
  if(!allowedEmail(q.email))return {ok:true};
  var key='otp:'+digest(q.email),old=getJSON(key);
  if(old&&n-old.sent<60000)fail('請稍候 60 秒再寄送',429);
  throttle('limit:mail:'+digest(q.email),5,3600000);
  // Invalidate first, even if mail delivery fails.
  props().deleteProperty(key);
  if(!/^\d{6}$/.test(q.code)||digest(q.email+':'+q.code)!==q.codeHash)fail('驗證碼格式錯誤');
  try{MailApp.sendEmail({to:q.email,subject:'OT 個案管理登入驗證碼',body:'你的登入驗證碼：'+q.code+'\n有效期限 5 分鐘。如非本人操作，請忽略此信。'});}catch(e){fail('暫時無法寄送驗證碼，請稍後重試',503);}
  putJSON(key,{hash:q.codeHash,sent:n,expires:n+300000,attempts:0});return {ok:true};
 }
 if(q.action==='verifyCode'){
  throttle('limit:verify',100,600000);
  var key='otp:'+digest(q.email),otp=getJSON(key);
  if(!allowedEmail(q.email)||!otp||otp.expires<=n||otp.attempts>=5)fail('驗證碼錯誤或已失效',401);
  otp.attempts++;putJSON(key,otp);
  if(!same(otp.hash,q.codeHash))fail('驗證碼錯誤或已失效',401);
  props().deleteProperty(key);
  if(!/^[a-f0-9]{64}$/.test(q.sessionHash||''))fail('憑證格式錯誤');
  var all=props().getProperties(),count=Object.keys(all).filter(function(k){return k.indexOf('session:')===0&&JSON.parse(all[k]).email===q.email;}).length;
  if(count>=20)fail('登入裝置已達上限，請先從已登入裝置撤銷舊裝置',409);
  putJSON('session:'+q.sessionHash,{email:q.email,created:n,id:Utilities.getUuid()});return {ok:true};
 }
 var user=requireSession(q);
 if(q.action==='session')return {ok:true};
 if(q.action==='logout'){props().deleteProperty('session:'+q.sessionHash);return {ok:true};}
 if(q.action==='sessions'){var all=props().getProperties();return {sessions:Object.keys(all).filter(function(k){return k.indexOf('session:')===0;}).map(function(k){var s=JSON.parse(all[k]);return s.email===user.email?{id:s.id,created:s.created,current:k==='session:'+q.sessionHash}:null;}).filter(Boolean)};}
 if(q.action==='revoke'){var all=props().getProperties();Object.keys(all).forEach(function(k){if(k.indexOf('session:')!==0)return;var s=JSON.parse(all[k]);if(s.email===user.email&&s.id===q.id)props().deleteProperty(k);});return {ok:true};}
 if(q.action==='load'){var tables={},versions={};Object.keys(TABLES).forEach(function(k){tables[k]=read(k);versions[k]=revision(tables[k]);});var clinical=typeof clinicalAvailable==='function'&&clinicalAvailable()?clinicalRead():null;return {tables:tables,versions:versions,clinical:clinical,clinicalRevision:clinical?clinicalVersion(clinical):null};}
 assertWritable();
 if(q.action==='clinical')return clinicalCommand(q);
 if(q.action==='setAppointmentStatus')return setAppointmentStatus(q);
 if(q.action==='save'){
  if(!TABLES[q.table])fail('不支援的資料表');
  // Appointment creation is only supported through the locked batch endpoint.
  var old=read(q.table);if(q.revision!==revision(old))fail('其他裝置已更新資料，請先同步後再修改',409);
  var rows=safeRows(q.rows,TABLES[q.table][1]);
  if(q.table==='cases'&&typeof clinicalAvailable==='function'&&clinicalAvailable()){var clinicalData=clinicalRead();['caseTags','assignments','executions','documents','assessments'].forEach(function(k){if(clinicalData[k].some(function(r){return !rows.some(function(c){return c[0]===r.caseId;});}))fail('此個案具有第二階段資料，請改用暫停狀態以保留歷史',409);});}
  if(q.table==='goals'&&typeof clinicalAvailable==='function'&&clinicalAvailable()){var goalLinks=clinicalRead().goalTags;if(goalLinks.some(function(r){return !rows.some(function(g){return g[0]===r.goalId;});}))fail('目標已關聯能力標籤，請改為已達成以保留歷史',409);}
  if(q.table!=='settings'){assertIds(old);assertIds(rows);}
  if(q.table==='appts'){
   var retained=legacyDeletionRows(old,rows);if(retained)return deleteAppointmentRows(old,retained);
   var patches=legacyStatusPatches(old,rows);
   if(patches&&patches.length){writeStatusPatches(patches);patches.forEach(function(p){old[p.index][7]=p.status;});return {revision:revision(old)};}
   var existing={};old.forEach(function(r){existing[r[0]]=r;});
   rows.forEach(function(r){
    if(!existing[r[0]])fail('請使用新增預約功能');
    var a=rowAppt(r),before=rowAppt(existing[r[0]]);validateAppt(a);
    var changed=['caseId','date','time','duration','type'].some(function(k){return a[k]!==before[k];});
    if(changed&&q.allowConflicts!==true&&rows.some(function(other){var b=rowAppt(other);return b.id!==a.id&&OT.overlaps(a,b)&&!OT.groupCompatible(a,b);}))fail('時間重疊，請確認後勾選仍要儲存',409);
   });
   for(var i=0;i<rows.length;i++)for(var j=i+1;j<rows.length;j++){
    if(OT.isDuplicate(rowAppt(rows[i]),rowAppt(rows[j])))fail('修改會產生重複預約',409);
   }
  }
  if(q.table==='appts'&&typeof clinicalAvailable==='function'&&clinicalAvailable()){
   var pbefore=clinicalRead(),pafter=JSON.parse(JSON.stringify(pbefore));Clinical.reconcile(pafter,rows.map(rowAppt));
   var pendingWrites=rowWriteRequests(q.table,rows,old.length).concat(clinicalWriteRequests(pbefore,pafter));
   if(pendingWrites.length)atomicWrite(pendingWrites);return {revision:revision(rows),clinical:pafter,clinicalRevision:clinicalVersion(pafter)};
  }
  return {revision:writeRows(q.table,rows,old.length)};
 }
 if(q.action==='batchAppointments')return batchAppointments(q);
 if(q.action==='backupNote'){
  // Backup target is deliberately provisioned manually before enabling writes.
  var s=SpreadsheetApp.openById(props().getProperty('OT_SHEET_ID')).getSheetByName('刪除備份');if(!s)fail('請先建立刪除備份工作表',503);
  s.appendRow([new Date().toISOString(),'治療紀錄',String(q.note.id),String(q.note.caseId),'',String(q.note.date),'','','','','',JSON.stringify(q.note)]);return {ok:true};
 }
 fail('不支援的操作');
}
// Status transitions touch H only. Historical fields and unrelated rows remain intact.
function writeStatusPatches(patches,spreadsheet){
 var sh=sheet('appts',spreadsheet);atomicWrite(patches.map(function(p){return {updateCells:{range:{sheetId:sh.getSheetId(),startRowIndex:p.index+1,endRowIndex:p.index+2,startColumnIndex:7,endColumnIndex:8},rows:[cells([p.status])],fields:'userEnteredValue'}};}),spreadsheet&&spreadsheet.getId());
}
function setAppointmentStatus(q,spreadsheet){
 if(typeof q.id!=='string'||!q.id||!['upcoming','done'].includes(q.status))fail('預約狀態格式錯誤');
 var rows=spreadsheet?releaseFreshRows(spreadsheet,{appts:TABLES.appts}).appts.map(function(r){return r.map(String);}):read('appts');assertIds(rows);var beforeRevision=revision(rows);
 var index=rows.findIndex(function(r){return r[0]===q.id;});if(index<0)fail('預約不存在',404);
 // An explicit status assignment overwrites this ID's status under the lock.
 // Unrelated table changes must not require the user to synchronize first.
 if(rows[index][7]!==q.status)writeStatusPatches([{index:index,status:q.status}],spreadsheet);
 // SpreadsheetApp may cache the pre-write read after a Sheets REST transaction.
 // Compute the committed snapshot rather than reading that stale range again.
 rows[index][7]=q.status;var committedRevision=revision(rows);
 return {id:q.id,status:q.status,appts:rows,apptsRevision:committedRevision,
  // Old clients ignore appts: do not grant a newer bulk-save revision to a stale snapshot.
  revision:q.revision===beforeRevision?committedRevision:q.revision};
}
// Compatibility for the currently deployed client: recognize its load/save defaults,
// then update only explicit status differences, without rewriting normalized values.
function legacyStatusPatches(old,rows){
 if(old.length!==rows.length)return null;var patches=[];
 for(var i=0;i<old.length;i++){
  var r=old[i],n=rows[i];if(n[0]!==r[0])return null;
  var expected=[r[0],r[1],r[2]||'',r[3]||'',+r[4]||50,+r[5]||0,r[6]||'',r[7]||'upcoming',r[8]||'individual',+r[9]||1,r[10]||'weekday',r[11]||'once',r[12]||''];
  for(var j=0;j<13;j++){if(j!==7&&n[j]!==String(expected[j])&&n[j]!==r[j])return null;}
  if(n[7]!==expected[7]){if(!['upcoming','done'].includes(expected[7])||!['upcoming','done'].includes(n[7]))fail('預約狀態格式錯誤');patches.push({index:i,status:n[7]});}
 }
 return patches;
}
// Recognize a pure deletion despite the old client's load/save defaults.
// Use original records for the response; never rewrite untouched cells.
function legacyDeletionRows(old,rows){
 if(rows.length>=old.length)return null;
 var byId={},keep={};old.forEach(function(r){byId[r[0]]=r;});
 for(var i=0;i<rows.length;i++){
  var n=rows[i],before=byId[n[0]];if(!before)return null;
  var changes=legacyStatusPatches([before],[n]);if(!changes||changes.length)return null;
  keep[n[0]]=true;
 }
 var retained=old.filter(function(r){return keep[r[0]];});
 if(retained.some(function(r,i){return r[0]!==rows[i][0];}))return null;
 return retained;
}
function deleteAppointmentRows(old,retained,spreadsheet){
 var keep={};retained.forEach(function(r){keep[r[0]]=true;});
 var sh=sheet('appts',spreadsheet),requests=[];
 // Descending physical row indices prevent earlier deletions shifting later targets.
 for(var i=old.length-1;i>=0;i--)if(!keep[old[i][0]])requests.push({deleteDimension:{range:{sheetId:sh.getSheetId(),dimension:'ROWS',startIndex:i+1,endIndex:i+2}}});
 var result={revision:revision(retained)};
 if(typeof clinicalAvailable==='function'&&clinicalAvailable()){
  var before=clinicalRead(spreadsheet),after=JSON.parse(JSON.stringify(before));Clinical.reconcile(after,retained.map(rowAppt));
  requests=requests.concat(clinicalWriteRequests(before,after,spreadsheet));
  result.clinical=after;result.clinicalRevision=clinicalVersion(after);
 }
 if(requests.length)atomicWrite(requests,spreadsheet&&spreadsheet.getId());
 return result;
}
function rowAppt(r){return {id:r[0],caseId:r[1],date:r[2],time:r[3],duration:+r[4],fee:+r[5],note:r[6],status:r[7],type:r[8],groupSize:+r[9],timeSlot:r[10]};}
function validateAppt(a){if(!OT.parseDate(a.date)||!Number.isFinite(OT.minutes(a.time))||!Number.isFinite(a.duration)||a.duration<=0||a.duration>1440||OT.minutes(a.time)+a.duration>1440||!Number.isFinite(a.fee)||a.fee<0||!['individual','group','assess_init','assess_follow'].includes(a.type)||!['upcoming','done'].includes(a.status))fail('預約資料格式錯誤');}
function batchAppointments(q){
 if(!Array.isArray(q.dates)||q.dates.length<1||q.dates.length>366||!/^[-a-zA-Z0-9]{16,80}$/.test(q.requestId||''))fail('批次資料格式錯誤');
 var old=read('appts');assertIds(old);var existing=old.map(rowAppt),cases=read('cases');
 var a=OT.copyFixed(q.appointment||{});a.status='upcoming';a.note=String(q.appointment.note||'').slice(0,45000);a.duration=+a.duration;a.fee=+a.fee;a.groupSize=+a.groupSize||1;
 if(!cases.some(function(c){return c[0]===a.caseId;}))fail('個案不存在');
 var result={created:[],skipped:[],failed:[],conflicts:[]};
 Array.from(new Set(q.dates)).sort().forEach(function(date){
  var next=Object.assign({},a,{date:date});
  try{validateAppt(next);}catch(e){result.failed.push({date:date,reason:'日期或預約格式錯誤'});return;}
  if(existing.some(function(b){return OT.isDuplicate(next,b);})){result.skipped.push(date);return;}
  var conflicts=existing.filter(function(b){return OT.overlaps(next,b)&&!OT.groupCompatible(next,b);});
  if(conflicts.length&&q.allowConflicts!==true){result.conflicts.push(date);result.failed.push({date:date,reason:'時間重疊，請確認後重試'});return;}
  next.id=Utilities.getUuid();
  var row=[next.id,next.caseId,date,next.time,next.duration,next.fee,next.note,'upcoming',next.type,next.groupSize,next.timeSlot||'day','once',''];
  existing.push(next);result.created.push({id:next.id,date:date,row:row});
 });
 if(result.created.length){
  var s=sheet('appts'),cs=sheet('cases'),start=s.getLastRow(),caseIndex=cases.findIndex(function(c){return c[0]===a.caseId;}),requests=[];
  if(start+result.created.length>s.getMaxRows())requests.push({appendDimension:{sheetId:s.getSheetId(),dimension:'ROWS',length:start+result.created.length-s.getMaxRows()}});
  requests.push({updateCells:{range:{sheetId:s.getSheetId(),startRowIndex:start,endRowIndex:start+result.created.length,startColumnIndex:0,endColumnIndex:13},rows:result.created.map(function(x){return cells(x.row);}),fields:'userEnteredValue'}});
  // The legacy cumulative counter and new appointments commit together.
  requests.push({updateCells:{range:{sheetId:cs.getSheetId(),startRowIndex:caseIndex+1,endRowIndex:caseIndex+2,startColumnIndex:8,endColumnIndex:9},rows:[cells([(+cases[caseIndex][8]||0)+result.created.length])],fields:'userEnteredValue'}});
  try{atomicWrite(requests);}catch(e){
   // The response may have been lost after an atomic commit. Verify IDs before retry.
   var persisted=read('appts').map(rowAppt);
   result.created=result.created.filter(function(x){if(persisted.some(function(b){return b.id===x.id;}))return true;result.failed.push({date:x.date,reason:'寫入失敗，可安全重試'});return false;});
  }
  result.created=result.created.map(function(x){return {id:x.id,date:x.date};});
 }

 return result;
}
// Execute manually as the owner before enabling this backend. No source data changes.
function backupAndEnableWrites(){
 var folder=DriveApp.createFolder('OT-private-backup-'+Utilities.formatDate(new Date(),'Asia/Taipei','yyyyMMdd-HHmmss'));
 var copy=DriveApp.getFileById(props().getProperty('OT_SHEET_ID')).makeCopy('OT-before-update',folder);
 props().setProperty('OT_BACKUP_READY',copy.getId());
}
