'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../sportmonks-context139'),M=require('../editorial-match55');
const now=Date.parse('2026-12-03T20:00:00Z'),identity={seasonId:1,stageId:2,roundId:3};
const table={data:Array.from({length:18},(_,i)=>({sport_id:1,league_id:72,season_id:1,stage_id:2,round_id:3,group_id:null,participant_id:i+1,position:i+1,points:40-i}))};
const fixture={id:'sm-99',competition:'eredivisie',round:'Speelronde 15',standingIdentity:identity,status:'FT',regularTimeFinal:true,resultSource:'Sportmonks Football API',resultExpiresAt:now+3600000,date:new Date(now-3600000).toISOString(),home:{id:'sm-17',name:'Ajax'},away:{id:'sm-1',name:'PSV'},goals:{home:0,away:2},halfTime:{home:0,away:1}};
test('139B official complete round table, cached per round, reconstructable evidence',async()=>{
 let calls=0;
 const reader=S.createStandingReader({token:'test',clock:()=>now,fetcher:async(url,opts)=>{calls++;assert.ok(!url.includes('test'));assert.equal(opts.headers.Authorization,'test');return Response.json(table);},sourceBody:r=>r.text()});
 const [f]=await reader.enrich([fixture],'eredivisie');
 assert.equal(f.verifiedRoundStanding139.home.position,17);
 const record=M.candidate(f,now);
 assert.ok(record.verifiedFacts.some(x=>x.includes('Ajax staat in de ranglijst van speelronde 15')&&x.includes('plaats 17')));
 assert.equal(M.matchesRegistration(record,[f],now),true);
 assert.equal(M.matchesRegistration({...record,verifiedFacts:record.verifiedFacts.map(x=>x.replace('plaats 17','plaats 16'))},[f],now),false);
 assert.equal(M.matchesRegistration(record,[fixture],now),false);
 await reader.enrich([fixture],'eredivisie');assert.equal(calls,1);
});
test('139B wrong season, group, rank duplication and missing team fail closed',()=>{
 for(const bad of [{data:table.data.slice(1)},{data:table.data.map((r,i)=>i===0?{...r,season_id:9}:r)},{data:table.data.map((r,i)=>i===0?{...r,group_id:2}:r)},{data:table.data.map((r,i)=>i===0?{...r,position:2}:r)}])assert.equal(S.parseStandings(bad,identity,'eredivisie'),null);
});
test('139B formations require complete eleven players for both clubs and matching fixture',()=>{
 const row={id:99,formations:[{fixture_id:99,participant_id:17,location:'home',formation:'4-3-3'},{fixture_id:99,participant_id:1,location:'away',formation:'4-4-2'}],
 lineups:[17,1].flatMap((team,j)=>Array.from({length:11},(_,i)=>({fixture_id:99,team_id:team,type_id:11,player_id:j*11+i+1,player_name:'Speler Test'})))};
 const c=S.lineupContext(row,17,1);
 assert.equal(c.verifiedLineups139.home.starters.length,11);
 assert.ok(S.factsFor({...fixture,...c},'Eredivisie').some(f=>f.includes('4-3-3 voor Ajax')));
 assert.deepEqual(S.lineupContext({...row,lineups:row.lineups.slice(1)},17,1),{});
 assert.deepEqual(S.lineupContext({...row,formations:[{...row.formations[0],fixture_id:100},row.formations[1]]},17,1),{});
});
