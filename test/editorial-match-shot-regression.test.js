'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {evidenceIssues,audit}=require('../editorial-facts');
const samples=require('./fixtures/saved-match-shot-claims.json');
const heerenveen=samples.find(v=>v.match.homeTeam==='SC Heerenveen');
const everton=samples.find(v=>v.match.homeTeam==='Everton');
const check=(sample,body,facts=sample.verifiedFacts)=>evidenceIssues({...sample,body:body??sample.body},facts,sample.match).filter(i=>i.startsWith('Wedstrijdstatistiek wijkt af'));
test('real production drafts cannot pass total shots off as shots on target',()=>{
 assert.match(check(heerenveen).join(),/sc heerenveen: 6 schoten op doel/);
 assert.match(check(everton).join(),/fulham: 6 schoten op doel/);
});
test('correct full-match total and on-target counts are accepted',()=>{
 assert.deepEqual(check(heerenveen,['SC Heerenveen noteerde 17 schoten. SC Heerenveen schoot zes keer op doel. Go Ahead Eagles had 3 schoten op doel.']),[]);
 assert.deepEqual(check(everton,['Everton bracht 20 schoten uit, terwijl Fulham 6 keer op doel schoot.']),[]);
});
test('another club’s shot figures are not valid evidence',()=>{
 assert.equal(check(heerenveen,['SC Heerenveen had 9 schoten. Go Ahead Eagles noteerde 6 doelpogingen op doel.']).length,2);
});
test('different periods and qualified or non-explicit claims are not compared to the full match',()=>{
 for(const s of ['SC Heerenveen schoot 3 keer op doel na rust.','SC Heerenveen noteerde 9 schoten in de eerste helft.','SC Heerenveen schoot minstens 3 keer op doel.','De thuisploeg schoot 3 keer op doel.'])assert.deepEqual(check(heerenveen,[s]),[]);
});
test('conflicting or wrong-team evidence cannot establish an expected value',()=>{
 const f=heerenveen.verifiedFacts;
 const conflict='Sportmonks registreerde voor SC Heerenveen 17 en voor Go Ahead Eagles 3 bij schoten op doel.';
 assert.deepEqual(check(heerenveen,null,[...f,conflict]),[]);
 const foreign='Sportmonks registreerde voor SC Heerenveen 9 en voor FC Utrecht 3 bij schoten op doel.';
 assert.deepEqual(check(heerenveen,null,[...f.filter(s=>!s.endsWith('bij schoten op doel.')),foreign]),[]);
});

test('publication fact audit rejects both real drafts despite affirmative fact check flags',()=>{
 for(const a of samples)assert.ok(audit({
  draft:a,match:a.match,articleKind:'match_report',verifiedFacts:a.verifiedFacts,
  sources:[{url:'https://www.sportmonks.com/football-api/'}],
  factChecks:{resultVerified:true,namesVerified:true,dateVerified:true,timelineVerified:true}
 }).some(i=>i.startsWith('Wedstrijdstatistiek wijkt af')));
});
