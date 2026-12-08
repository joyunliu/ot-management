const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');const crypto=require('node:crypto');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
function harness({cacheReads=false}={}){
 const rangeCache=new Map();
 const data=new Map([['OT_ALLOWED_EMAILS','["tester@example.invalid"]'],['OT_PROXY_SECRET','test-only-secret'],['OT_SHEET_ID','test'],['OT_BACKUP_READY','private-test-backup']]);
 const tables={個案:[['header'],['c1','測試甲']],預約:[['header']],目標:[['header']],紀錄:[['header']],評估:[['header']],里程碑:[['header']],設定:[['header'],['commissionRate','60']],初評報告:[['header']]};
 const Clinical=require('../shared/clinical.js');for(const [key,fields]of Object.entries(Clinical.schema))tables['P2_'+key]=[fields];
 const writes=[];const sheets={};let faultDate='',faultAfter=false,held=false,lockCalls=0;const mails=[];
 for(const [name,rows]of Object.entries(tables))sheets[name]={getSheetId:()=>Object.keys(tables).indexOf(name),getLastRow:()=>rows.length,getMaxRows:()=>10000,insertRowsAfter(){},getRange(start,col,count,width){return {getValues(){const key=[name,start,col,count,width].join(':');if(cacheReads&&rangeCache.has(key))return rangeCache.get(key).map(r=>r.slice());const result=Array.from({length:count},(_,i)=>Array.from({length:width},(_,j)=>rows[start+i-1]?.[col+j-1]??''));if(cacheReads)rangeCache.set(key,result.map(r=>r.slice()));return result;},setNumberFormat(){return this;},setValues(values){if(faultDate&&values.some(r=>r[2]===faultDate)&&!faultAfter)throw Error('injected');values.forEach((r,i)=>rows[start+i-1]=Array.from(r));if(faultDate&&values.some(r=>r[2]===faultDate)&&faultAfter)throw Error('after write');return this;},clearContent(){rows.splice(start-1,count);}};}};
 let now=Date.now();class Clock extends Date{static now(){return now;}}
 const c={Date:Clock,ScriptApp:{getOAuthToken:()=> 'isolated-token'},UrlFetchApp:{fetch(url,opts){
  const requests=JSON.parse(opts.payload).requests;writes.push(...requests);const snapshot=JSON.stringify(tables);
  let triggered=false;
  try{for(const request of requests){if(request.deleteDimension){const range=request.deleteDimension.range;if(range.dimension!=='ROWS')throw Error('unsupported dimension');tables[Object.keys(tables)[range.sheetId]].splice(range.startIndex,range.endIndex-range.startIndex);continue;}if(!request.updateCells)continue;const {range,rows}=request.updateCells;const table=tables[Object.keys(tables)[range.sheetId]];
   for(let i=range.startRowIndex;i<range.endRowIndex;i++){
    const row=rows[i-range.startRowIndex]?.values?.map(v=>v.userEnteredValue.stringValue??v.userEnteredValue.numberValue??'')||[];
    if(faultDate&&row[2]===faultDate){if(!faultAfter)throw Error('injected');triggered=true;}
    if(!table[i])table[i]=[];for(let j=range.startColumnIndex;j<range.endColumnIndex;j++)table[i][j]=row[j-range.startColumnIndex]??'';
   }
   while(table.length>1&&table.at(-1).every(v=>v===''))table.pop();
  }}catch(e){for(const [key,rows]of Object.entries(JSON.parse(snapshot)))tables[key].splice(0,tables[key].length,...rows);return {getResponseCode:()=>503};}
  if(triggered)throw Error('lost response after atomic commit');return {getResponseCode:()=>200};
 }},PropertiesService:{getScriptProperties:()=>({getProperty:k=>data.get(k)||null,setProperty:(k,v)=>data.set(k,v),deleteProperty:k=>data.delete(k),getProperties:()=>Object.fromEntries(data)})},Utilities:{DigestAlgorithm:{SHA_256:1},computeDigest:(_,s)=>[...crypto.createHash('sha256').update(s).digest()],formatDate:(d,tz,fmt)=>{const date=new Intl.DateTimeFormat('sv-SE',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'}).format(d);return fmt.includes('HH:mm')?date+'T'+new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',minute:'2-digit',hour12:false}).format(d):date;},getUuid:()=>crypto.randomUUID()},SpreadsheetApp:{openById:()=>({getId:()=>data.get('OT_SHEET_ID'),getSheetByName:n=>sheets[n]}),flush(){}},MailApp:{sendEmail:m=>mails.push(m)},LockService:{getScriptLock:()=>({tryLock(){lockCalls++;if(held)return false;held=true;return true;},hasLock:()=>held,releaseLock(){held=false;}})},ContentService:{MimeType:{JSON:1},createTextOutput:content=>({setMimeType:()=>content})}};
 vm.createContext(c);vm.runInContext(fs.readFileSync('shared/domain.js','utf8'),c);vm.runInContext(fs.readFileSync('backend/Code.gs','utf8'),c);vm.runInContext(fs.readFileSync('shared/clinical.js','utf8'),c);vm.runInContext(fs.readFileSync('backend/Clinical.gs','utf8'),c);
 const post=q=>{rangeCache.clear();return JSON.parse(c.doPost({postData:{contents:JSON.stringify({secret:'test-only-secret',...q})}}));};
 const send=code=>post({action:'sendCode',email:'tester@example.invalid',code,codeHash:hash('tester@example.invalid:'+code)});
 const verify=code=>post({action:'verifyCode',email:'tester@example.invalid',codeHash:hash('tester@example.invalid:'+code),sessionHash:'a'.repeat(64)});
 const login=()=>{send('123456');return verify('123456');};
 const auth=q=>post({...q,sessionHash:'a'.repeat(64)});
 const enableClinical=()=>{data.set('OT_PHASE2_READY','1');const s=Clinical.seeded(new Date().toISOString());tables.P2_tags.push(...s.tags.map(r=>Clinical.schema.tags.map(f=>r[f])));};
 return {data,tables,c,post,send,verify,login,auth,mails,writes,enableClinical,advance:ms=>now+=ms,fault:(date,after=false)=>{faultDate=date;faultAfter=after;},lockCalls:()=>lockCalls};
}
module.exports={harness};
