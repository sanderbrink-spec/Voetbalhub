'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {evidenceIssues}=require('../editorial-facts');
const g=require('../editorial-match-guidance133');
const match={homeTeam:'PSV',awayTeam:'Club Atlético de Madrid',homeScore:1,awayScore:1};
const record={articleKind:'score_update',match,verifiedFacts:['PSV – Club Atlético de Madrid eindigde in 1-1.','Champions League, competitiefase, gespeeld op 2026-12-09.','Ruststand 0-1.']};
const draft={headline:'Gelijkspel voor PSV tegen Atlético Madrid',standfirst:'Het duel met Atlético Madrid eindigde in een gelijkspel.',body:['De ruststand was 0-1 in de ontmoeting tussen beide clubs.']};
const names=(facts,m,d=draft)=>evidenceIssues(d,facts,m).filter(x=>x.startsWith('Controleer namen'));
test('141B1 exact registered club alias requires both participant and literal official name',()=>{
 assert.deepEqual(names(record.verifiedFacts,match),[]);
 assert.ok(names(['PSV speelde een wedstrijd.'],match).some(x=>x.includes('Atlético Madrid')));
 assert.ok(names(record.verifiedFacts,null).some(x=>x.includes('Atlético Madrid')));
 assert.ok(names(record.verifiedFacts,{...match,awayTeam:'Real Madrid CF'}).some(x=>x.includes('Atlético Madrid')));
 assert.ok(names(record.verifiedFacts,match,{...draft,body:['De trainer Fictus Verzon sprak.']}).some(x=>x.includes('Fictus Verzon')));
});
test('141B1 typed score context is backed by exact registered result and half-time facts',()=>{
 const context=g.verifiedScoreContext(record);
 assert.deepEqual(context.final,{home:1,away:1,factId:'F1'});
 assert.deepEqual(context.halfTime,{home:0,away:1,factId:'F3',leadingTeam:'Club Atlético de Madrid'});
 assert.equal(g.writerPacket(record).verifiedScoreContext.halfTime.leadingTeam,match.awayTeam);
 assert.equal(g.verifiedScoreContext({...record,match:{...match,awayTeam:'Other'}}),null);
 assert.equal(g.verifiedScoreContext({...record,verifiedFacts:record.verifiedFacts.slice(0,2)}).halfTime,undefined);
 assert.equal(g.verifiedScoreContext({...record,verifiedFacts:[...record.verifiedFacts,'Ruststand 1-0.']}).halfTime,undefined);
 assert.equal(g.verifiedScoreContext({...record,verifiedFacts:[...record.verifiedFacts.slice(0,2),'Ruststand 0-2.']}).halfTime,undefined);
 const homeLead={...record,verifiedFacts:[...record.verifiedFacts.slice(0,2),'Ruststand 1-0.']};
 assert.equal(g.verifiedScoreContext(homeLead).halfTime.leadingTeam,'PSV');
 const draw={...record,verifiedFacts:[...record.verifiedFacts.slice(0,2),'Ruststand 0-0.']};
 assert.equal(g.verifiedScoreContext(draw).halfTime.leadingTeam,null);
});
test('141B1 compact lead evidence cannot be allocated again to body',()=>{
 const rich={...record,verifiedFacts:[...record.verifiedFacts,'Volgens de Sportmonks-contextregistratie: PSV heeft 3 wedstrijden op rij niet gewonnen.']};
 const plan=g.compactNewsAssignment(rich);
 assert.ok(plan.leadFactIds.includes('F4'));
 assert.ok(plan.bodySections.every(section=>section.factIds.every(id=>!plan.leadFactIds.includes(id))));
 for(const prompt of [g.writingPrompt(record),g.revisionPrompt(record)]){
  assert.match(prompt,/geen tweede alinea/i);
  assert.match(prompt,/geen nieuwe journalistieke inhoud/i);
  assert.match(prompt,/verifiedScoreContext/);
 }
});
