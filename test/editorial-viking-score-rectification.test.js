'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {prepareVikingScore}=require('../editorial-revisions64');
const original={
  "id": "7069b85c-e90c-5027-a52c-bef9ba1fb40f",
  "matchId": "fd-cl-575414",
  "headline": "Viking FK en Feyenoord Rotterdam spelen gelijk in Champions League",
  "standfirst": "De wedstrijd tussen Viking FK en Feyenoord Rotterdam eindigde in 3-3, met een ruststand van 2-1 in de competitiefase van de Champions League.",
  "body": [
    "De wedstrijd in de Champions League tussen Viking FK en Feyenoord Rotterdam kende een ruststand van 2-1, waarna beide teams in de tweede helft nog twee keer scoorden.",
    "Uiteindelijk eindigde het duel in een 3-3 gelijkspel, waarmee geen van beide ploegen de volle winst pakte in deze competitiefase.",
    "Football data provided by the Football-Data.org API"
  ],
  "match": {
    "homeTeam": "Viking FK",
    "awayTeam": "Feyenoord Rotterdam",
    "homeScore": 3,
    "awayScore": 3,
    "playedAt": "2026-12-08"
  },
  "articleKind": "score_update",
  "status": "published",
  "publishedAt": "2026-12-08T19:50:18.590Z",
  "imageUrl": "https://voetbalhub-redactie.onrender.com/stadium116/neutral-football.webp",
  "exemplarReviewHash": "7ad368bdc0bfa42fe05c6ab03a349a434ff57906f68a56aa22ddc19f2773601e",
  "journalismScore": 85,
  "reliabilityScore": 100,
  "verifiedFacts": [
    "Viking FK – Feyenoord Rotterdam eindigde in 3-3.",
    "Champions League, competitiefase, gespeeld op 2026-12-08.",
    "Ruststand 2-1."
  ],
  "sources": [
    {
      "url": "https://www.football-data.org/"
    }
  ]
};
const time='2026-12-08T20:18:00.000Z';
test('one reviewed Viking correction replaces every contradictory public field and retains the original ID',()=>{
 const next=prepareVikingScore(original,time);
 assert.equal(next.id,original.id);
 assert.equal(next.publishedAt,original.publishedAt);
 assert.equal(next.imageUrl,original.imageUrl);
 assert.deepEqual([next.match.homeScore,next.match.awayScore],[3,2]);
 assert.match(next.headline,/3-2/);
 assert.match(next.standfirst,/afgekeurd wegens hands/);
 assert.match(next.body.at(-1),/^Rectificatie:/);
 assert.ok(!JSON.stringify(next.verifiedFacts).includes('3-3'));
 assert.equal(next.reliabilityScore,undefined);
 assert.equal(prepareVikingScore(next,time),null);
});
test('refuse adjacent article and changed source revision',()=>{
 assert.equal(prepareVikingScore({...original,id:'different'},time),null);
 assert.equal(prepareVikingScore({...original,match:{...original.match,awayScore:2}},time),null);
 assert.equal(prepareVikingScore({...original,body:['Another already edited version.']},time),null);
});
