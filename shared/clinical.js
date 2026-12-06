/* Shared, deterministic clinical workflow. No AI calls or clinical inference. */
(function(root){
'use strict';
const categories={
 '認知與執行功能':['注意力','注意力持續度','工作記憶','抑制控制','衝動控制','認知彈性','問題解決','計畫組織','多步驟指令','任務啟動','任務完成','自我監控'],
 '粗大動作':['平衡能力','動作協調','動作計畫','核心穩定','肌力','肌耐力','姿勢控制'],
 '精細動作':['手眼協調','雙側協調','手部操作','手指靈活度','手部肌力','力道控制','手腕穩定','工具操作','書寫準備','書寫能力'],
 '感覺處理':['感覺調節','觸覺處理','前庭覺','本體覺','身體覺察','感覺辨識'],
 '視知覺與學習':['視覺搜尋','視覺辨識','視覺記憶','視覺區辨','空間概念','圖形背景辨識','視覺動作整合','順序概念'],
 '社交互動':['輪流等待','合作','主動表達','求助能力','人際互動','社交理解','話題延續','觀察他人','身體界線'],
 '情緒與行為':['情緒辨識','情緒表達','情緒調節','挫折忍受','遵守規範','行為調節','自我覺察'],
 '日常生活功能':['生活自理','用餐','穿脫衣物','盥洗','如廁','生活常規','物品整理']};
const schema={
 tags:['id','name','category','status','createdAt','updatedAt'],
 activities:['id','title','description','ageMinMonths','ageMaxMonths','materials','difficultyAdjustment','guidance','referenceUrl','resourceUrl','imageUrl','notes','status','createdAt','updatedAt','libraryScope'],
 activityTags:['id','activityId','tagId'],caseTags:['id','caseId','tagId','createdAt'],goalTags:['id','goalId','tagId'],
 assignments:['id','caseId','activityId','appointmentId','status','plannedDate','nextAppointmentPending','individualGoal','individualDifficulty','individualGuidance','individualNotes','createdAt','updatedAt','sortOrder'],
 executions:['id','assignmentId','caseId','activityId','appointmentId','executedDate','activitySnapshot','individualGoal','individualDifficulty','individualGuidance','individualNotes','createdAt'],
 documents:['id','caseId','name','url','type','isPrimary','notes','createdAt','updatedAt'],
 assessments:['id','caseId','milestoneId','status','date','notes','tagId','createdAt'],
 preparations:['id','date','material','ready'],deferrals:['id','assignmentId','fromAppointmentId','toAppointmentId','createdAt'],receipts:['id','createdAt']};
function empty(){return Object.fromEntries(Object.keys(schema).map(k=>[k,[]]));}
function seeded(now){const s=empty();Object.entries(categories).forEach(([category,names],ci)=>names.forEach((name,i)=>s.tags.push({id:'ability-'+ci+'-'+i,name,category,status:'active',createdAt:now,updatedAt:now})));return s;}
function check(ok,msg){if(!ok)throw Error(msg);}
function text(v){return String(v==null?'':v).trim();}
function normalized(v){return text(v).normalize('NFKC').toLocaleLowerCase();}
function https(v){if(!v)return '';let u;try{u=new URL(v);}catch(e){throw Error('請輸入完整 HTTPS 網址');}check(u.protocol==='https:'&&!u.username&&!u.password,'僅接受無帳密的 HTTPS 網址');return u.href;}
// Apps Script has no WHATWG URL; syntax still forbids credentials, whitespace and non-HTTPS schemes.
function safeUrl(v){v=text(v);if(!v)return '';check(/^https:\/\/[^\s/@?#]+(?::\d+)?(?:[/?#][^\s]*)?$/i.test(v),'僅接受無帳密的 HTTPS 網址');return v;}
function nextAppointment(appts,caseId,today,after){return appts.filter(a=>a.caseId===caseId&&a.status==='upcoming'&&(a.date+'T'+a.time)>=(today.length===10?today+'T00:00':today)&&(!after||(a.date+'T'+a.time)>(after.date+'T'+after.time))).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))[0]||null;}
function tagsFor(s,key,id){return s[key==='case'?'caseTags':'activityTags'].filter(r=>r[key==='case'?'caseId':'activityId']===id).map(r=>r.tagId);}
function recommend(s,caseId){const ids=tagsFor(s,'case',caseId);return s.activities.filter(a=>a.status==='active'&&a.libraryScope!=='case').map(a=>({activity:a,matches:tagsFor(s,'activity',a.id).filter(t=>ids.includes(t))})).filter(x=>x.matches.length).sort((a,b)=>b.matches.length-a.matches.length||b.activity.createdAt.localeCompare(a.activity.createdAt));}
function reconcile(s,appts){s.assignments.forEach(a=>{if(a.status!=='scheduled')return;const p=appts.find(p=>p.id===a.appointmentId&&p.caseId===a.caseId&&['upcoming','done'].includes(p.status));if(p)a.plannedDate=p.date;else{a.appointmentId='';a.plannedDate='';a.status='pending';a.nextAppointmentPending=true;}});}
function apply(state,command,ctx){
 const s=JSON.parse(JSON.stringify(state));const {op,data:d={},requestId}=command;const now=ctx.now,uid=ctx.uid;
 check(/^[-\w]{16,80}$/.test(requestId||''),'缺少有效的提交識別碼');
 if(s.receipts.some(r=>r.id===requestId))return s;
 function get(key,id){const x=s[key].find(r=>r.id===id);check(x,'資料不存在，請同步');return x;}
 function requireCase(id){check(ctx.cases.some(c=>c.id===id),'個案不存在');}
 function tagIds(ids,retained=[]){check(Array.isArray(ids),'標籤格式錯誤');const unique=[...new Set(ids)];unique.forEach(id=>check(get('tags',id).status==='active'||retained.includes(id),'標籤已封存'));return unique;}
 function relation(key,field,id,ids){s[key]=s[key].filter(r=>r[field]!==id);ids.forEach(tagId=>{const r={id:uid(),[field]:id,tagId};if(schema[key].includes('createdAt'))r.createdAt=now;s[key].push(r);});}
 function assign(activityId,caseId,mode,appointmentId,repeat){
  requireCase(caseId);check(get('activities',activityId).status==='active','活動已封存');
  let p=null;if(appointmentId){p=ctx.appts.find(a=>a.id===appointmentId&&a.caseId===caseId&&['upcoming','done'].includes(a.status));check(p,'請選擇此個案的有效預約');}
  else if(mode==='next')p=nextAppointment(ctx.appts,caseId,ctx.today);
  const duplicate=s.assignments.find(a=>a.caseId===caseId&&a.activityId===activityId&&['pending','scheduled'].includes(a.status)&&a.appointmentId===(p?p.id:''));
  if(duplicate)return duplicate;
  const row={id:uid(),caseId,activityId,appointmentId:p?p.id:'',status:p?'scheduled':'pending',plannedDate:p?p.date:'',nextAppointmentPending:mode==='next'&&!p,individualGoal:'',individualDifficulty:'',individualGuidance:'',individualNotes:'',createdAt:now,updatedAt:now,sortOrder:s.assignments.length};s.assignments.push(row);return row;
 }
 reconcile(s,ctx.appts);
 if(op==='tag'){
  const name=text(d.name),category=text(d.category);check(name&&category,'請填寫標籤名稱與分類');check(!s.tags.some(t=>t.id!==d.id&&normalized(t.name)===normalized(name)),'已有相同名稱的標籤（含封存）');
  const item=d.id?get('tags',d.id):{id:uid(),createdAt:now};Object.assign(item,{name,category,status:d.status==='archived'?'archived':'active',updatedAt:now});if(!d.id)s.tags.push(item);
 }else if(op==='directions'){requireCase(d.caseId);relation('caseTags','caseId',d.caseId,tagIds(d.tagIds,tagsFor(s,'case',d.caseId)));
 }else if(op==='goalTags'){check(ctx.goals.some(g=>g.id===d.goalId),'目標不存在');relation('goalTags','goalId',d.goalId,tagIds(d.tagIds,s.goalTags.filter(r=>r.goalId===d.goalId).map(r=>r.tagId)));
 }else if(op==='caseActivity'){
  requireCase(d.caseId);
  check(Array.isArray(d.destinations)&&d.destinations.length,'請選擇儲存位置');
  check(d.destinations.every(x=>['suitable','pending','next'].includes(x)),'儲存位置錯誤');
  let activity;
  if(d.activityId){activity=get('activities',d.activityId);check(activity.libraryScope!=='case','請選擇共用活動');}
  else {
   const nested=apply(s,{op:'activity',requestId:requestId,data:{...d,caseIds:[]}},ctx);
   Object.assign(s,nested);s.receipts=s.receipts.filter(r=>r.id!==requestId);
   activity=s.activities.at(-1);activity.libraryScope=d.share?'shared':'case';
  }
  d.destinations.forEach(mode=>{
   let row;
   if(mode==='suitable'){
    row=s.assignments.find(a=>a.caseId===d.caseId&&a.activityId===activity.id&&a.status==='suitable');
    if(!row){row={id:uid(),caseId:d.caseId,activityId:activity.id,status:'suitable',appointmentId:'',nextAppointmentPending:false,createdAt:now,updatedAt:now,sortOrder:s.assignments.length};s.assignments.push(row);}
   }else row=assign(activity.id,d.caseId,mode,mode==='next'?d.appointmentId:'',false);
   if(d.individualNotes!==undefined)row.individualNotes=text(d.individualNotes);
  });
 }else if(op==='publishActivity'){
  const a=get('activities',d.activityId);check(s.assignments.some(r=>r.activityId===a.id&&r.caseId===d.caseId),'個案活動關聯不存在');
  if(d.targetId){
   const target=get('activities',d.targetId);check(target.libraryScope!=='case'&&target.id!==a.id,'請選擇共用活動');
   s.assignments.filter(r=>r.caseId===d.caseId&&r.activityId===a.id).forEach(r=>{
    check(!s.assignments.some(x=>x.id!==r.id&&x.caseId===r.caseId&&x.activityId===target.id&&x.status===r.status&&x.appointmentId===r.appointmentId),'既有活動已在相同清單，請先移除重複關聯');
    r.activityId=target.id;
   });
  }else a.libraryScope='shared';
 }else if(op==='editCaseActivity'){
  const row=get('assignments',d.id),activity=get('activities',row.activityId);
  check(text(d.title),'請填寫活動名稱');
  activity.title=text(d.title);activity.description=text(d.description);activity.updatedAt=now;
  relation('activityTags','activityId',activity.id,tagIds(d.tagIds||[],tagsFor(s,'activity',activity.id)));
  s.assignments.filter(r=>r.caseId===row.caseId&&r.activityId===row.activityId).forEach(r=>{r.individualNotes=text(d.individualNotes);r.updatedAt=now;});
 }else if(op==='copySuitable'){
  const source=get('assignments',d.id);check(source.status==='suitable','請選擇收藏活動');
  const existing=s.assignments.map(r=>r.id);
  const row=assign(source.activityId,source.caseId,d.mode,'',false);
  if(!existing.includes(row.id))['individualGoal','individualDifficulty','individualGuidance','individualNotes'].forEach(k=>row[k]=source[k]||'');
 }else if(op==='repeatActivity'){
  const source=get('assignments',d.id);
  const existing=s.assignments.map(r=>r.id);
  const row=assign(source.activityId,source.caseId,'pending','',false);
  if(!existing.includes(row.id))
   ['individualGoal','individualDifficulty','individualGuidance','individualNotes'].forEach(k=>row[k]=source[k]||'');
 }else if(op==='clearPlanned'){
  requireCase(d.caseId);check(d.appointmentId,'請指定預約');
  s.assignments.filter(a=>a.caseId===d.caseId&&a.appointmentId===d.appointmentId&&a.status==='scheduled').forEach(a=>a.status='cancelled');
 }else if(op==='activity'){
  check(text(d.title),'請填寫活動名稱');const item=d.id?get('activities',d.id):{id:uid(),createdAt:now};
  const changes={};['title','description','materials','difficultyAdjustment','guidance','notes'].forEach(k=>changes[k]=text(d[k]));
  ['referenceUrl','resourceUrl','imageUrl'].forEach(k=>changes[k]=safeUrl(d[k]));
  ['ageMinMonths','ageMaxMonths'].forEach(k=>{changes[k]=d[k]===''||d[k]==null?'':Number(d[k]);check(changes[k]===''||(Number.isInteger(changes[k])&&changes[k]>=0&&changes[k]<=1200),'年齡需為有效月齡');});
  check(changes.ageMinMonths===''||changes.ageMaxMonths===''||changes.ageMinMonths<=changes.ageMaxMonths,'年齡範圍錯誤');
  Object.assign(item,changes,{status:d.status==='archived'?'archived':'active',updatedAt:now});if(!d.id)s.activities.push(item);
  relation('activityTags','activityId',item.id,tagIds(d.tagIds||[],tagsFor(s,'activity',item.id)));
  check(Array.isArray(d.caseIds||[]),'個案格式錯誤');[...new Set(d.caseIds||[])].forEach(id=>assign(item.id,id,d.mode||'pending',d.appointmentId,false));
 }else if(op==='assign'){
  check(Array.isArray(d.caseIds)&&d.caseIds.length,'請選擇個案');[...new Set(d.caseIds)].forEach(id=>assign(d.activityId,id,d.mode,d.appointmentId,d.repeat===true));
 }else if(op==='assignment'){
  const a=get('assignments',d.id);check(['pending','scheduled','suitable'].includes(a.status),'歷史安排不可修改');
  ['individualGoal','individualDifficulty','individualGuidance','individualNotes'].forEach(k=>{if(d[k]!==undefined)a[k]=text(d[k]);});
  if(d.action==='schedule'||d.action==='defer'){
   const before=ctx.appts.find(p=>p.id===a.appointmentId),p=d.appointmentId?ctx.appts.find(p=>p.id===d.appointmentId&&p.caseId===a.caseId&&['upcoming','done'].includes(p.status)):nextAppointment(ctx.appts,a.caseId,ctx.today,d.action==='defer'?before:null);
   if(d.appointmentId)check(p,'請選擇有效預約');
   if(d.action==='defer')s.deferrals.push({id:uid(),assignmentId:a.id,fromAppointmentId:a.appointmentId,toAppointmentId:p?p.id:'',createdAt:now});
   check(!s.assignments.some(r=>r.id!==a.id&&r.caseId===a.caseId&&r.activityId===a.activityId&&r.status===(p?'scheduled':'pending')&&r.appointmentId===(p?p.id:'')),'此活動已在目標清單中');
   a.appointmentId=p?p.id:'';a.plannedDate=p?p.date:'';a.status=p?'scheduled':'pending';a.nextAppointmentPending=!p;
  }else if(d.action==='pending'){
   check(!s.assignments.some(r=>r.id!==a.id&&r.caseId===a.caseId&&r.activityId===a.activityId&&r.status==='pending'),'此活動已在待安排清單中');
   a.status='pending';a.appointmentId='';a.plannedDate='';a.nextAppointmentPending=false;
  }else if(d.action==='move'){
   const rows=s.assignments.filter(r=>r.caseId===a.caseId&&r.status===a.status&&r.appointmentId===a.appointmentId).sort((x,y)=>(Number(x.sortOrder)||0)-(Number(y.sortOrder)||0));
   rows.forEach((r,i)=>r.sortOrder=i);const i=rows.indexOf(a),j=i+(d.direction===-1?-1:1);
   if(rows[j]){a.sortOrder=j;rows[j].sortOrder=i;}
  }else if(d.action==='execute'){
   const activity=get('activities',a.activityId);a.status='executed';
   check(!d.executedDate||ctx.validDate(d.executedDate),'請選擇有效執行日期');
   s.executions.push({id:uid(),assignmentId:a.id,caseId:a.caseId,activityId:a.activityId,appointmentId:a.appointmentId,executedDate:d.executedDate||ctx.today.slice(0,10),individualGoal:a.individualGoal,activitySnapshot:JSON.stringify({...activity,tagNames:tagsFor(s,'activity',activity.id).map(id=>get('tags',id).name)}),individualDifficulty:a.individualDifficulty,individualGuidance:a.individualGuidance,individualNotes:a.individualNotes,createdAt:now});
  }else if(d.action==='cancel'){a.status='cancelled';}
  a.updatedAt=now;
 }else if(op==='document'){
  requireCase(d.caseId);const item=d.id?get('documents',d.id):{id:uid(),caseId:d.caseId,createdAt:now};check(item.caseId===d.caseId,'文件個案不符');
  if(d.remove){s.documents=s.documents.filter(r=>r.id!==item.id);}else{
   check(text(d.name),'請填寫文件名稱');const url=safeUrl(d.url);check(url,'請填寫 HTTPS 網址');
   if(d.isPrimary)s.documents.filter(r=>r.caseId===d.caseId).forEach(r=>r.isPrimary=false);
   Object.assign(item,{name:text(d.name),url,type:text(d.type),notes:text(d.notes),isPrimary:!!d.isPrimary,updatedAt:now});if(!d.id)s.documents.push(item);
  }
 }else if(op==='assess'){
  requireCase(d.caseId);check(ctx.milestoneIds.includes(d.milestoneId),'里程碑項目不存在');check(['yes','partial','no','unassessed'].includes(d.status),'檢核狀態錯誤');check(ctx.validDate(d.date),'評估日期無效');if(d.tagId)get('tags',d.tagId);
  s.assessments.push({id:uid(),caseId:d.caseId,milestoneId:d.milestoneId,status:d.status,date:d.date,notes:text(d.notes),tagId:d.tagId||'',createdAt:now});
 }else if(op==='prepare'){
  check(ctx.validDate(d.date)&&text(d.material),'教具資料格式錯誤');let r=s.preparations.find(r=>r.date===d.date&&r.material===text(d.material));if(!r){r={id:uid(),date:d.date,material:text(d.material)};s.preparations.push(r);}r.ready=!!d.ready;
 }else{throw Error('不支援的活動操作');}
 // Validate relationships by IDs; completed history may reference a removed appointment.
 const has=(key,id)=>s[key].some(r=>r.id===id);
 Object.keys(schema).forEach(k=>{const seen=new Set();s[k].forEach(r=>{check(r.id&&!seen.has(r.id),'資料存在空白或重複 ID');seen.add(r.id);});});
 ['caseTags','assignments','executions','documents','assessments'].forEach(k=>s[k].forEach(r=>requireCase(r.caseId)));
 s.activityTags.forEach(r=>check(has('activities',r.activityId)&&has('tags',r.tagId),'活動標籤關聯失效'));
 s.caseTags.forEach(r=>check(has('tags',r.tagId),'治療方向關聯失效'));
 s.goalTags.forEach(r=>check(ctx.goals.some(g=>g.id===r.goalId)&&has('tags',r.tagId),'治療目標標籤關聯失效'));
 s.assignments.forEach(r=>{check(has('activities',r.activityId),'活動安排關聯失效');if(r.status==='scheduled')check(ctx.appts.some(p=>p.id===r.appointmentId&&p.caseId===r.caseId),'預約關聯失效');});
 s.executions.forEach(r=>check(has('activities',r.activityId)&&has('assignments',r.assignmentId),'執行歷史關聯失效'));
 // Bounds apply before commit; failure never partially mutates the caller's state.
 Object.keys(schema).forEach(k=>{check(s[k].length<=20000,'資料量超過上限，請先整理封存資料');s[k].forEach(r=>Object.values(r).forEach(v=>check(String(v).length<=45000,'欄位內容過長')));});
 s.receipts.push({id:requestId,createdAt:now});return s;
}
const api={categories,schema,empty,seeded,safeUrl,nextAppointment,tagsFor,recommend,reconcile,apply};root.Clinical=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
