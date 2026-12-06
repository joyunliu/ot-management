const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto'),C=require('../shared/clinical.js');
function fixture(){
 const sheets=Object.fromEntries(['activities','assignments'].map(k=>['P2_'+k,{cells:[C.schema[k].slice(0,-1),C.schema[k].slice(0,-1).map((_,i)=>'original-'+i)]}]));
 sheets.legacy={cells:[['id','value'],['legacy','unchanged']]};
 for(const [name,sh]of Object.entries(sheets)){
  sh.getName=()=>name;sh.getLastRow=()=>sh.cells.length;sh.getLastColumn=()=>sh.cells[0].length;sh.getMaxRows=()=>1000;sh.getMaxColumns=()=>26;
  sh.getRange=(row,col,n,w)=>({getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:w},(_,j)=>sh.cells[row+i-1]?.[col+j-1]??'')),getFormulas:()=>Array.from({length:n},()=>Array(w).fill('')),getNumberFormats:()=>Array.from({length:n},()=>Array(w).fill('General')),setValues(values){values.forEach((r,i)=>r.forEach((v,j)=>sh.cells[row+i-1][col+j-1]=v));}});
 }
 const ss={getId:()=> 'source',getSheets:()=>Object.values(sheets),getSheetByName:n=>sheets[n]};let release=null;
 const ctx={Clinical:C,SpreadsheetApp:{flush(){}},clinicalSheet:(k,s)=>s.getSheetByName('P2_'+k),releaseAssert:(ok,msg)=>{if(!ok)throw Error(msg)},releaseLock:fn=>fn(),assertWritable(){},releaseSource:()=>ss,getJSON:()=>release,putJSON:(_,r)=>release=r,releasePrivate:()=>true,DriveApp:{getFileById:()=>({})},revision:v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex'),console:{log(){}}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('backend/PreparationRelease.gs','utf8'),ctx);
 return {ctx,ss,sheets,setRelease:r=>release=r};
}
test('追加欄位 migration 可重跑、保留所有原欄位及非目標表',()=>{
 const t=fixture(),before=structuredClone(Object.fromEntries(Object.entries(t.sheets).map(([k,v])=>[k,v.cells])));t.ctx.preparationMigrate_(t.ss);t.ctx.preparationMigrate_(t.ss);
 for(const k of ['activities','assignments']){const rows=t.sheets['P2_'+k].cells;assert.deepEqual(rows[0],C.schema[k]);assert.deepEqual(rows[1],before['P2_'+k][1]);}
 assert.deepEqual(t.sheets.legacy.cells,before.legacy);
});
test('正式 enable 要求本版副本通過及來源未變；符合條件後保留資料',()=>{
 const t=fixture();assert.throws(()=>t.ctx.enablePreparationRelease(),/本版副本測試/);
 const baseline=t.ctx.preparationSnapshot_(t.ss);t.setRelease({sourceId:'source',backupId:'backup',checks:20,baseline});
 t.sheets.legacy.cells[1][1]='new';assert.throws(()=>t.ctx.enablePreparationRelease(),/來源已更新/);t.sheets.legacy.cells[1][1]='unchanged';
 t.ctx.enablePreparationRelease();assert.equal(t.sheets.P2_activities.cells[0].at(-1),'libraryScope');assert.equal(t.sheets.P2_assignments.cells[0].at(-1),'sortOrder');
});
test('不相容表頭拒絕覆蓋',()=>{const t=fixture();t.sheets.P2_activities.cells[0][0]='wrong';const before=JSON.stringify(t.sheets.P2_activities.cells);assert.throws(()=>t.ctx.preparationMigrate_(t.ss),/表頭不相容/);assert.equal(JSON.stringify(t.sheets.P2_activities.cells),before);});
