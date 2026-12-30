'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {guide,copyIssues}=require('../editorial-writing150');
const articleKind='match_report';
const match={homeScore:0,awayScore:5};
const check=(standfirst,...body)=>copyIssues({articleKind,match,draft:{standfirst,body}});
test('rejects calendar lead and redundant opener from Hull without blocking direct sports copy',()=>{
 const bad=check('In de Premier League-speelronde 18 versloeg Leeds United Hull City met 0-5.','Dominic Calvert-Lewin opende de score voor Leeds United al in de vijfde minuut via een benutte strafschop, waarmee hij de 0-1 op het bord zette.');
 assert.equal(bad.length,2);
 assert.deepEqual(check('Anton Stach maakte de laatste twee treffers bij de 0-5 van Leeds United tegen Hull City.','Dominic Calvert-Lewin benutte in de vijfde minuut een strafschop.'),[]);
});
test('connects goals only for a matching scorer with local fact references',()=>{
 const goal=(n,name,score)=>'Volgens de Sportmonks-wedstrijdregistratie viel in minuut '+n+' een doelpunt van '+name+', waarna de stand '+score+' was.';
 const brief=name=>guide({articleKind,match,verifiedFacts:['Uitslag 0-5.',goal(80,'Anton Stach','0-4'),goal(87,name,'0-5')]});
 assert.match(brief('Anton Stach'),/F2, F3 hebben dezelfde maker/);
 assert.doesNotMatch(brief('Ander'),/dezelfde maker/);
});
test('preserves qualifications and supports meaningful follow-up on a record sale',()=>{
 const verifiedFacts=['The club announced its highest outgoing transfer.','Subject to a work permit.'];
 assert.match(guide({articleKind:'announcement',verifiedFacts}),/voorwaarde in F2.*record in F1/);
 assert.deepEqual(copyIssues({draft:{standfirst:'Cambuur verkoopt Hamache voor een recordbedrag.',body:['De clubs houden de transfersom geheim.']}}),[]);
});
test('flags empty interpretation of goalless draws, not a shot comparison',()=>{
 const assess=standfirst=>copyIssues({match:{homeScore:0,awayScore:0},articleKind,draft:{standfirst}});
 assert.equal(assess('Het duel kende weinig hoogtepunten.').length,1);
 assert.deepEqual(assess('City schoot vaker op doel, maar het bleef 0-0.'),[]);
});
test('detects chained clauses without rejecting a short chronology',()=>{
 assert.equal(check('De spits scoorde.', 'Vlak voor rust breidde James Justin de voorsprong uit in de 37e minuut, gevolgd door een doelpunt van Nico Elvedi in de 40e minuut, waardoor Leeds United met 0-3 de rust in ging.').length,1);
 assert.deepEqual(check('De spits scoorde.', 'Justin maakte de 0-2, waarna Elvedi ook scoorde.'),[]);
});
