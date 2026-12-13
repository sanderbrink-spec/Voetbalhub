'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {candidate,verifiedComebackFact}=require('../editorial-match55');
const guide=require('../editorial-match-guidance133');
const now=Date.parse('2026-11-09T15:00:00Z');
const timeline=[
 {minute:2,extra:0,home:0,away:1,player:'Jacob Ondrejka',kind:'goal'},
 {minute:9,extra:0,home:1,away:1,player:'Mexx Meerdink',kind:'goal'},
 {minute:47,extra:0,home:1,away:2,player:'Brynjólfur Willumsson',kind:'goal'},
 {minute:54,extra:0,home:1,away:3,player:'Thom van Bergen',kind:'goal'},
 {minute:61,extra:0,home:2,away:3,player:'Ayoub Oufkir',kind:'goal'},
 {minute:76,extra:0,home:3,away:3,player:'Mateo Chávez',kind:'goal'},
 {minute:90,extra:1,home:4,away:3,player:'Mexx Meerdink',kind:'penalty'}
];
function fixture(goalTimeline=timeline){return {
 id:'sm-19714593',competition:'eredivisie',resultSource:'Sportmonks Football API',
 resultExpiresAt:now+3600000,status:'FT',date:'2026-11-08T15:45:00Z',
 home:{name:'AZ Alkmaar'},away:{name:'FC Groningen'},goals:{home:4,away:3},
 halfTime:{home:1,away:1},round:'Speelronde 12',goalTimeline
};}
test('exact complete 4-3 timeline proves the two-goal comeback as derived, transparently attributed evidence',()=>{
 const record=candidate(fixture(),now);
 assert.equal(record.articleKind,'match_report');
 const fact=record.verifiedFacts.find(x=>/achterstand/.test(x));
 assert.ok(fact);
 assert.match(fact,/1-3-achterstand in minuut 54/);
 assert.match(fact,/AZ Alkmaar omgebogen naar een 4-3-zege/);
 const plan=guide.paragraphPlan(record);
 assert.equal(plan.format,'rich');
 assert.ok(plan.body[2].factIds.some(id=>record.verifiedFacts[Number(id.slice(1))-1]===fact));
 assert.equal(plan.events,7);
 assert.match(guide.writingPrompt(record),/Gebruik NOOIT een berekend tijdsverschil/);
 assert.match(guide.revisionPrompt(record),/verificatieproces niet in kop, intro of lopende artikeltekst/);
});
test('no comeback context when chronology is tampered, incomplete, or does not prove a victory following a deficit',()=>{
 const match={homeTeam:'AZ Alkmaar',awayTeam:'FC Groningen'};
 assert.equal(verifiedComebackFact(timeline.slice(0,6),match,4,3),null);
 assert.equal(verifiedComebackFact(timeline.map((e,i)=>i===4?{...e,home:3}:e),match,4,3),null);
 assert.equal(verifiedComebackFact([...timeline].reverse(),match,4,3),null);
 const noTwoGoalDeficit=[
  {minute:1,home:0,away:1},{minute:10,home:1,away:1},
  {minute:20,home:2,away:1},{minute:30,home:2,away:2},
  {minute:40,home:3,away:2}
 ];
 assert.match(verifiedComebackFact(noTwoGoalDeficit,match,3,2),/AZ Alkmaar een 0-1-achterstand omgebogen in een 3-2-zege/);
 assert.equal(verifiedComebackFact(noTwoGoalDeficit.slice(0,4),match,2,2),null);
 assert.equal(verifiedComebackFact([{minute:1,home:1,away:0},{minute:80,home:2,away:0}],match,2,0),null);
});
test('late penalty keeps source minute rather than fabricating interval between goals',()=>{
 const fact=verifiedComebackFact(timeline,{homeTeam:'AZ Alkmaar',awayTeam:'FC Groningen'},4,3);
 assert.match(fact,/minuut 54/);
 assert.doesNotMatch(fact,/minuten later|daarna/i);
});
test('Almere dossier: exact eight prior goal facts support a 0–1 to 6–2 comeback, not unrelated claims',()=>{
 const {draft,verifiedFacts}=require('./fixtures/almere-vvv-match-story.json');
 const {evidenceIssues}=require('../editorial-facts');
 const match={homeTeam:'Almere City',awayTeam:'VVV-Venlo',homeScore:6,awayScore:2,playedAt:'2026-12-11'};
 const events=verifiedFacts.flatMap(s=>{
  const m=/minuut (\d+)(?:\+(\d+))? .*waarna de stand (\d+)-(\d+) was/.exec(s);
  return m?[{minute:+m[1],extra:+(m[2]||0),home:+m[3],away:+m[4]}]:[];
 });
 assert.equal(events.length,8);
 assert.deepEqual(events.slice(0,4).map(x=>[x.home,x.away]),[[0,1],[1,1],[2,1],[3,1]]);
 assert.ok(evidenceIssues(draft,verifiedFacts,match).some(x=>x.includes('achterstand of comeback')));
 const derived=verifiedComebackFact(events,match,6,2);
 assert.match(derived,/0-1-achterstand.*6-2-zege/);
 assert.doesNotMatch(derived,/minuut/);
 assert.ok(!evidenceIssues(draft,[...verifiedFacts,derived],match).some(x=>x.includes('achterstand of comeback')));
});
