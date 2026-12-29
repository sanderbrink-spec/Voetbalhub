'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createReader,createCentre}=require('../sportmonks-centre');
const {render}=require('../football-centre-page');
const {extraEnabled}=require('../sportmonks-football');
const opts=handler=>({sourceBody:r=>r.text(),token:'test-only',fetcher:async(url,config)=>{
 assert.equal(config.headers.Authorization,'test-only');
 const u=new URL(url);
 assert.equal(u.host,'api.sportmonks.com');
 assert.equal(u.searchParams.has('api_token'),false);
 const data=handler(u.pathname.slice(13),u);
 return data instanceof Response?data:Response.json({data});
}});
const game={id:77,season_id:4,league_id:72,starting_at:'2026-12-01 15:00:00',name:'A en B',participants:[{id:1,name:'A',meta:{location:'home'}},{id:2,name:'B',meta:{location:'away'}}],scores:['home','away'].map((participant,i)=>({description:'CURRENT',score:{participant,goals:1-i}}))};
const season={id:72,seasons:[{id:4,league_id:72,is_current:true,name:'2026/27'}]};
const fixtureData={'leagues/72':season,'schedules/seasons/4':[{rounds:[{fixtures:[game,{...game,league_id:8}]}]}],'fixtures/77':game};
const query=s=>new URLSearchParams(s);
test('season to game to club to confirmed transfer, with league isolation',async()=>{
 const paths=[];
 const page=createCentre(opts(p=>{
  paths.push(p);
  if(p==='teams/1')return {id:1,name:'A'};
  if(p==='transfers/teams/1'){
   const t={completed:true,from_team_id:1,to_team_id:2,fromTeam:{id:1,name:'A'},toTeam:{id:2,name:'B'},player_id:3,player:{id:3,name:'P'}};
   return [{...t,fromteam:t.fromTeam,toteam:t.toTeam,fromTeam:null,toTeam:null},{...t,completed:false}];
  }
  return fixtureData[p];
 }));
 const start=await page(query());
 assert.equal(start.rows.length,1);
 assert.equal(start.rows[0].stat,'1 – 0');
 const match=await page(query(start.rows[0].href));
 const team=await page(query(match.rows[1].href));
 const moves=await page(query(team.tabs.find(x=>x.label==='Transfers').href));
 assert.equal(moves.rows.length,1);
 assert.equal(moves.rows[0].title,'P');
 assert.ok(!paths.some(x=>x.includes('rumour')));
 assert.ok(!render(moves).includes('test-only'));
});
test('public input cannot choose a provider URL or arbitrary fixture',async()=>{
 const seen=[];
 const page=createCentre(opts(p=>{seen.push(p);return fixtureData[p];}));
 await assert.rejects(page(query('league=__proto__')));
 await page(query('ref=invalid&fixture=765&view=game'));
 assert.deepEqual(seen,['leagues/72','schedules/seasons/4']);
 assert.ok(!render({title:'<script>',rows:[{title:'<img>',detail:'<b>',stat:0}]}).includes('<img>'));
});
test('deduplicates requests and protects provider quota',async()=>{
 let calls=0;
 const read=createReader(opts(()=>{calls++;return Response.json({data:[1],rate_limit:{remaining:5}});}));
 await Promise.all([read('teams'),read('teams')]);
 await read('teams');
 await assert.rejects(read('leagues'));
 assert.equal(calls,1);
});
test('403 cached, 429 prevents more calls',async()=>{
 let n=0;
 const read=createReader(opts(()=>new Response('',{status:++n===1?403:429})));
 assert.equal(await read('teams'),null);
 assert.equal(await read('teams'),null);
 await read('players');
 await assert.rejects(read('fixtures'));
 assert.equal(n,2);
});
test('production opt-out remains available',()=>{
 const env={RENDER_SERVICE_ID:'srv-dbdn1duq1p3s73965iq0'};
 assert.equal(extraEnabled(env),true);
 assert.equal(extraEnabled({...env,SPORTMONKS_EDITORIAL_EXTRA_REQUESTS:'false'}),false);
 assert.equal(extraEnabled({}),false);
});
test('empty live window is distinct from an outage',async()=>{
 const page=createCentre(opts(p=>p==='livescores/inplay'?[]:fixtureData[p]));
 const start=await page(query());
 const live=await page(query(start.nav.find(x=>x.label==='Nu live').href));
 assert.match(live.notice,/Geen livewedstrijd/);
});
test('separates forecast, structured facts and observed ball positions',async()=>{
 const page=createCentre(opts(p=>p==='fixtures/77'?{...game,
  matchfacts:[{fixture_id:77,type:{name:'Reeks'},participant:'away',data:{all:{streak:3,matches:6}}}],
  predictedlineups:[{fixture_id:77,team_id:1,player_name:'P',player_id:3},{fixture_id:78,team_id:1,player_name:'Q'}],
  ballcoordinates:[{fixture_id:77,x:'0.29'},{fixture_id:77,x:'0.35'},{fixture_id:78,x:'0.7'}]
 }:fixtureData[p]));
 const main=await page(query());
 const match=await page(query(main.rows[0].href));
 const visit=label=>page(query(match.tabs.find(t=>t.label===label).href));
 const forecast=await visit('Verwachte opstelling');
 assert.match(forecast.notice,/Prognose/);
 assert.equal(forecast.rows.length,1);
 assert.equal(forecast.rows[0].detail,'A');
 const facts=await visit('Wedstrijdfeiten');
 assert.equal(facts.rows[0].detail,'B');
 assert.match(facts.rows[0].stat,/streak 3/);
 const ball=await visit('Balposities');
 assert.deepEqual(ball.rows.map(x=>x.stat),['50%','50%','0%']);
});
test('cup fallback shows only scheduled games, never invents progression',async()=>{
 const page=createCentre(opts(p=>{
  if(p==='leagues/78')return {id:78,seasons:[{id:4,league_id:78,is_current:true}]};
  if(p==='schedules/seasons/4')return [{fixtures:[game,{...game,league_id:78,id:78}]}];
  return [];
 }));
 const start=await page(query('league=knvbbeker'));
 const cup=await page(query(start.nav.find(x=>x.label==='Bekerschema').href));
 assert.equal(cup.rows.length,1);
 assert.equal(cup.coverage.bracket,0);
 assert.match(cup.notice,/per ronde/);
});
test('derived facts only show verified numeric pairs for a finished game',async()=>{
 for(const state_id of [2,5]){
  const page=createCentre(opts(p=>p==='fixtures/77'?{...game,state_id,statistics:[1,2].map(n=>({participant_id:n,type_id:42,fixture_id:77,data:{value:n}}))}:fixtureData[p]));
  const start=await page(query());
  const match=await page(query(start.rows[0].href));
  const facts=await page(query(match.tabs.find(x=>x.label==='Wedstrijdfeiten').href));
  assert.equal(facts.rows.length,state_id===5?1:0);
  if(state_id===5)assert.equal(facts.rows[0].stat,'1 – 2');
 }
});
