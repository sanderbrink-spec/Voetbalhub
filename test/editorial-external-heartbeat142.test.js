'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const now=Date.parse('2026-12-11T20:30:00Z');
const old={status:'completed',conclusion:'success',event:'schedule',run_started_at:new Date(now-50*60000).toISOString()};
const env={GITHUB_HEARTBEAT_TOKEN:'test-only-not-real',ENABLE_DISPATCH:'true'};
function fake(production,watchdog,fail=false){
 const calls=[];
 const fetcher=async(url,init)=>{
  calls.push({url,method:init.method||'GET',body:init.body});
  if(fail)return {ok:false,status:403};
  return {ok:true,status:204,json:async()=>({workflow_runs:url.includes('automatic-publication.yml')?production:watchdog})};
 };
 return {fetcher,calls};
}
test('142C2: active production and recent production do not dispatch',async()=>{
 const {tick}=await import('../infra/heartbeat142/worker.mjs');
 for(const record of [{...old,status:'in_progress'},{...old,run_started_at:new Date(now-60000).toISOString()}]){
  const f=fake([record],[]);
  assert.equal((await tick(env,{fetcher:f.fetcher,now})).status,'skipped');
  assert.equal(f.calls.length,1);
 }
});
test('142C2: active or recently requested watchdog is not duplicated',async()=>{
 const {tick}=await import('../infra/heartbeat142/worker.mjs');
 for(const record of [{status:'queued'},{status:'completed',created_at:new Date(now-60000).toISOString()}]){
  const f=fake([old],[record]);
  assert.equal((await tick(env,{fetcher:f.fetcher,now})).status,'skipped');
  assert.equal(f.calls.length,2);
 }
});
test('142C2: dry run default and explicit activation request only watchdog',async()=>{
 const {tick}=await import('../infra/heartbeat142/worker.mjs');
 const f=fake([old],[]);
 assert.equal((await tick({GITHUB_HEARTBEAT_TOKEN:'test-only-not-real'},{fetcher:f.fetcher,now})).status,'dry_run');
 assert.equal(f.calls.length,2);
 const live=fake([old],[]);
 assert.equal((await tick(env,{fetcher:live.fetcher,now})).status,'watchdog_requested');
 assert.equal(live.calls.length,3);
 assert.match(live.calls[2].url,/editorial-watchdog\.yml\/dispatches$/);
 assert.equal(live.calls[2].method,'POST');
 assert.deepEqual(JSON.parse(live.calls[2].body),{ref:'main'});
});
test('142C2: missing credentials and API failures fail closed',async()=>{
 const {tick}=await import('../infra/heartbeat142/worker.mjs');
 const f=fake([],[],true);
 assert.equal((await tick({}, {fetcher:f.fetcher,now})).status,'missing_secret');
 assert.equal(f.calls.length,0);
 await assert.rejects(tick(env,{fetcher:f.fetcher,now}),/HTTP 403/);
 assert.equal(f.calls.length,1);
});

test('142D: skipped monitor cannot consume a valid external slot',async()=>{
 const {tick}=await import('../infra/heartbeat142/worker.mjs');
 const scheduledTime=Date.parse('2026-12-11T20:26:00Z');
 const clock={scheduledTime,now:scheduledTime+15000};
 const skipped={status:'completed',event:'workflow_run',conclusion:'skipped',
  created_at:new Date(scheduledTime-30000).toISOString()};
 const f=fake([old],[skipped]);
 assert.equal((await tick(env,{...clock,fetcher:f.fetcher})).status,'watchdog_requested');
 assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
 assert.match(f.calls[2].url,/editorial-watchdog\.yml\/dispatches$/);
 assert.deepEqual(JSON.parse(f.calls[2].body),{ref:'main',inputs:{external_slot:String(scheduledTime)}});
 const dry=fake([old],[skipped]);
 assert.equal((await tick({...env,ENABLE_DISPATCH:'false'},{...clock,fetcher:dry.fetcher})).status,'dry_run');
 assert.equal(dry.calls.length,2);
 for(const other of [{status:'queued'},{status:'in_progress'},
  {...skipped,conclusion:'success'},{...skipped,conclusion:'failure'},{...skipped,conclusion:null}]){
  const guard=fake([old],[skipped,other]);
  assert.equal((await tick(env,{...clock,fetcher:guard.fetcher})).status,'skipped');
  assert.equal(guard.calls.length,2);
 }
});

test('142D: failed pre-slot schedule needs a fresh production check before recovery',async()=>{
 const {tick}=await import('../infra/heartbeat142/worker.mjs');
 const scheduledTime=Date.parse('2026-12-11T20:26:00Z');
 const failed={status:'completed',event:'schedule',conclusion:'failure',created_at:new Date(scheduledTime-60000).toISOString()};
 for(const [fresh,expected] of [
  [[], 'watchdog_requested'],[[{status:'queued'}],'skipped'],
  [[{...old,run_started_at:new Date(scheduledTime).toISOString()}],'skipped']
 ]){
  const f=fake([], [failed]);
  const fetcher=async(url,init)=>{
   const response=await f.fetcher(url,init);
   if(f.calls.length===3){
    assert.match(url,/automatic-publication\.yml\/runs/);
    response.json=async()=>({workflow_runs:fresh});
   }
   return response;
  };
  const result=await tick(env,{fetcher,scheduledTime,now:scheduledTime+1000});
  assert.equal(result.status,expected);
  assert.equal(f.calls.filter(c=>c.method==='POST').length,expected==='skipped'?0:1);
  if(expected!=='skipped')assert.match(f.calls.at(-1).url,/editorial-watchdog\.yml\/dispatches$/);
 }
 for(const change of [{event:'workflow_dispatch'},{event:'workflow_run'},{conclusion:'success'},
   {created_at:new Date(scheduledTime).toISOString()}]){
  const f=fake([],[{...failed,...change}]);
  assert.equal((await tick(env,{fetcher:f.fetcher,scheduledTime,now:scheduledTime+1000})).reason,'watchdog_recent');
  assert.equal(f.calls.length,2);
 }
 const dry=fake([],[failed]);
 assert.equal((await tick({...env,ENABLE_DISPATCH:'false'},{fetcher:dry.fetcher,scheduledTime,now:scheduledTime+1000})).status,'dry_run');
 assert.equal(dry.calls.length,3);
});

test('142D: API latency cannot dispatch an expired slot',async()=>{
 const {tick}=await import('../infra/heartbeat142/worker.mjs');
 const scheduledTime=Date.parse('2026-12-11T20:26:00Z');
 const f=fake([],[]);
 const clock=()=>scheduledTime+(f.calls.length===2?120000:1000);
 assert.equal((await tick(env,{fetcher:f.fetcher,scheduledTime,clock})).reason,'invalid_external_slot');
 assert.equal(f.calls.length,2);
});
