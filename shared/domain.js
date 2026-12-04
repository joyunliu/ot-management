(function(root){
'use strict';
const COMMISSION={threshold:100000,base:60000,excessRate:0.65,effectiveMonth:'2026-12'};
function today(now=new Date()) {return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
function parseDate(value){
  if(typeof value!=='string')return null;
  const m=value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);if(!m)return null;
  const [y,mo,d]=m.slice(1).map(Number);if(y<1900||mo<1||mo>12||d<1||d>new Date(Date.UTC(y,mo,0)).getUTCDate())return null;
  return {y,m:mo,d,iso:`${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`};
}
// Anniversary dates clamp to the last day of the destination month (29 Feb -> 28 Feb).
function ageParts(dob,asOf=today()){
 const b=parseDate(dob),n=parseDate(asOf);if(!b||!n||b.iso>n.iso)return null;
 let months=(n.y-b.y)*12+n.m-b.m;
 if(n.d<Math.min(b.d,new Date(Date.UTC(n.y,n.m,0)).getUTCDate()))months--;
 return {years:Math.floor(months/12),months:months%12,totalMonths:months};
}
function age(dob,asOf){const a=ageParts(dob,asOf);return a?`${a.years} 歲 ${a.months} 個月`:'未設定';}
function compareDob(a,b,descending=false){
 const x=ageParts(a)?parseDate(a):null,y=ageParts(b)?parseDate(b):null;
 if(!x||!y)return x?-1:y?1:0;
 return descending?x.iso.localeCompare(y.iso):y.iso.localeCompare(x.iso);
}
function weekRange(now=new Date()){
 const d=new Date(today(now)+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
 const startISO=d.toISOString().slice(0,10);d.setUTCDate(d.getUTCDate()+6);const endISO=d.toISOString().slice(0,10);
 return {startISO,endISO,label:`${startISO}–${endISO}`};
}
function commissionRaw(amount,rate=60,newRule=false){return newRule&&amount>=COMMISSION.threshold?COMMISSION.base+(amount-COMMISSION.threshold)*COMMISSION.excessRate:amount*rate/100;}
function commission(amount,month,settings={}){
 const effective=settings.commissionEffectiveMonth||COMMISSION.effectiveMonth;
 const enabled=/^\d{4}-(0[1-9]|1[0-2])$/.test(effective||'')&&month>=effective;
 return Math.round(commissionRaw(amount,Number(settings.commissionRate)||60,enabled));
}
function uniqueAppointments(rows){const seen=new Set();return rows.filter(a=>{const key=a.id||JSON.stringify(a);if(seen.has(key))return false;seen.add(key);return true;});}
function isDuplicate(a,b){return a.caseId===b.caseId&&a.date===b.date&&a.time===b.time;}
function minutes(time){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time||''))return NaN;return +time.slice(0,2)*60 + +time.slice(3);}
function overlaps(a,b){return a.date===b.date&&minutes(a.time)<minutes(b.time)+Number(b.duration)&&minutes(b.time)<minutes(a.time)+Number(a.duration);}
function groupCompatible(a,b){return a.type==='group'&&b.type==='group'&&a.time===b.time&&Number(a.duration)===Number(b.duration)&&a.caseId!==b.caseId;}
function copyFixed(a){const o={};for(const k of ['caseId','time','duration','fee','type','groupSize','timeSlot'])if(a[k]!==undefined)o[k]=a[k];return o;}
const api={COMMISSION,today,parseDate,ageParts,age,compareDob,weekRange,commissionRaw,commission,uniqueAppointments,isDuplicate,minutes,overlaps,groupCompatible,copyFixed};
if(typeof module!=='undefined')module.exports=api;root.OT=api;
})(typeof globalThis!=='undefined'?globalThis:this);
