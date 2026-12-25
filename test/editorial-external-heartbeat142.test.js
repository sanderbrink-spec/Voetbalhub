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
