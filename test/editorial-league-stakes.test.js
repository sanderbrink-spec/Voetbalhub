'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {attachLeagueStakes,isStakeFact}=require('../editorial-league-stakes');
const {candidate,matchesRegistration}=require('../editorial-match55');
const {editorialAngleTraining,paragraphPlan,paragraphChronologyIssues,writingPrompt,revisionPrompt}=require('../editorial-match-guidance133');
const now=Date.parse('2026-12-03T16:40:00Z');
const SOURCE='Sportmonks Football API';

function setup(){
 const standings=Array.from({length:20},(_,i)=>({rank:i+1,points:27-i,all:{played:13},team:{id:'sm-'+(i+1),name:'Club '+(i+1)}}));
 standings[16].team.name='Fulham';
 standings[18].team.name='Manchester United';
 standings[18].points=8;
 standings[12].team.name='Newcastle United';
 const side=standings[18].team;
 const fixtures=Array.from({length:13},(_,i)=>({
  id:'sm-'+(100+i),date:new Date(now-(13-i)*86400000).toISOString(),
  competition:'premierleague',status:'FT',regularTimeFinal:true,resultSource:SOURCE,resultExpiresAt:now+3600000,
  round:'Speelronde '+(i+1),home:standings[i].team,away:side,
  goals:{home:i<2?0:2,away:1}
 }));
 const fixture=fixtures.at(-1);
 fixture.halfTime={home:1,away:0};
 fixture.goalTimeline=[
  {kind:'goal',minute:30,player:'Harvey Barnes',home:1,away:0,scorerSide:'home'},
  {kind:'goal',minute:85,player:'Harvey Barnes',home:2,away:0,scorerSide:'home'},
  {kind:'goal',minute:88,player:'Luke Shaw',home:2,away:1,scorerSide:'away'}
 ];
 return {fixture,base:candidate(fixture,now),snapshot:{league:{id:39},status:'available',
  source:SOURCE,updatedAt:new Date(now).toISOString(),fixtures,standings}};
}

test('stand and 11-match run take precedence in first draft and rewrite',()=>{
 const {base,fixture,snapshot}=setup();
 const record=attachLeagueStakes(base,fixture,snapshot,now);
 assert.deepEqual(record.verifiedFacts.filter(isStakeFact),[
  'Gecontroleerde Premier League-context: Manchester United heeft 11 competitieduels op rij niet gewonnen.',
  'Gecontroleerde Premier League-context: Manchester United staat 19e met 8 punten uit 13 wedstrijden, in de degradatiezone. Fulham staat 17e met 11 punten en heeft 3 punten meer.'
 ]);
 const angle=editorialAngleTraining(record).selected;
 assert.equal(angle.angle,'geverifieerd_degradatiegevaar_bij_winloze_reeks');
 assert.deepEqual(paragraphPlan(record).lead,angle.ids);
 assert.match(writingPrompt(record),/VERPLICHT HOOFDVERHAAL/);
 assert.match(revisionPrompt(record),/VERPLICHT HOOFDVERHAAL/);
 const plain={headline:'Barnes klopt Manchester United met twee doelpunten',
  standfirst:'Newcastle United versloeg Manchester United met 2-1.',body:[]};
 assert.match(paragraphChronologyIssues(record,plain).join(' '),/degradatiegevaar ontbreken/);
 assert.deepEqual(paragraphChronologyIssues(base,plain),[]);
 const contextual={headline:'Elf duels zonder zege: degradatiegevaar voor Manchester United',
  standfirst:'Manchester United verloor met 2-1 bij Newcastle en staat na elf competitieduels zonder zege in de degradatiezone.',body:[]};
 assert.deepEqual(paragraphChronologyIssues(record,contextual),[]);
 assert.notDeepEqual(paragraphChronologyIssues(record,{...contextual,standfirst:contextual.standfirst.replace('elf','tien')}),[]);
 assert.notDeepEqual(paragraphChronologyIssues(record,{...contextual,headline:plain.headline}),[]);
});

test('server recomputes context and rejects altered premises; older drafts stay compatible',()=>{
 const {base,fixture,snapshot}=setup();
 const record=attachLeagueStakes(base,fixture,snapshot,now);
 assert.equal(matchesRegistration(base,[fixture],now),true);
 assert.equal(matchesRegistration(record,[fixture],now,snapshot),true);
 assert.equal(matchesRegistration(record,[fixture],now),false);
 assert.equal(matchesRegistration({...record,verifiedFacts:record.verifiedFacts.map(f=>f.replace('11 competitieduels','12 competitieduels'))},[fixture],now,snapshot),false);
});

test('absent, stale, incomplete and contradictory source material does not add context',()=>{
 for(const mutate of [
  s=>s.updatedAt='2026-12-03T12:00:00Z',
  s=>s.status='unavailable',
  s=>s.league.id=72,
  s=>s.standings.pop(),
  s=>s.standings[18].rank=18,
  s=>s.standings[18].all.played++,
  s=>s.fixtures.splice(4,1),
  s=>s.fixtures[4].resultSource='unverified',
  s=>s.fixtures[4].id=s.fixtures[3].id,
  s=>s.fixtures[4].date=s.fixtures[3].date,
  s=>s.fixtures[5].date='2026-12-03T16:00:00Z',
  s=>s.fixtures[10].goals={home:0,away:1},
  s=>s.fixtures[s.fixtures.length-1].goals={home:3,away:1}
 ]){
  const {base,fixture,snapshot}=setup();
  const recent=structuredClone(fixture);
  mutate(snapshot);
  assert.strictEqual(attachLeagueStakes(base,recent,snapshot,now),base);
 }
});
