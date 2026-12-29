'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {distribution,simulation,honours}=require('../sportmonks-season145');
test('position probabilities accept fractions and percentages, reject unusable data',()=>{
 assert.deepEqual(distribution([.75,.25],2),{expected:1.25,first:75});
 assert.deepEqual(distribution({1:75,2:25},2),{expected:1.25,first:75});
 for(const bad of [{1:1,3:0},[.6,.6],[-.1,1.1],[null,1],{},undefined])assert.equal(distribution(bad,2),null);
});
test('simulations keep competition, season and team identity and sort by expected position',()=>{
 const teams=[{id:2,name:'B'},{id:1,name:'A'}];
 const model={league_id:72,season_id:4,teams:[{team_id:2,position_probs:[.2,.8]},{team_id:1,position_probs:[.8,.2]}]};
 assert.deepEqual(simulation(model,teams,8,4),[]);
 assert.deepEqual(simulation(model,teams,72,5),[]);
 assert.deepEqual(simulation(model,teams,72,4).map(x=>x.name),['A','B']);
 assert.deepEqual(simulation({...model,teams:[model.teams[0],model.teams[0]]},teams,72,4),[]);
});
test('resolve honours by competition and season, never infer winners or accept mismatches',async()=>{
 const record={participant_id:1,league_id:72,season_id:4};
 const t={id:1,trophies:[record,{...record,participant_id:2}]};
 const read=async()=>({id:72,name:'Eredivisie',seasons:[{id:4,league_id:72,name:'2025/26'}]});
 assert.deepEqual(await honours(t,read,[]),[{title:'Eredivisie',detail:'2025/26',sort:'2025/26',stat:undefined}]);
 assert.equal((await honours(t,async()=>({id:8,name:'Other'}),[]))[0].title,'Eredivisie');
});
test('neutral shirt icons only for actual numbers, never arbitrary markup',()=>{
 const {render}=require('../football-centre-page');
 const rows=[{title:'A',stat:9},{title:'B',stat:'<script>'}];
 const html=render({view:'squad',rows});
 assert.ok(html.includes('aria-label="Rugnummer 9"'));
 assert.ok(!html.includes('<script>'));
 assert.ok(!render({view:'stand',rows}).includes('aria-label="Rugnummer'));
});
test('forecast links back to a real club from the same season',async()=>{
 const {createCentre}=require('../sportmonks-centre');
 const data={'leagues/72':{id:72,seasons:[{id:4,league_id:72,is_current:true}]},'schedules/seasons/4':[],
 'teams/seasons/4':[{id:1,name:'A'},{id:2,name:'B'}],'teams/1':{id:1,name:'A'},
 'season-simulations/seasons/4':{season_id:4,league_id:72,teams:[{team_id:1,position_probs:{1:.8,2:.2},projected_points:{expected:75.5}},{team_id:2,position_probs:{1:.2,2:.8}}]}};
 const page=createCentre({token:'test',sourceBody:r=>r.text(),fetcher:async url=>Response.json({data:data[new URL(url).pathname.slice(13)]})});
 const start=await page(new URLSearchParams());
 const href=start.nav.find(x=>x.label==='Seizoensprognose').href;
 const forecast=await page(new URLSearchParams(href));
 assert.equal(forecast.rows.length,2);
 assert.match(forecast.rows[0].detail,/75,5 punten/);
 const club=await page(new URLSearchParams(forecast.rows[0].href));
 assert.equal(club.title,'A');
 assert.equal(club.back,href);
});
