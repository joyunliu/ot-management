let googleCalendars=[], calendarPreview=null, calendarBusy=false;
function calendarMappings(){try{return JSON.parse(DB.settings.googleCalendarMappings||'{}');}catch{return {};}}
function renderGoogleSettings(){
  const connected=authSession?.calendarConnected;
  return `<section class="card"><h2 style="font-size:16px">Google 日曆</h2><p style="font-size:14px;color:var(--muted)">從你選擇的日曆匯入預約，不會改動 Google 日曆。以台北時間顯示，讀取前 7 天至未來 60 天。</p>
    <button class="btn btn-sage btn-sm" onclick="location.href='/api/auth/start?calendar=1'">${connected?'重新連接 Google 日曆':'連接 Google 日曆'}</button>
    ${connected?`<button class="btn btn-sm" onclick="loadGoogleCalendars()">選擇日曆</button><div id="google-calendar-options" style="margin-top:12px">${renderCalendarOptions()}</div>
    <label style="display:flex;gap:8px;margin:14px 0;font-size:14px"><input type="checkbox" id="calendar-auto" ${DB.settings.googleCalendarAuto==='1'?'checked':''}>開啟系統時，自動匯入已確認配對的預約</label>
    <p style="font-size:13px;color:var(--muted)">首次請先預覽並確認個案配對。取消的事件會另行提示，已完成的預約保留。</p>
    <button class="btn btn-sm btn-sage" onclick="saveCalendarPreferences()">儲存日曆設定</button>
    ${DB.settings.googleCalendarId?'<button class="btn btn-sm" onclick="previewGoogleImport()">預覽匯入</button>':''}`:''}
    </section>`;
}
function renderCalendarOptions(){
  const selected=DB.settings.googleCalendarId||'';
  if(!googleCalendars.length)return `<p style="font-size:14px">${selected?'已選擇日曆，按「選擇日曆」可更換。':'尚未選擇日曆。'}</p>`;
  return `<label for="google-calendar-select" style="font-size:14px">匯入來源</label><select class="fsel" id="google-calendar-select"><option value="">請選擇日曆</option>${googleCalendars.map(c=>`<option value="${escapeHTML(c.id)}" ${c.id===selected?'selected':''}>${escapeHTML(c.summary||'未命名日曆')}${c.primary?'（主要）':''}</option>`).join('')}</select>`;
}
function renderGoogleCalendarBar(){
  return `<div class="card"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><strong style="font-size:14px">Google 日曆</strong><button class="btn btn-sage btn-sm" onclick="${authSession?.calendarConnected&&DB.settings.googleCalendarId?'previewGoogleImport()':"nav('settings')"}">${authSession?.calendarConnected&&DB.settings.googleCalendarId?'預覽匯入／更新':'設定日曆串接'}</button></div><p style="font-size:13px;color:var(--muted);margin-bottom:0">${DB.settings.googleCalendarLastSync?'上次更新：'+escapeHTML(new Date(DB.settings.googleCalendarLastSync).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})):'選擇日曆後，可將預約匯入這裡。'}</p></div>`;
}
async function loadGoogleCalendars(){
  try{
    toast('讀取日曆中…');googleCalendars=(await apiJSON('/api/calendar')).items;
    const options=document.getElementById('google-calendar-options');if(options)options.innerHTML=renderCalendarOptions();
  }catch(e){toast(e.message,5000);}
}
async function saveCalendarPreferences(){
  const id=document.getElementById('google-calendar-select')?.value??DB.settings.googleCalendarId;
  if(!id){toast('請先選擇日曆');return;}
  DB.settings.googleCalendarId=id;
  DB.settings.googleCalendarAuto=document.getElementById('calendar-auto')?.checked?'1':'0';
  try{await saveAll('settings')();toast('✅ 已儲存日曆設定');render();}catch(e){toast('儲存失敗，請再試一次');}
}
async function fetchCalendarEvents(){
  const date=OTWorkflows.today();
  const params=new URLSearchParams({action:'events',calendarId:DB.settings.googleCalendarId,start:OTWorkflows.addDays(date,-7)+'T00:00:00+08:00',end:OTWorkflows.addDays(date,61)+'T00:00:00+08:00'});
  return (await apiJSON('/api/calendar?'+params)).items;
}
async function previewGoogleImport(){
  if(calendarBusy)return;
  calendarBusy=true;
  try{
    toast('讀取 Google 預約中…');
    const events=await fetchCalendarEvents(), selections={}, mappings=calendarMappings();
    events.forEach(e=>{selections[e.id]=OTWorkflows.suggestedCases(e,DB.cases,mappings,DB.settings.googleCalendarId);});
    calendarPreview={events,selections,calendarId:DB.settings.googleCalendarId};
    showCalendarPreview();
  }catch(e){toast(e.message,5000);}finally{calendarBusy=false;}
}
function currentImportPlan(){
  const p=calendarPreview;
  return p?OTWorkflows.importPlan(p.events,p.calendarId,p.selections,DB.appts,DB.cases,calcFee):[];
}
function showCalendarPreview(){
  document.getElementById('google-import-modal')?.remove();
  const p=calendarPreview, operations=currentImportPlan();
  const overlay=document.createElement('div');overlay.id='google-import-modal';
  overlay.style.cssText='position:fixed;inset:0;background:#0006;z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px';
  const counts={add:0,update:0,remove:0};operations.forEach(o=>counts[o.action]++);
  overlay.innerHTML=`<section role="dialog" aria-modal="true" aria-labelledby="google-import-title" class="card" style="max-width:650px;width:100%;max-height:85vh;overflow:auto;margin:0"><h2 id="google-import-title" style="font-size:18px">Google 預約匯入預覽</h2>
    <p style="font-size:14px">新增 ${counts.add} 筆、更新 ${counts.update} 筆、移除已取消預約 ${counts.remove} 筆。已完成預約不變。</p>
    <p style="font-size:13px;color:var(--muted)">選擇個案後，系統會記住同一系列的配對。全天事件略過；無配對的事件不匯入。團體事件可按住 Ctrl／Command 多選個案。新預約依收費設定計算。</p>
    ${p.events.length?p.events.map((e,i)=>{
      const time=OTWorkflows.eventTime(e),linked=operations.filter(o=>o.event.id===e.id);
      if(e.status==='cancelled')return linked.length?`<div class="import-row">已取消：${linked.map(o=>escapeHTML(caseName(o.previous.caseId))+' '+escapeHTML(o.previous.date)+' '+escapeHTML(o.previous.time)).join('、')}</div>`:'';
      return `<div class="import-row"><strong>${escapeHTML(e.summary||'未命名事件')}</strong><p>${time?escapeHTML(time.date+' '+time.time)+' · '+time.duration+' 分鐘':'全天或無效時間，略過'}</p>${time?`<label for="calendar-match-${i}">對應個案</label><select multiple size="3" class="fsel" id="calendar-match-${i}" onchange="updateCalendarMatch(${i},this)">${DB.cases.map(c=>`<option value="${escapeHTML(c.id)}" ${(p.selections[e.id]||[]).includes(c.id)?'selected':''}>${escapeHTML(c.name)}</option>`).join('')}</select><button class="btn btn-sm" onclick="clearCalendarMatch(${i})">略過此事件</button>`:''}</div>`;
    }).join(''):'<p>這個日期範圍沒有事件。</p>'}
    <div style="position:sticky;bottom:0;background:var(--card);padding:12px 0;display:flex;gap:8px"><button class="btn btn-sage" onclick="applyGoogleImport()">確認匯入與更新</button><button class="btn" onclick="closeCalendarPreview()">關閉</button></div></section>`;
  document.body.appendChild(overlay);
}
function updateCalendarMatch(index,select){
  const p=calendarPreview,e=p.events[index],ids=Array.from(select.selectedOptions).map(o=>o.value);
  const key=OTWorkflows.mappingKey(p.calendarId,e);
  p.events.filter(x=>OTWorkflows.mappingKey(p.calendarId,x)===key).forEach(x=>{p.selections[x.id]=ids;});
  // Keep the active selector in view while refreshing the planned counts.
  const scroll=select.closest('section').scrollTop;showCalendarPreview();document.querySelector('#google-import-modal section').scrollTop=scroll;
}
function clearCalendarMatch(index){
  const p=calendarPreview,key=OTWorkflows.mappingKey(p.calendarId,p.events[index]);
  p.events.filter(e=>OTWorkflows.mappingKey(p.calendarId,e)===key).forEach(e=>{p.selections[e.id]=[];});showCalendarPreview();
}
function closeCalendarPreview(){if(calendarBusy)return;document.getElementById('google-import-modal')?.remove();calendarPreview=null;}
async function persistCalendarOperations(operations){
  const before=DB.appts;
  let next=[...before];
  for(const op of operations){
    if(op.action==='remove')next=next.filter(a=>a.id!==op.previous.id);
    else if(op.action==='update')next=next.map(a=>a.id===op.previous.id?{...op.next,id:a.id}:a);
    else next.push({...op.next,id:'g_'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([op.next.googleCalendarId,op.next.googleEventId,op.next.caseId]))))).map(b=>b.toString(16).padStart(2,'0')).join('')});
  }
  // Write the snapshot once. Deterministic IDs make retries safe after a lost response.
  await writeSheetRows('預約','O',next.map(a=>[a.id,a.caseId,a.date,a.time,a.duration,a.fee,a.note,a.status,a.type,a.groupSize,a.timeSlot,a.recurring||'once',a.recurringId||'',a.googleCalendarId||'',a.googleEventId||'']));
  DB.appts=next;updateSyncedCounts();
}
async function applyGoogleImport(){
  if(calendarBusy||!calendarPreview)return;
  calendarBusy=true;
  try{
    // A fresh read protects appointments completed or changed since the preview opened.
    const before=JSON.stringify(currentImportPlan());
    await loadAll();
    if(before!==JSON.stringify(currentImportPlan())){showCalendarPreview();toast('預約資料已更新，請確認新的預覽後再匯入',5000);return;}
    const mappings=calendarMappings();
    calendarPreview.events.forEach(e=>{if(e.status!=='cancelled'&&OTWorkflows.eventTime(e))mappings[OTWorkflows.mappingKey(calendarPreview.calendarId,e)]=calendarPreview.selections[e.id]||[];});
    DB.settings.googleCalendarMappings=JSON.stringify(mappings);
    await saveAll('settings')();
    const operations=currentImportPlan();await persistCalendarOperations(operations);
    DB.settings.googleCalendarLastSync=new Date().toISOString();await saveAll('settings')();
    document.getElementById('google-import-modal')?.remove();calendarPreview=null;render();toast(`✅ 已處理 ${operations.length} 筆預約`);
  }catch(e){toast('匯入尚未完成，請重新預覽後重試：'+e.message,6000);}finally{calendarBusy=false;}
}
async function maybeAutoCalendarSync(){
  if(calendarBusy||!authSession?.calendarConnected||DB.settings.googleCalendarAuto!=='1'||!DB.settings.googleCalendarId)return;
  calendarBusy=true;
  try{
    const events=await fetchCalendarEvents(),mappings=calendarMappings(),selections={};
    events.forEach(e=>{selections[e.id]=mappings[OTWorkflows.mappingKey(DB.settings.googleCalendarId,e)]||[];});
    const plan=OTWorkflows.importPlan(events,DB.settings.googleCalendarId,selections,DB.appts,DB.cases,calcFee);
    const changes=plan.filter(o=>o.action!=='remove');
    if(changes.length)await persistCalendarOperations(changes);
    DB.settings.googleCalendarLastSync=new Date().toISOString();await saveAll('settings')();render();
    if(plan.some(o=>o.action==='remove'))toast('Google 有取消的預約，請開啟「預覽匯入」確認移除',6000);
    else if(changes.length)toast(`✅ 已自動更新 ${changes.length} 筆 Google 預約`);
  }catch(e){toast('日曆自動更新未完成：'+e.message,6000);}finally{calendarBusy=false;}
}
