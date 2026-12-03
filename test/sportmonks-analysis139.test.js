'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../sportmonks-analysis139'),M=require('../editorial-match55');
const now=Date.parse('2026-12-03T20:00:00Z');
const f={id:'sm-99',competition:'eredivisie',round:'Speelronde 15',standingIdentity:{seasonId:1,stageId:2,roundId:3},status:'FT',regularTimeFinal:true,resultSource:'Sportmonks Football API',resultExpiresAt:now+3600000,date:new Date(now-3600000).toISOString(),home:{id:'sm-17',name:'Ajax'},away:{id:'sm-1',name:'PSV'},goals:{home:0,away:2},halfTime:{home:0,away:1},verifiedLineups139:{away:{starters:[{id:500,name:'Speler Een'}]}}};
const old={id:88,sport_id:1,league_id:72,state_id:5,starting_at_timestamp:(now-90*86400000)/1000,participants:[{id:1,meta:{location:'home'}},{id:17,meta:{location:'away'}}],scores:[{fixture_id:88,participant_id:1,description:'CURRENT',score:{participant:'home',goals:3}},{fixture_id:88,participant_id:17,description:'CURRENT',score:{participant:'away',goals:1}}]};
const scorer={type_id:208,season_id:1,stage_id:2,season:{id:1,league_id:72},participant_type:'team',player_id:500,participant_id:1,player:{id:500,name:'Speler Een'},participant:{id:1},position:2,total:11};
test('139D use historical meeting and checked scorer in match evidence, not merely a report',async()=>{
 let calls=0;
 const reader=S.createReader({token:'test',clock:()=>now,fetcher:async(url,opt)=>{calls++;assert.equal(new URL(url).searchParams.has('api_token'),false);assert.equal(opt.headers.Authorization,'test');return Response.json({data:[url.includes('head-to-head')?old:scorer]});}});
 const [enriched]=await reader.enrich([f],'eredivisie');
 const record=M.candidate(enriched,now);
 assert.ok(record.verifiedFacts.some(x=>x.includes('tussen PSV en Ajax in 3-1')));
 assert.ok(record.verifiedFacts.some(x=>x.includes('11 doelpunten op plaats 2')));
 assert.equal(M.matchesRegistration(record,[enriched],now),true);
 assert.equal(M.matchesRegistration({...record,verifiedFacts:record.verifiedFacts.map(x=>x.replace('11 doelpunten','12 doelpunten'))},[enriched],now),false);
 await reader.enrich([f],'eredivisie');assert.equal(calls,2);
});
test('139D future match, wrong score participant, wrong season and different metric rejected',()=>{
 assert.deepEqual(S.priorMeetings({data:[{...old,starting_at_timestamp:now/1000}]},f),[]);
 assert.deepEqual(S.priorMeetings({data:[{...old,scores:[{...old.scores[0],participant_id:17},old.scores[1]]}]},f),[]);
 for(const x of [{...scorer,type_id:209},{...scorer,season_id:9},{...scorer,participant:{id:9}}])
 assert.deepEqual(S.parseScorers({data:[x]},f.standingIdentity,'eredivisie'),[]);
});
