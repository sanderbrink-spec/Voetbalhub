'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-desk-model');
const guidance=require('../editorial-match-guidance133');
const settled={
 articleKind:'score_update',
 draft:{
  headline:'Beslissend doelpunt geeft Willem II 1-0 tegen Feyenoord',
  standfirst:'Willem II behaalt een 1-0 zege op Feyenoord in speelronde 15 van de Eredivisie.',
  body:[
   'In de 39e minuut scoorde Devin Haen voor Willem II, waarmee hij de wedstrijd op 5 december 2026 opende; de ruststand bleef 1-0.',
   'Beide teams schoten even vaak, 18 per kant, maar Willem II had zes schoten op doel tegenover vijf van Feyenoord.'
  ]
 }
};
const guard=/Statistiekenlijst: een cijferalinea/;
test('published Willem II paragraph does not pass either shared match gate',()=>{
 assert.match(desk.matchNarrativeIssues(settled).join(' '),guard);
 assert.match(desk.publicationIssues({...settled,review:{journalism:100,reliability:100}}).join(' '),guard);
});
test('one measurement or a few nonnumeric statistical sentences still cannot replace the story',()=>{
 for(const articleKind of ['score_update','match_report']){
  for(const sentence of ['Beide teams kwamen tot negen doelpogingen.','Beide ploegen hadden evenveel balbezit.','Het bleef 1-0. Willem II had meer schoten dan Feyenoord.']){
   assert.match(desk.matchNarrativeIssues({articleKind,draft:{...settled.draft,body:[sentence]}}).join(' '),guard);
  }
 }
});
test('an optional comparison can support a football moment or verified stakes',()=>{
 for(const adjacent of [settled.draft.body[0],'De zege beëindigde voor Willem II een reeks van veertien duels zonder overwinning.']){
  assert.doesNotMatch(desk.matchNarrativeIssues({...settled,draft:{...settled.draft,body:[adjacent+' '+settled.draft.body[1]]}}).join(' '),guard);
 }
 assert.deepEqual(desk.matchNarrativeIssues({...settled,articleKind:'preview'}),[]);
});
test('a bare stats paragraph is not assigned and a stats rejection strips writer cards',()=>{
 const record={articleKind:'score_update',verifiedFacts:['Willem II – Feyenoord eindigde in 1-0.','Volgens de Sportmonks-wedstrijdregistratie viel in minuut 39 een doelpunt van Devin Haen, waarna de stand 1-0 was.','Sportmonks registreerde voor Willem II 18 en voor Feyenoord 18 bij schoten.']};
 assert.equal(guidance.paragraphPlan(record).body.length,1);
 assert.equal(guidance.compactNewsAssignment(record).bodySections.length,1);
 assert.ok(!guidance.writerPacket(record,'Statistiekenlijst: een cijferalinea mag niet op zichzelf staan').verifiedFacts.some(f=>f.startsWith('Sportmonks registreerde')));
});
