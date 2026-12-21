'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {isSafeValidationOnly,recoveryWindow,publicationOpportunity117}=require('../scripts/editorial-watchdog113');
const now=Date.parse('2026-11-23T20:00:00Z');
const run=(id,event,status,conclusion,minutesAgo,head='')=>({
 id,event,status,conclusion,created_at:new Date(now-minutesAgo*60000).toISOString(),
 head_commit:{message:head}
});
test('113A: safe validation does not suppress a missing real editorial run',()=>{
 const safe=run(5,'push','completed','failure',20,'fix [validate-editorial-generation]');
 assert.equal(isSafeValidationOnly(safe),true);
 assert.deepEqual(recoveryWindow([safe],now),{allowed:true,active:false,recentReal:false});
 const skipped=run(6,'push','completed','skipped',10,'ordinary merge');
 assert.equal(recoveryWindow([safe,skipped],now).allowed,true);
});
test('113A: never double-dispatch while any run is active or recently published',()=>{
 const validationRunning=run(7,'push','in_progress',null,1,'fix [validate-editorial-generation]');
 assert.equal(recoveryWindow([validationRunning],now).allowed,false);
 const active=run(8,'workflow_dispatch','queued',null,1);
 assert.equal(recoveryWindow([active],now).allowed,false);
 const manual=run(9,'workflow_dispatch','completed','failure',75);
 assert.equal(recoveryWindow([manual],now).allowed,false);
 const planned=run(10,'schedule','completed','success',80);
 assert.equal(recoveryWindow([planned],now).allowed,false);
 assert.equal(recoveryWindow([run(11,'schedule','completed','failure',91)],now).allowed,true);
});
test('113A: unknown push content is not mistakenly classified as a harmless validation',()=>{
 const unknown=run(12,'push','completed','failure',20);
 const real=run(13,'push','completed','failure',20,'[publish-verified-news]');
 assert.equal(isSafeValidationOnly(unknown),false);
 assert.equal(recoveryWindow([unknown],now).allowed,false);
 assert.equal(recoveryWindow([real],now).allowed,false);
});
test('139C: watchdog trusts successful scheduled main scouts and verified main deployment only',()=>{
 const yaml=fs.readFileSync('.github/workflows/editorial-watchdog.yml','utf8');
 assert.match(yaml,/push:\s*\n\s+branches: \[main\]\s*\n\s+paths: \['\.github\/workflows\/editorial-watchdog\.yml'\]/);
 assert.match(yaml,/workflow_run:\s*\n\s+workflows:\s*\['Veldio 10 AI news scouts', 'Publish reviewed match images', 'Veldio checked stadium publication and feed mirror', 'Licensed football source health', 'Veldio automatische redactie', 'Verify and recover Render main revision', 'Artwork queue evidence audit', 'Veldio daily production quality', 'Automatic verified news and images'\]/);
 assert.match(yaml,/github\.event\.workflow_run\.event == 'schedule'/);
 assert.match(yaml,/github\.event\.workflow_run\.conclusion == 'success'/);
 assert.match(yaml,/github\.event\.workflow_run\.head_branch == 'main'/);
 assert.match(yaml,/github\.event\.workflow_run\.head_repository\.full_name == github\.repository/);
 assert.match(yaml,/github\.event\.workflow_run\.event == 'schedule' \|\|\s*\(github\.event\.workflow_run\.event == 'push' &&\s*github\.event\.workflow_run\.name == 'Verify and recover Render main revision'\)\)/);
 assert.match(yaml,/ref: main\s+persist-credentials: false/);
 assert.match(yaml,/group: veldio-editorial-watchdog/);
 // github-script loads a local module. The live 113A run failed because
 // the workflow omitted checkout; ensure checkout precedes github-script.
 const checkout=yaml.indexOf('uses: actions/checkout@v4');
 const script=yaml.indexOf('uses: actions/github-script@v7');
 assert.ok(checkout>0&&script>checkout,'local module must exist before github-script executes');
 assert.ok(fs.existsSync('scripts/editorial-watchdog113.js'));
 assert.match(yaml,/publicationOpportunity117\(all\.workflow_runs\)/);
 assert.match(yaml,/4,19,34,49 \* \* \* \*/);
 assert.doesNotMatch(yaml,/reRunWorkflow\(/);
 assert.match(yaml,/sportmonks_only:'false'/);
 assert.match(yaml,/validation_only:'false'/);
});

