'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync('.github/workflows/editorial-watchdog.yml','utf8').split('script: |\n')[1];
const execute=new (Object.getPrototypeOf(async()=>{}).constructor)('github','core','context','require',source);
const old={event:'schedule',status:'completed',conclusion:'success',run_started_at:new Date(Date.now()-3600000).toISOString()};
async function simulate(latest){
 const calls=[],writes=[],errors=[];
 const actions={
  listWorkflowRuns:async params=>{
   calls.push(params);
   return {data:{workflow_runs:calls.length===3?latest:[old]}};
  },
  createWorkflowDispatch:async payload=>writes.push(payload)
 };
 const issues={listForRepo:async()=>({data:[]}),create:async()=>{}};
 await execute({rest:{issues,actions}},{info(){},notice(){},setFailed:e=>errors.push(e)},
  {repo:{owner:'fixture',repo:'fixture'},eventName:'schedule'},name=>{
   assert.equal(name,'./scripts/editorial-watchdog113');
   return require('../scripts/editorial-watchdog113');
  });
 assert.equal(calls.length,3);
 assert.ok(calls.every(p=>p.branch==='main'));
 return {writes,errors};
}
test('native start during issue checks prevents a second request',async()=>{
 for(const status of ['queued','in_progress','completed']){
  const result=await simulate([{...old,status,run_started_at:new Date().toISOString()},old]);
  assert.deepEqual(result,{writes:[],errors:[]});
 }
});
test('missing history during recheck fails closed',async()=>{
 for(const history of [[],null]){
  const result=await simulate(history);
  assert.equal(result.writes.length,0);
  assert.equal(result.errors.length,1);
 }
});
test('an overdue writer still receives one dispatch on main',async()=>{
 const result=await simulate([old]);
 assert.equal(result.writes.length,1);
 assert.equal(result.writes[0].ref,'main');
 assert.equal(result.writes[0].workflow_id,'automatic-publication.yml');
});
