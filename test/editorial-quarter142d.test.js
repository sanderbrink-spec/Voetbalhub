'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {claim, requestClaim, slotAt} = require('../editorial-quarter');
const {authorized} = require('../production-security');
const revision = 'a'.repeat(40);
const env = {GITHUB_SHA:revision, GITHUB_RUN_ID:'51993061164', HUB_API_SECRET:'test-only'};
const epoch = time => Date.parse('2026-12-26T' + time + 'Z');

function storage() {
  const keys = new Map();
  return {isReady:true, keys, async set(key, value, options) {
    assert.deepEqual(options, {NX:true, EX:3600});
    if (keys.has(key)) return null;
    keys.set(key,value);
    return 'OK';
  }};
}

function api(client, now) {
  return async (_, options) => {
    if (!authorized(options.headers.Authorization, env.HUB_API_SECRET)) return new Response(null,{status:401});
    const [status,data] = await claim(client, JSON.parse(options.body), revision, now);
    return Response.json(data, {status});
  };
}

for (const pair of [['01:02:52','01:05:05'], ['18:55:29','19:01:33'], ['19:01:33','18:55:29']]) {
  test('one admission for ' + pair.join(' / '), async () => {
    const client = storage();
    const results = [];
    for (const [i,time] of pair.entries()) {
      const now = epoch(time);
      results.push((await requestClaim({...env,GITHUB_RUN_ID:String(i+1)},api(client,now),()=>now)).decision);
    }
    assert.deepEqual(results,['claimed','duplicate']);
  });
}

test('simultaneous callers, failed writer, next quarter and new revision', async () => {
  const client = storage();
  const now = epoch('19:07:59');
  const body = {slot:slotAt(now), runId:'42', revision};
  const results = await Promise.all(Array.from({length:10},()=>claim(client,body,revision,now)));
  assert.equal(results.filter(([,r])=>r.decision==='claimed').length,1);
  const next = 'b'.repeat(40);
  assert.equal((await claim(client,{...body,revision:next},next,now))[1].decision,'duplicate');
  assert.equal((await claim(client,{...body,slot:now+1000},revision,now+1000))[1].decision,'claimed');
});

test('reject unauthorised, stale and mismatched attempts before writing',async () => {
  const client = storage();
  const now = epoch('19:08:00');
  for (const overrides of [{HUB_API_SECRET:'wrong'},{GITHUB_SHA:'wrong'},{GITHUB_RUN_ID:''}]) {
    await assert.rejects(requestClaim({...env,...overrides},api(client,now),()=>now));
  }
  await assert.rejects(requestClaim(env,api(client,now),()=>now-1));
  assert.equal(client.keys.size,0);
});

test('uncertain storage and delayed response fail closed',async () => {
  const now = epoch('19:07:59');
  for (const client of [null,{isReady:true,set:async()=>{throw Error();}},{isReady:true,set:async()=>false}]) {
    await assert.rejects(requestClaim(env,api(client,now),()=>now),/503/);
  }
  let time = now;
  await assert.rejects(requestClaim(env,api(storage(),now),()=>{const t=time;time+=1000;return t;}),/expired/);
});

test('guard follows authentication and revision check, duplicate skips production, backup and alert',()=>{
  const server = fs.readFileSync('server.js','utf8');
  assert.match(server,/if \(!authorizeRequest\(req,res\)\) return;\s+let body;[^]*?readBody\(req\)[^]*?\/editorial-quarter'/);
  const workflow = fs.readFileSync('.github/workflows/automatic-publication.yml','utf8');
  assert.match(workflow,/Verify the matching Render revision[^]*?VELDIO_QUARTER_GUARD != 'false'[^]*?github-actions\[bot\][^]*?!inputs.validation_only[^]*?node editorial-quarter.js[^]*?id: production/);
  const steps = workflow.split('      - name: ');
  for (const name of ['Collect official','Preserve the verified','Signal technical']) {
    assert.match(steps.find(step=>step.startsWith(name)),/steps.quarter.outputs.decision != 'duplicate'/);
  }
});