test('quarter-hour recovery uses real run starts and never overlaps an active run',()=>{
 const previous=run(1,'schedule','completed','success',15);
 assert.deepEqual(publicationOpportunity117([previous],now),{allowed:true,reason:'overdue'});
 assert.equal(publicationOpportunity117([run(2,'schedule','completed','success',14)],now).allowed,false);
 assert.equal(publicationOpportunity117([previous,run(3,'workflow_dispatch','queued',null,1)],now).allowed,false);
 assert.equal(publicationOpportunity117([run(5,'push','completed','skipped',1)],now).allowed,true);
});

test('138B cadence distinguishes actual starts from queued times and detects missed 45-minute threshold',()=>{
 const {actualCadence}=require('../scripts/editorial-watchdog113');
 const actual=(mins,queued)=>({...run(1,'schedule','completed','success',queued),run_started_at:new Date(now-mins*60000).toISOString()});
 const result=actualCadence([actual(50,90),actual(150,160),run(2,'schedule','completed','skipped',1)],now);
 assert.equal(result.minutesSinceStart,50);assert.deepEqual(result.intervalsMinutes,[100]);assert.equal(result.overdue,true);
 assert.equal(actualCadence([actual(14,100)],now).overdue,false);
});

test('139C: long queue delay does not allow premature duplicate recovery',()=>{
 const delayed={...run(1,'schedule','completed','success',70),run_started_at:new Date(now-4*60000).toISOString()};
 assert.deepEqual(publicationOpportunity117([delayed],now),{allowed:false,reason:'cooldown'});
 assert.deepEqual(publicationOpportunity117([{...delayed,run_started_at:new Date(now-15*60000).toISOString()}],now),{allowed:true,reason:'overdue'});
});

test('142C: active scheduled start is counted, queued request is not',()=>{
 const {actualCadence,scheduledHeartbeat142}=require('../scripts/editorial-watchdog113');
 const active={...run(1,'schedule','in_progress',null,70),run_started_at:new Date(now-4*60000).toISOString()};
 const queued={...run(2,'schedule','queued',null,1),run_started_at:new Date(now-60000).toISOString()};
 const manual={...run(3,'workflow_dispatch','completed','success',2),run_started_at:new Date(now-2*60000).toISOString()};
 assert.equal(scheduledHeartbeat142([active,queued,manual],now).minutesSinceStart,4);
 assert.equal(actualCadence([active,queued,manual],now).minutesSinceStart,2);
 assert.equal(scheduledHeartbeat142([queued,manual],now).overdue,true);
 assert.equal(publicationOpportunity117([active,queued],now).allowed,false);
});
test('142C: discovery-only push is not a production heartbeat',()=>{
 const {actualCadence,isNonProductionPush}=require('../scripts/editorial-watchdog113');
 const discovery={...run(1,'push','completed','success',2,'[verify-editorial-sources]'),run_started_at:new Date(now-2*60000).toISOString()};
 assert.equal(isNonProductionPush(discovery),true);
 assert.equal(actualCadence([discovery],now).overdue,true);
 assert.equal(publicationOpportunity117([discovery],now).allowed,true);
 assert.equal(recoveryWindow([discovery],now).allowed,true);
});
test('142C: watchdog listens to the actual automatic publication workflow',()=>{
 const yaml=fs.readFileSync('.github/workflows/editorial-watchdog.yml','utf8');
 const name=fs.readFileSync('.github/workflows/automatic-publication.yml','utf8').match(/^name: (.+)$/m)[1];
 assert.ok(yaml.includes("'"+name+"'"));
 assert.match(yaml,/workflow_id, branch:'main', event: 'schedule'/);
 assert.match(yaml,/scheduledHeartbeat142\(data\.workflow_runs\)/);
});
