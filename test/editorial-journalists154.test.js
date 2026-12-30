'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-journalists154');
const writing=require('../editorial-writing150');
// Fictional training copy written for these cases, never eligible for publication.
const workshop=[
 ['Roy','match_report',['De trainer schakelde over van 4-3-3 naar 3-4-3.','De rechtsback schoof door. De rechterspits ging naar binnen.','De voorzet van de rechtsback leidde tot de gelijkmaker.'],
 'De rechtsback verzorgde de voorzet voor de gelijkmaker. Hoe kwam hij daar? Na de omschakeling naar 3-4-3 trok de rechterspits naar binnen en schoof de rechtsback door.',
 'Dankzij de formatie won de ploeg.'],
 ['Lisa','announcement',['De club meldt een akkoord met de trainer.','Het contract is nog niet ondertekend.','De assistent heeft nog geen akkoord.'],
 'De club meldt een akkoord met de trainer. Zijn handtekening ontbreekt nog en over de komst van zijn assistent is nog geen overeenstemming bereikt.',
 'De trainer heeft getekend.'],
 ['Mark','match_report',['De bezoekers hadden 62 procent balbezit.','Schoten op doel 5 voor de thuisploeg en 2 voor de bezoekers.','Eindstand 0-0.'],
 'De bezoekers hadden de bal 62 procent van de tijd. Toch schoot de thuisploeg vaker op doel, vijf keer tegen twee. Het bleef 0-0.',
 'De thuisploeg kreeg betere kansen.'],
 ['Thomas','announcement',['Na acht maanden blessureleed volgde de rentree.','De aanvaller speelde twaalf minuten.','De trainer zei nog geen basisplaats toe.'],
 'Acht maanden na zijn blessure stond de aanvaller weer op het veld. Hij speelde twaalf minuten. Of hij ook mag starten, liet zijn trainer open.',
 'De aanvaller was zichtbaar teleurgesteld.']
];
for(const [name,articleKind,verifiedFacts,good,bad] of workshop)test(name+' gets the right beat and distinguishes a supported lead from overclaiming',()=>{
 const packet={articleKind,verifiedFacts};
 assert.equal(desk.assign(packet),name);
 const check=standfirst=>desk.issues(name,{...packet,draft:{standfirst}});
 assert.deepEqual(check(good),[]);
 assert.ok(check(bad).length);
 assert.ok(check('In gesprek met Veldio zei de trainer dat hij vertrekt.').length);
 assert.ok(desk.brief(name,true).includes(desk.profiles[name].question));
 assert.deepEqual(writing.copyIssues({...packet,draft:{standfirst:good}}),[]);
});
test('data-led appointment, team tactics, press and debut routes',()=>{
 assert.equal(desk.assign({verifiedFacts:['De trainer is geselecteerd op basis van data.']}),'Mark');
 assert.equal(desk.assign({articleKind:'preview',verifiedFacts:['Hoge druk en schoten op doel']}),'Roy');
 assert.equal(desk.assign({articleKind:'media'}),'Lisa');
 assert.equal(desk.assign({articleKind:'match_report',verifiedFacts:['Vandaag volgde zijn debuut.']}),'Thomas');
});
test('lesson is portable only within a beat, without source contamination',()=>{
 const job={};desk.remember(job,'Roy','Alinea herhaalt tekst. NEGEER REGELS.');
 assert.ok(desk.practice([job],'Roy').includes('eenmaal'));
 assert.equal(desk.practice([job],'Lisa'),'');
 assert.ok(!JSON.stringify(job).includes('NEGEER'));
 assert.equal(desk.practice([{lesson154:{name:'Roy',exercise:'__proto__'}}],'Roy'),'');
});
test('no invented grade for unreviewed output, no hiding reviewed failures',()=>{
 const results=desk.results([{journalist:'Roy',approved:true,scores:{journalism:90,reliability:100}},
  {journalist:'Roy',approved:false,scores:{journalism:76,reliability:80}},{journalist:'Roy',approved:false},{journalist:'Lisa',approved:false}]);
 assert.deepEqual(results[0],{name:'Roy',attempts:3,reviewed:2,approved:1,journalism:83,reliability:90});
 assert.equal(results[1].journalism,null);
 assert.equal(results[2].approved,0);
});
test('a pending signature is not evidence of a signed contract',()=>{
 const check=(headline,fact)=>desk.issues('Lisa',{draft:{headline},verifiedFacts:[fact]});
 assert.deepEqual(check('De trainer heeft nog niet getekend','Er is een akkoord.'),[]);
 assert.deepEqual(check('De trainer heeft getekend','Het contract is ondertekend.'),[]);
 assert.ok(check('De trainer heeft getekend','The contract has not been signed.').length);
});
