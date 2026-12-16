'use strict';
// Pure safety gate shared by the existing watchdog. Do not initiate jobs here.
const WINDOW_MS=90*60*1000;
function isSafeValidationOnly(run) {
 return run?.event==='push' &&
  /\[validate-editorial-generation\]/i.test(String(run.head_commit?.message||''));
}
// Source-discovery pushes and validation pushes never demonstrate regular production.
function isNonProductionPush(run){
 return isSafeValidationOnly(run)||(run?.event==='push'&&/\[verify-editorial-sources\]/i.test(String(run.head_commit?.message||'')));
}
function recoveryWindow(items,now=Date.now()){
 const runs=Array.isArray(items)?items:[];
 // Do not overlap any active run, including a non-publishing dry run.
 const active=runs.some(run=>run&&run.status!=='completed');
 const recentReal=runs.some(run=>{
  if(!run||run.status!=='completed'||run.conclusion==='skipped'||isNonProductionPush(run))return false;
  const age=now-Date.parse(run.created_at||'');
  return Number.isFinite(age)&&age>=0&&age<WINDOW_MS;
 });
 return {allowed:!active&&!recentReal,active,recentReal};
}

// 117: cheap scout heartbeat, bounded full editorial processing. A lead is
// only a scheduling signal, not verified evidence or permission to publish.
function actualCadence(items,now=Date.now()){
 // Count started workflow runs, not queued requests or only completed runs.
 // A workflow start is a heartbeat, not proof the editorial script published.
 const starts=(Array.isArray(items)?items:[]).filter(r=>['completed','in_progress'].includes(r?.status)&&r.conclusion!=='skipped'&&!isNonProductionPush(r)&&r.run_started_at)
  .map(r=>Date.parse(r.run_started_at)).filter(at=>Number.isFinite(at)&&at<=now).sort((a,b)=>b-a);
 return {lastStart:starts[0]??null,minutesSinceStart:starts.length?Math.floor((now-starts[0])/60000):null,
  intervalsMinutes:starts.slice(0,5).map((at,i)=>i===0?null:Math.round((starts[i-1]-at)/60000)).filter(x=>x!==null),
  overdue:!starts.length||now-starts[0]>=45*60000};
}
function scheduledHeartbeat142(items,now=Date.now()){
 return actualCadence((Array.isArray(items)?items:[]).filter(r=>r?.event==='schedule'),now);
}
const QUARTER_MS=15*60*1000;
const EXTERNAL_OFFSET_MS=11*60*1000; // Wrangler :11/:26/:41/:56
const EXTERNAL_SLOT_MAX_AGE_MS=2*60*1000;
const EXTERNAL_START_GRACE_MS=60*1000;
function externalSlot142D(value,now=Date.now()){
 if(typeof value==='string'&&!/^\d{13}$/.test(value))return null;
 if(typeof value!=='number'&&typeof value!=='string')return null;
 const slot=Number(value);
 return Number.isSafeInteger(slot)&&slot>0&&Number.isFinite(now)&&
  (slot-EXTERNAL_OFFSET_MS)%QUARTER_MS===0&&now>=slot&&now-slot<EXTERNAL_SLOT_MAX_AGE_MS?slot:null;
}
function publicationOpportunity117(items,now=Date.now(),heartbeatSlot){
 const runs=Array.isArray(items)?items:[];
 const slot=heartbeatSlot===undefined?null:externalSlot142D(heartbeatSlot,now);
 if(heartbeatSlot!==undefined&&slot===null)return {allowed:false,reason:'invalid_external_slot'};
 if(runs.some(run=>run&&run.status!=='completed'))return {allowed:false,reason:'active'};
 const real=runs.filter(run=>run?.status==='completed'&&run.conclusion!=='skipped'&&!isNonProductionPush(run))
  .map(run=>({at:Date.parse(run.run_started_at||run.created_at||''),started:Boolean(run.run_started_at)}))
  .filter(row=>Number.isFinite(row.at)&&row.at<=now).sort((a,b)=>b.at-a.at);
 const last=real[0];
 if(slot!==null&&last?.at>=slot)return {allowed:false,reason:'external_slot_covered'};
 if(!last||now-last.at>=QUARTER_MS)return {allowed:true,reason:'overdue'};
 // The fixed external slot must not be skipped solely because the preceding
 // slot's real writer started a little late. No exception for queued times.
 if(slot!==null&&last.started&&last.at>=slot-QUARTER_MS&&last.at<slot-QUARTER_MS+EXTERNAL_START_GRACE_MS&&
  now-last.at>=QUARTER_MS-EXTERNAL_START_GRACE_MS)return {allowed:true,reason:'overdue_external_slot'};
 return {allowed:false,reason:'cooldown'};
}
module.exports={WINDOW_MS,isSafeValidationOnly,recoveryWindow,publicationOpportunity117,actualCadence,scheduledHeartbeat142,isNonProductionPush,externalSlot142D};
