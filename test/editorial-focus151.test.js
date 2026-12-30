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
test('Dutch naast needs an exact verified name and never proves other identities or scores',()=>{
 const facts=require('../editorial-facts');
 const audit=body=>facts.evidenceIssues({headline:'',standfirst:'',body:[body]},['Dick Schreuder tekent bij de club.']);
 assert.deepEqual(audit('Naast Schreuder tekent ook zijn assistent.'),[]);
 for(const name of ['Onbekend','Schreud','Schreuder-Jansen','Schreuder Jansen'])
  assert.match(audit('Naast '+name+' tekent ook zijn assistent.').join(' '),/Controleer namen/);
 assert.ok(audit('Naast Schreuder stond de uitslag 3-0.').length);
 assert.match(guide({articleKind:'announcement',verifiedFacts:['The club appointed a new head coach.']}),/seizoensbalansen/);
});
test('rejects hollow career claims and malformed attribution from the validation draft',()=>{
 const issues=copyIssues({draft:{body:['Deze stap markeert een belangrijke ontwikkeling in zijn carrière, aangezien hij vertrekt.','De manager gaf aan dat het vertrek van Hamache gemist zal worden.']}});
 assert.equal(issues.length,2);
 assert.deepEqual(copyIssues({draft:{body:['Volgens de manager zal de club Hamache missen.']}}),[]);
});
test('isolated proof compares exact fixtures and samples different article kinds without mutating production order',()=>{
 const {sampleOrder,sameFixture}=require('../editorial-focus151');
 const job=(title,articleKind)=>({group:Object.assign([{title}],articleKind?{matchRecord:{articleKind}}:{})});
 const items=[job('Trainer'),job('Uitslag','score_update'),job('Verslag','match_report'),job('Recordtransfer')];
 const order=sampleOrder(items);
 assert.deepEqual(order,[items[2],items[3],items[1],items[0]]);
 assert.equal(items[0].group[0].title,'Trainer');
 const a={matchId:'abc',match:{playedAt:'2026-12-29',homeTeam:'A',awayTeam:'B'}};
 assert.ok(sameFixture(a,{matchId:'abc'}));
 assert.ok(sameFixture(a,{match:a.match}));
 assert.ok(!sameFixture(a,{match:{...a.match,awayTeam:'C'}}));
 assert.ok(!sameFixture({},{}));
});
test('compares live score claims across sentences but excludes a previous meeting',()=>{
 const assess=(...body)=>copyIssues({articleKind,match:{homeScore:1,awayScore:1},draft:{standfirst:'Het werd 1-1.',body}});
 assert.ok(assess('De gelijkmaker betekende 1-1.','De rust viel met een stand van 1-1, die ook de einduitslag werd.').length>=2);
 assert.deepEqual(assess('De ruststand was 1-1.', 'De vorige ontmoeting eindigde eveneens in 1-1.'),[]);
 assert.deepEqual(assess('De ruststand was 1-1.', 'Ook een uitslag van 11-1 is denkbaar.'),[]);
});
test('recognises a repeated comparison and a transfer record across lead and body',()=>{
 const repeated=copyIssues({articleKind:'score_update',match:{homeScore:0,awayScore:0},draft:{standfirst:'Meer schoten op doel ondanks minder balbezit.',body:['Drie keer een schot op doel ondanks het balbezit van City.']}});
 assert.equal(repeated.length,1);
 const news=body=>copyIssues({articleKind:'announcement',draft:{standfirst:'De speler vertrekt voor een recordbedrag.',body:[body]}});
 assert.equal(news('Het is de hoogste uitgaande transfer ooit.').length,1);
 assert.deepEqual(news('Het bedrag is niet bekendgemaakt.'),[]);
});
test('a compact 0-0 can develop one contrast without inventing attacking dominance',()=>{
 const draft={headline:'Everton schiet vaker op doel dan Manchester City',standfirst:'Manchester City had 58 procent balbezit, maar Everton schoot vaker op doel. Het bleef 0-0.',body:['Bij hun eerdere ontmoeting op 4 mei speelden de twee ploegen met 3-3 gelijk.']};
 assert.deepEqual(copyIssues({articleKind:'score_update',match:{homeScore:0,awayScore:0},draft}),[]);
});
