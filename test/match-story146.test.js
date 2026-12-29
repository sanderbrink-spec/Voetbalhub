'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const guidance=require('../editorial-match-guidance133');
const desk=require('../editorial-desk-model');
const fixture={articleKind:'score_update',match:{homeTeam:'Club A',awayTeam:'Club B',homeScore:0,awayScore:0},verifiedFacts:[
 'Club A – Club B eindigde in 0-0.',
 'Premier League, speelronde 18, gespeeld op 2026-12-27.',
 'Ruststand 0-0.',
 'Sportmonks registreerde voor Club A 12 en voor Club B 18 bij schoten.',
 'Sportmonks registreerde voor Club A 2 en voor Club B 7 bij schoten op doel.',
 'Volgens de Sportmonks-contextregistratie: Club A staat in de ranglijst van speelronde 18 van de Premier League op plaats 5 met 32 punten.',
 'Volgens de Sportmonks-analysegegevens: Op 2026-03-01 eindigde een eerdere ontmoeting tussen Club A en Club B in 3-3 in de Premier League.'
]};
test('draw: choose shots on target, use the earlier result as a contrast and separate the table',()=>{
 const packet=guidance.writerPacket(fixture);
 assert.equal(packet.editorialAngleTraining.selected.angle,'schotverschil_zonder_zege');
 assert.match(packet.editorialAngleTraining.selected.question,/Club B noteerde meer schoten op doel dan Club A/);
 assert.deepEqual(packet.paragraphPlan.lead,['F1','F4']);
 assert.deepEqual(packet.writerFactMap[3],{writerFactId:'F4',reviewFactId:'F5'});
 assert.deepEqual(packet.paragraphPlan.body.map(x=>x.factIds),[['F6'],['F5']]);
 assert.equal(packet.verifiedFacts.some(x=>x.endsWith('bij schoten.')),false);
});
test('ignore reversed clubs and small differences; honour recovery omission',()=>{
 for(const card of ['Sportmonks registreerde voor Club B 2 en voor Club A 7 bij schoten op doel.',
 'Sportmonks registreerde voor Club A 1 en voor Club B 2 bij schoten op doel.']){
  const p=guidance.writerPacket({...fixture,verifiedFacts:[...fixture.verifiedFacts.slice(0,3),card]});
  assert.notEqual(p.editorialAngleTraining.selected.angle,'schotverschil_zonder_zege');
 }
 assert.ok(!guidance.writerPacket(fixture,'Statistiekenlijst').verifiedFacts.some(x=>x.startsWith('Sportmonks registreerde')));
});
test('penalty takes priority, unequal shots do not support invented chances',()=>{
 const p=guidance.writerPacket({...fixture,verifiedFacts:[...fixture.verifiedFacts,'Volgens de Sportmonks-wedstrijdregistratie miste Speler Een een strafschop in minuut 83.']});
 assert.equal(p.editorialAngleTraining.selected.angle,'gemiste_strafschop_bij_gelijkspel');
 assert.match(guidance.writingPrompt(fixture),/verzonnen kansen/);
});
test('reject empty rhetoric and repetition instead of penalising an uneventful score itself',()=>{
 const bad=desk.matchNarrativeIssues({...fixture,draft:{standfirst:'In speelronde 18 bleef de stand 0-0.',body:['De wedstrijd kende weinig hoogtepunten. Ook bij rust stond het 0-0.']}});
 assert.equal(bad.length,3);
 assert.deepEqual(desk.matchNarrativeIssues({...fixture,draft:{standfirst:'Club B schoot 7 keer op doel en Club A 2 keer. Het bleef 0-0.',body:['Een eerdere ontmoeting tussen beide ploegen eindigde nog in 3-3.']}}),[]);
});
const correction=require('../editorial-draw146');
const original={id:correction.id,status:'published',matchId:'sm-19722030',articleKind:'score_update',match:{homeTeam:'Everton',awayTeam:'Manchester City',homeScore:0,awayScore:0,playedAt:'2026-12-27'},sources:[{url:'https://www.sportmonks.com/football-api/'}],
 standfirst:'Een ongewijzigde ruststand.',body:['Een wedstrijd met weinig hoogtepunten.','Eerder 3-3.'],verifiedFacts:[
 'Everton – Manchester City eindigde in 0-0.','Premier League, speelronde 18, gespeeld op 2026-12-27.',
 'Volgens de Sportmonks-contextregistratie: Everton staat in de ranglijst van speelronde 18 van de Premier League op plaats 13 met 19 punten.',
 'Volgens de Sportmonks-contextregistratie: Manchester City staat in de ranglijst van speelronde 18 van de Premier League op plaats 2 met 35 punten.',
 'Volgens de Sportmonks-analysegegevens: Op 2026-05-04 eindigde een eerdere ontmoeting tussen Everton en Manchester City in 3-3 in de Premier League.',
 ...correction.metrics]};
test('correct only reviewed copy, keep metadata and reject conflicting figures',async()=>{
 const revised=correction.prepare(original);
 assert.match(revised.standfirst,/58 procent balbezit/);
 assert.equal(revised.body.length,2);
 assert.equal(correction.prepare(revised),null);
 assert.equal(correction.prepare({...original,verifiedFacts:[...original.verifiedFacts,correction.metrics[0].replace('Everton 3','Everton 8')]}),null);
 let writes=0;
 const raw=JSON.stringify(original);
 await correction.apply({mGet:async()=>[raw,null]},async(c,key,archive,prior,next)=>{
  assert.equal(prior,raw); assert.equal(next.id,original.id);assert.match(archive,/revision:146/);writes++;return 1;
 });
 assert.equal(writes,1);
});
test('one contrast when the side with more possession shoots on target less frequently',()=>{
 const packet=guidance.writerPacket(original);
 assert.deepEqual(packet.compactNewsAssignment.leadFactIds,['F1','F6','F7']);
 assert.match(packet.editorialAngleTraining.selected.question,/Manchester City had meer balbezit, maar Everton/);
 assert.equal(guidance.writerPacket(original,'',true).verifiedFacts.some(f=>f.includes('balbezit')),false);
});
