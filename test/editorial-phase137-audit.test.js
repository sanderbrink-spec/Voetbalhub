'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {apply}=require('../editorial-revisions64');

const rows=[
 {id:'03dc498f-3bab-54c5-a138-10e535bde334',kind:'match_report',marker:'Manchester City kwam op voorsprong in de 28e minuut',match:{homeTeam:'Manchester City',awayTeam:'Leeds United',homeScore:2,awayScore:0,playedAt:'2026-12-02'},facts:['Manchester City – Leeds United eindigde in 2-0.','Ruststand 2-0.','In minuut 28 maakte Enzo Fernández de 1-0.','In minuut 40 maakte Erling Haaland de 2-0.']},
 {id:'cb5dc5d6-f213-5f49-a681-77a2eecb1b2a',kind:'match_report',marker:'brak Bradley Barcola in blessuretijd',match:{homeTeam:'Liverpool',awayTeam:'Sunderland',homeScore:2,awayScore:1,playedAt:'2026-12-02'},facts:['Liverpool – Sunderland eindigde in 2-1.','Ruststand 1-1.','In minuut 9 maakte Florian Wirtz de 1-0.','In minuut 33 maakte Wilson Isidor de 1-1.','In minuut 90+5 maakte Bradley Barcola de 2-1.']},
 {id:'11021c8b-8f84-4c2e-92b1-84e94fb48a51',kind:'announcement',marker:'OH Leuven bevestigt dat Kuyt het stokje overneemt',facts:['OH Leuven heeft Dirk Kuyt aangesteld als nieuwe trainer.','Dirk Kuyt tekent tot juni 2028.','Dirk Kuyt volgt Timmy Simons op.']}
];

test('fase 137: gecontroleerde artikelen krijgen samenhang, bronnen en passend wedstrijdbeeld',async()=>{
 const records=new Map(rows.map(row=>['article:'+row.id,JSON.stringify({id:row.id,status:'published',articleKind:row.kind,headline:'Oude kop',standfirst:'Oude intro',body:[row.marker+'.','Tweede alinea.','Derde alinea.'],verifiedFacts:row.facts,sources:[{url:'https://www.sportmonks.com/football-api/'}],match:row.match})]));
 const written=[];
 const client={
  mGet:async keys=>[records.get(keys[0])||null,records.get(keys[1])||null],
  eval:async(_script,options)=>{const value=JSON.parse(options.arguments[1]);records.set(options.keys[1],options.arguments[0]);records.set(options.keys[0],options.arguments[1]);written.push(value);return 1;}
 };
 await apply(client,async()=>[],{info(){},warn(){}});
 const city=written.find(a=>a.id===rows[0].id),liverpool=written.find(a=>a.id===rows[1].id),kuijt=written.find(a=>a.id===rows[2].id);
 assert.match(city.body.join(' '),/competitiedip/);
 assert.equal(city.imageReview.stadiumOccupancy,'full');
 assert.match(city.imageUrl,/veldio-arena/);
 assert.doesNotMatch(liverpool.body.join(' '),/27 schoten|zeven op doel/);
 assert.match(liverpool.body.join(' '),/VAR-controle/);
 assert.equal(liverpool.sources.length,3);
 assert.match(kuijt.body.join(' '),/nummer veertien/);
 assert.ok(kuijt.sources.some(source=>source.url.includes('nos.nl')));
});
