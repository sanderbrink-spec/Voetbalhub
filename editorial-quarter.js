'use strict';
const {withDeadline} = require('./runtime-health');
const quarter = 900000;
const offset = 480000;

function slotAt(ms) {
  return Math.floor((ms - offset) / quarter) * quarter + offset;
}

async function claim(client, body, revision, now = Date.now()) {
  if (!revision || body?.revision !== revision) return [409, {error:'revision_mismatch'}];
  const slot = slotAt(now);
  if (body.slot !== slot || !/^[1-9]\d{0,19}$/.test(String(body.runId))) {
    return [400, {error:'invalid_slot_or_run'}];
  }
  if (!client?.isReady) return [503, {error:'storage_unavailable'}];
  try {
    // All revisions and both trigger types share the same Redis key.
    const result = await withDeadline(() => client.set(
      'veldio:editorial:quarter:' + slot, String(body.runId), {NX:true, EX:3600}
    ), 3000);
    if (result === 'OK') return [200, {slot, decision:'claimed'}];
    if (result === null) return [200, {slot, decision:'duplicate'}];
  } catch {
    // A timeout can follow a successful write. Never retry or release the key.
  }
  return [503, {error:'storage_uncertain'}];
}

async function requestClaim(env, fetcher = fetch, clock = Date.now) {
  const slot = slotAt(clock());
  if (!env.HUB_API_SECRET) throw new Error('Missing API secret');
  const response = await fetcher('https://voetbalhub-redactie.onrender.com/editorial-quarter', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(8000),
    headers:{Authorization:'Bearer ' + env.HUB_API_SECRET, 'Content-Type':'application/json'},
    body:JSON.stringify({revision:env.GITHUB_SHA, runId:env.GITHUB_RUN_ID, slot})
  });
  if (!response.ok) throw new Error('Quarter claim failed: HTTP ' + response.status);
  const data = await response.json();
  if (data.slot !== slot || slotAt(clock()) !== slot ||
      !['claimed','duplicate'].includes(data.decision)) throw new Error('Invalid or expired quarter claim');
  return data;
}

if (require.main === module) {
  requestClaim(process.env).then(({decision, slot}) => {
    const fs = require('node:fs');
    fs.mkdirSync('.automatic-output', {recursive:true});
    fs.writeFileSync('.automatic-output/quarter.json', JSON.stringify({decision, slot}));
    console.log('Editorial quarter', new Date(slot).toISOString(), decision);
    fs.appendFileSync(process.env.GITHUB_OUTPUT, 'decision=' + decision + '\n');
  }).catch(error => {
    console.error('::error::' + error.message);
    process.exitCode = 1;
  });
}
module.exports = {slotAt, claim, requestClaim};
