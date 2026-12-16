'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../sportmonks-football'),M=require('../editorial-match55');
const now=Date.parse('2026-12-03T20:00:00Z');
const fixture={id:1234,league_id:72,state_id:5,starting_at_timestamp:(now-3600000)/1000,
 participants:[{id:1,name:'Ajax',meta:{location:'home'}},{id:2,name:'PSV',meta:{location:'away'}}],
 scores:[{description:'CURRENT',score:{participant:'home',goals:1}},{description:'CURRENT',score:{participant:'away',goals:0}}],
 round:{name:'15'},events:[
  {fixture_id:1234,type_id:18,participant_id:1,player_id:3,related_player_id:4,player_name:'Speler Een',related_player_name:'Speler Twee',minute:60,sort_order:1},
  {fixture_id:1234,type_id:14,participant_id:1,player_id:3,player_name:'Speler Een',minute:85,sort_order:2,result:'1-0'}
 ]};
test('139A substitution of the winning scorer is verified and independently reconstructed',()=>{
 const f=S.parseFixture(fixture,'eredivisie',now);
 assert.equal(f.decisiveSubstitution.player,'Speler Een');
 const r=M.candidate(f,now);
 assert.ok(r.verifiedFacts.some(x=>x.includes('kwam Speler Een in minuut 60 voor Speler Twee bij Ajax')));
 assert.equal(M.matchesRegistration(r,[f],now),true);
 assert.equal(M.matchesRegistration({...r,verifiedFacts:r.verifiedFacts.map(x=>x.replace('Speler Twee','Speler Drie'))},[f],now),false);
});
test('139A no substitution claim on conflicting ID, fixture, team, time or rescinded event',()=>{
 for(const patch of [{player_id:99},{fixture_id:999},{team_id:2},{sort_order:3},{minute:90},{rescinded:true},{related_player_id:3}]){
  const f=S.parseFixture({...fixture,events:[{...fixture.events[0],...patch},fixture.events[1]]},'eredivisie',now);
  assert.equal(f.decisiveSubstitution,undefined);
 }
});
