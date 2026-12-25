'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EditorialQueue}=require('../editorial-production45');
const {summarizeQueue105A}=require('../editorial-recovery136');
const {expireArtworkRetries}=require('../scripts/editorial-artwork-expiry142');
const now=Date.parse('2026-12-25T21:51:13Z'),hour=3600000;
function result(n,patch={}){
 return {matchId:'sm-'+n,dossierIdentity:'match:sm-'+n,status:'retry',attempts:1,
  eventPublishedAt:now-120*hour,createdAt:now-119*hour,updatedAt:now-100*hour,
  nextAttemptAt:now-94*hour,failureStage:'artwork',failureCategory:'missing_approved_artwork',
  reason:'awaiting_approved_artwork',...patch};
}
test('a quiet round closes eleven expired results once without writing or approving a story',()=>{
 const rows=Array.from({length:11},(_,i)=>result(i+1));
 const q=new EditorialQueue(rows);
 assert.equal(summarizeQueue105A(rows,now).uniqueArtworkDossiers,11);
 assert.deepEqual(expireArtworkRetries(q,now,72,new Set()),rows.map(r=>r.matchId));
 assert.equal(summarizeQueue105A(rows,now).awaitingApprovedArtwork,0);
 assert.ok(rows.every(r=>r.status==='skipped'&&r.reason==='expired_story'&&r.attempts===1&&
  r.artworkExpiry142.previousReason==='awaiting_approved_artwork'&&!q.due(r,now)));
 assert.deepEqual(expireArtworkRetries(q,now+hour,72,new Set()),[]);
});
test('leave active, ambiguous, protected and unrelated records untouched',()=>{
 const rows=[{}, {status:'review'},{status:'published'},{failureStage:'generation'},
  {failureCategory:'provider_quota'},{reason:'other'},{checkpoint:{encrypted:true}},
  {clubPreviewId:'sm-22'},{previewKickoff:now+hour},{dossierIdentity:'match:sm-999'},
  {eventPublishedAt:null},{eventPublishedAt:1700000000},{eventPublishedAt:now+1},
  {updatedAt:now+1},{createdAt:now-122*hour},{nextAttemptAt:now+1},
  {eventPublishedAt:now-72*hour,createdAt:now-71*hour,updatedAt:now-10*hour,nextAttemptAt:now-hour},
  {eventPublishedAt:now-50*hour,createdAt:now-49*hour,updatedAt:now-10*hour,nextAttemptAt:now-hour}
 ].map((patch,i)=>result(i+1,patch));
 const before=structuredClone(rows);
 assert.deepEqual(expireArtworkRetries(new EditorialQueue(rows),now,72,new Set(['sm-1'])),[]);
 assert.deepEqual(rows,before);
});
test('invalid configuration and missing observations cannot close jobs',()=>{
 const q=new EditorialQueue([result(1)]);
 for(const hours of [0,-1,NaN,undefined,'72'])assert.deepEqual(expireArtworkRetries(q,now,hours,new Set()),[]);
 assert.deepEqual(expireArtworkRetries(q,now,72),[]);
 assert.deepEqual(expireArtworkRetries(q,NaN,72,new Set()),[]);
 assert.equal(q.records[0].status,'retry');
});
