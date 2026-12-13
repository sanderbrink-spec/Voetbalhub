'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {externalSlot142D,publicationOpportunity117}=require('../scripts/editorial-watchdog113');
const slot=Date.parse('2026-12-13T07:26:00Z');
const at=stamp=>new Date(stamp).toISOString();
const completed=(stamp,options={})=>({status:'completed',event:'workflow_dispatch',conclusion:'success',run_started_at:at(stamp),...options});
const validEnv={GITHUB_HEARTBEAT_TOKEN:'test-only',ENABLE_DISPATCH:'true'};
function api(production,monitors=[]){
 const calls=[];
 return {calls,fetcher:async(url,init)=>{
  calls.push({url,method:init.method||'GET',body:init.body});
  return {ok:true,status:204,json:async()=>({workflow_runs:url.includes('automatic-publication.yml')?production:monitors})};
 }};
}
test('142D: fixed :26 tick recovers although the actual :11 writer is 14m50s old',()=>{
 const previous=completed(slot-14*60000-50000);
 assert.equal(publicationOpportunity117([previous],slot).allowed,false,'native behavior unchanged');
 assert.deepEqual(publicationOpportunity117([previous],slot,String(slot)),{allowed:true,reason:'overdue_external_slot'});
 assert.equal(publicationOpportunity117([completed(slot-13*60000)],slot,slot).allowed,false,'do not compress a substantially delayed interval');
 assert.equal(publicationOpportunity117([{...previous,created_at:previous.run_started_at,run_started_at:undefined}],slot,slot).allowed,false,'a queued timestamp cannot prove actual start');
});
test('142D: same-slot start and active or queued writers suppress duplicate dispatch',()=>{
 const previous=completed(slot-14*60000-50000);
 for(const status of ['in_progress','queued','waiting','requested']){
  assert.deepEqual(publicationOpportunity117([previous,{status}],slot,slot),{allowed:false,reason:'active'});
 }
 assert.deepEqual(publicationOpportunity117([previous,completed(slot+5000)],slot+10000,slot),{allowed:false,reason:'external_slot_covered'});
});
test('142D: only a recent aligned slot is accepted, never future/replayed input',()=>{
 assert.equal(externalSlot142D(String(slot),slot),slot);
 for(const invalid of [null,'nonsense',slot+60000,slot-15*60000]) {
  assert.equal(externalSlot142D(invalid,slot),null);
  assert.deepEqual(publicationOpportunity117([],slot,invalid),{allowed:false,reason:'invalid_external_slot'});
 }
 assert.equal(externalSlot142D(slot,slot+120000),null);
});
test('142D: Worker forwards verified slot only to watchdog and leaves dry-run default intact',async()=>{
 const {tick}=await import('../infra/heartbeat142/worker.mjs');
 const prod=[completed(slot-14*60000-50000)];
 const live=api(prod);
 assert.deepEqual(await tick(validEnv,{fetcher:live.fetcher,now:slot,scheduledTime:slot}),{status:'watchdog_requested'});
 assert.equal(live.calls.filter(c=>c.method==='POST').length,1);
 assert.match(live.calls[2].url,/editorial-watchdog\.yml\/dispatches$/);
 assert.deepEqual(JSON.parse(live.calls[2].body),{ref:'main',inputs:{external_slot:String(slot)}});
 const dry=api(prod);
 assert.equal((await tick({...validEnv,ENABLE_DISPATCH:'false'},{fetcher:dry.fetcher,now:slot,scheduledTime:slot})).status,'dry_run');
 assert.equal(dry.calls.length,2);
 const queued=api(prod,[{status:'queued'}]);
 assert.equal((await tick(validEnv,{fetcher:queued.fetcher,now:slot,scheduledTime:slot})).reason,'watchdog_active');
 assert.equal(queued.calls.length,2);
 const repeat=api(prod,[{status:'completed',created_at:at(slot)}]);
 assert.equal((await tick(validEnv,{fetcher:repeat.fetcher,now:slot+5000,scheduledTime:slot})).reason,'watchdog_recent');
 assert.equal(repeat.calls.length,2);
 const invalid=api(prod);
 assert.equal((await tick(validEnv,{fetcher:invalid.fetcher,now:slot,scheduledTime:slot-60000})).reason,'invalid_external_slot');
 assert.equal(invalid.calls.length,0);
});
test('142D: trusted watchdog rechecks slot against the current history, not against an input assertion',()=>{
 const y=fs.readFileSync('.github/workflows/editorial-watchdog.yml','utf8');
 assert.match(y,/context\.eventName==='workflow_dispatch' && context\.ref==='refs\/heads\/main'/);
 assert.match(y,/publicationOpportunity117\(all\.workflow_runs, Date\.now\(\), slot\)/);
 assert.match(y,/decision\.reason==='invalid_external_slot'[^}]+return;/s);
 assert.match(y,/group: veldio-editorial-watchdog/);
});
