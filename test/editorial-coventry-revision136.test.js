'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {apply}=require('../editorial-revisions64');

test('136: statistiekenlijst wordt een geverifieerd wedstrijdverhaal',async()=>{
 const article={
  id:'a9dfcecb-5e0d-5913-aa17-b8939022331c',status:'published',articleKind:'match_report',
  headline:'Brandon Thomas-Asante beslist duel Coventry City tegen Ipswich Town',
  standfirst:'Coventry City won met 2-0.',
  body:['Eerste doelpunt.','Tweede doelpunt.','Coventry City had 21 schoten waarvan 8 op doel.'],
  verifiedFacts:[
   'Coventry City – Ipswich Town eindigde in 2-0.',
   'Premier League, speelronde 13, gespeeld op 2026-12-01.',
   'Ruststand 1-0.',
   'Volgens de Sportmonks-wedstrijdregistratie viel in minuut 42 een doelpunt van Brandon Thomas-Asante, waarna de stand 1-0 was.',
   'Volgens de Sportmonks-wedstrijdregistratie viel in minuut 88 een doelpunt van Brandon Thomas-Asante, waarna de stand 2-0 was.'
  ],
  sources:[{url:'https://www.sportmonks.com/football-api/'}],
  match:{homeTeam:'Coventry City',awayTeam:'Ipswich Town',homeScore:2,awayScore:0,playedAt:'2026-12-01'}
 };
 let stored;
 const client={
  mGet:async keys=>keys[0]==='article:'+article.id?[JSON.stringify(article),null]:[null,null],
  eval:async(_script,options)=>{stored=JSON.parse(options.arguments[1]);return 1;}
 };
 await apply(client,async()=>[],{info(){},warn(){}});
 assert.match(stored.headline,/Thomas-Asante/);
 assert.match(stored.body[0],/42e minuut/);
 assert.match(stored.body[1],/88e minuut/);
 assert.match(stored.body[2],/eerste doelpunten in de Premier League/);
 assert.doesNotMatch(stored.body.join(' '),/21 schoten/);
 assert.match(stored.correctionNote,/wedstrijdcijfers/);
});
