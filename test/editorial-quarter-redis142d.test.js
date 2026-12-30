'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {randomUUID} = require('node:crypto');
const {setTimeout: wait} = require('node:timers/promises');
const {slotAt} = require('../editorial-quarter');

// Only the ephemeral GitHub Actions Redis service. Never connect to Render.
const local = process.env.GITHUB_ACTIONS === 'true' &&
  process.env.REDIS_TEST_URL === 'redis://127.0.0.1:6379';
test('quarter gate: real HTTP authorization and atomic Redis admission', {
  skip: !local, timeout: 35000
}, async t => {
  const net = require('node:net');
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = String(probe.address().port);
  await new Promise(resolve => probe.close(resolve));
  const secret = randomUUID();
  const revision = 'a'.repeat(40);
  const url = 'http://127.0.0.1:' + port;
  const redisUrl = process.env.REDIS_TEST_URL + '/14';
  const client = require('redis').createClient({url:redisUrl});
  await client.connect();
  t.after(() => client.disconnect());
  const server = spawn(process.execPath, ['server.js'], {
    env:{PATH:process.env.PATH, PORT:port, HUB_API_SECRET:secret,
      RENDER_GIT_COMMIT:revision, REDIS_URL:redisUrl}, stdio:'ignore'
  });
  t.after(() => server.kill());
  let ready = false;
  for (let i=0; i<100 && !ready; i++) {
    assert.equal(server.exitCode,null);
    try {
      const result = await (await fetch(url+'/ready',{signal:AbortSignal.timeout(1000)})).json();
      ready = result.ready && result.revision === revision;
    } catch {}
    if (!ready) await wait(150);
  }
  assert.ok(ready);
  const remaining = slotAt(Date.now()) + 900000 - Date.now();
  if (remaining < 4000) await wait(remaining+10);
  const slot = slotAt(Date.now());
  const key = 'veldio:editorial:quarter:' + slot;
  assert.equal(await client.exists(key),0);
  const post = (runId,token=secret,sha=revision) => fetch(url+'/editorial-quarter',{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({revision:sha,runId,slot}), signal:AbortSignal.timeout(5000)
  });
  assert.equal((await post(1,'wrong')).status,401);
  assert.equal((await post(2,secret,'b'.repeat(40))).status,409);
  assert.equal(await client.exists(key),0);
  const decisions = await Promise.all(Array.from({length:10},async (_,i)=>{
    const response = await post(i+1);
    assert.equal(response.status,200);
    return (await response.json()).decision;
  }));
  assert.equal(decisions.filter(d=>d==='claimed').length,1);
  assert.equal(decisions.filter(d=>d==='duplicate').length,9);
  assert.equal(await client.get(key),String(decisions.indexOf('claimed')+1));
  assert.ok(await client.ttl(key)>900);
});
