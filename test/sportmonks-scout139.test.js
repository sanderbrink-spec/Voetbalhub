'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../sportmonks-scout139');
const now=Date.parse('2026-12-03T20:00:00Z');
const transfer={id:1,sport_id:1,completed:true,career_ended:false,player_id:3,from_team_id:4,to_team_id:5,type_id:219,date:'2026-12-03',player:{id:3,name:'Speler Een'},fromTeam:{id:4,name:'Ajax'},toTeam:{id:5,name:'PSV'},amount:1000000};
test('139C transfer signal only, exact IDs, no fee, no unconfirmed or stale transfer',async()=>{
 const result=await S.fetchTransfers({token:'test',now,fetcher:async(url,opt)=>{assert.equal(new URL(url).searchParams.has('api_token'),false);assert.equal(opt.headers.Authorization,'test');return Response.json({data:[transfer,{...transfer,id:2,completed:false},{...transfer,id:3,date:'2026-11-01'},{...transfer,id:4,toTeam:{id:99,name:'PSV'}}],pagination:{has_more:true}});}});
 assert.equal(result.signals.length,1);assert.equal(result.complete,false);
 assert.equal(result.signals[0].publicationAllowed,false);assert.equal(result.signals[0].verified,false);
 assert.equal(Object.hasOwn(result.signals[0],'amount'),false);
 assert.equal(S.safeSignals(result,now).length,1);
});
const absence={fixture_id:8,participant_id:4,player_id:3,sideline_id:10,type_id:561,player:{id:3,sport_id:1,name:'Speler Een'},sideline:{id:10,player_id:3,team_id:4,type_id:561,category:'suspension',start_date:'2026-12-01',end_date:null,completed:false}};
const row={id:8,sidelined:[absence],lineups:[],events:[]};
test('139C exact fixture and club absence, no prognosis or unsupported injury reason',()=>{
 const c=S.absenceContext(row,4,5,now);
 assert.equal(c.verifiedAbsences139[0].kind,'suspension');
 assert.match(S.absenceFacts({...c,home:{name:'Ajax'},away:{name:'PSV'}})[0],/schorsing/);
 for(const a of [{...absence,fixture_id:9},{...absence,player:{...absence.player,id:9}},{...absence,sideline:{...absence.sideline,category:'doubtful'}},{...absence,sideline:{...absence.sideline,end_date:'2026-12-02'}}])
  assert.deepEqual(S.absenceContext({...row,sidelined:[a]},4,5,now),{});
 assert.deepEqual(S.absenceContext({...row,events:[{player_id:3}]},4,5,now),{});
});
