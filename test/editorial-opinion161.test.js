'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-opinion161');
const staff=require('../editorial-journalists154');
const ai=require('../editorial-ai');
const writing=require('../editorial-writing150');
const now=Date.parse('2027-01-01T10:00Z');
const facts=['FC Groningen verlengt het contract van de doelman.','De doelman speelde drie wedstrijden.','Het contract loopt twee jaar.','De club heeft een optie voor een extra jaar.'];
const base={candidate:{kind:'announcement',primaryAuthority:'club_decision',topic:'Nieuw contract voor doelman'},group:{},writer:'Lisa',facts,compact:true,published:[],now};
const plan=desk.commission(base);
const column={headline:'Opinie | Groningen kiest te vroeg voor zekerheid',standfirst:'FC Groningen meldt dat de doelman zijn contract bij de club verlengt.',body:[
 'Stelling | Met drie wedstrijden op de teller vind ik de basis voor deze keuze wel erg smal.',
 'Oordeel | De optie voor een extra jaar geeft de club ruimte, maar ik vind twee vaste jaren al een te grote stap.'
]};
test('column reaches actual writer and evidence checks without an extra model call',async()=>{
 assert.equal(plan.mode,'column');
 const lessons=staff.brief('Lisa',false,true)+' '+desk.instructions(plan);
 assert.ok(!lessons.includes('ik-vorm, paneldialoog'));
 assert.ok(staff.brief('Lisa').includes('ik-vorm, paneldialoog'));
 let calls=0,prompt;
 const draft=await ai.createEditorialDraft({topic:base.candidate.topic,category:'Nieuws',articleKind:'announcement',facts,primaryAuthority:'club_decision',sourceUrls:['https://www.fcgroningen.nl/nieuws/contract/'],compact:true,automaticPublication:true,writingLessons:lessons},
 {router:{complete:async messages=>{calls++;prompt=messages[0].content;return structuredClone(column);}}});
 assert.equal(calls,1);
 assert.ok(prompt.includes(lessons));
 assert.equal(desk.classify(draft,plan),'Opinie');
 assert.deepEqual(writing.copyIssues({articleKind:'announcement',draft,verifiedFacts:facts}),[]);
});
test('simulated rebuttal must be assigned, disclosed and separate from the author',()=>{
 const full=desk.commission({...base,compact:false});
 const draft={...column,body:[column.body[0],'Tegenstem | Thomas (AI) Voor mij telt de speelruimte die de club met de optie voor een extra jaar houdt veel zwaarder.',column.body[1]]};
 assert.equal(desk.classify(draft,full),'Opinie');
 assert.deepEqual(ai.generationIssues(draft,facts,null,false,'https://www.fcgroningen.nl/nieuws/contract/','announcement'),[]);
 for(const label of ['Lisa (AI)','Thomas','Trainer','Roy (AI)'])
  assert.equal(desk.classify({...draft,body:draft.body.map(s=>s.replace('Thomas (AI)',label))},full),'invalid');
 assert.equal(desk.classify(draft,plan),'invalid');
 assert.equal(desk.classify(column,full),'invalid');
});
test('no unsigned opinion, misplaced label, interview or first person in news',()=>{
 assert.equal(desk.classify(column,null),'invalid');
 for(const standfirst of ['Ik vind dit verkeerd.','Tegenstem |','Stelling | Een keuze.'])
  assert.equal(desk.classify({...column,standfirst},plan),'invalid');
 assert.equal(desk.classify({...column,body:[column.body[0],'Oordeel | Ik zag hem spelen.']},plan),'invalid');
 assert.equal(desk.classify({headline:'Nieuws',body:['Ik vind het goed.']},null),'invalid');
 assert.equal(desk.classify({headline:'Nieuws',body:['Het contract is verlengd.']},plan),null);
});
test('only rich matches with explicit tactical evidence can get the tactical debate',()=>{
 const game={...base,group:{matchRecord:{}},candidate:{kind:'match_report'},writer:'Roy',compact:false,facts:['Uitslag','Ruststand','Doelpunt','Balbezit','Beginformatie']};
 assert.equal(desk.commission(game),null);
 game.facts.push('De trainer koos voor hoge druk.');
 assert.deepEqual(desk.commission(game),{mode:'tactiek',writer:'Roy',other:'Mark'});
 assert.match(desk.instructions(desk.commission(game)),/Mark \(AI\)/);
 for(const edit of [{compact:true},{omitStats:true},{candidate:{kind:'score_update'}}])assert.equal(desk.commission({...game,...edit}),null);
});
test('existing cooldown and sensitive or insufficient dossiers remain excluded',()=>{
 for(const edit of [{writer:'Ruben'},{facts:facts.slice(0,3)},{focused:true},{facts:[...facts,'blessure']},
  {candidate:{...base.candidate,transferStatus:'rumour'}},{published:[{category:'Opinie',publishedAt:new Date(now-3600000).toISOString()}]}])
  assert.equal(desk.commission({...base,...edit}),null);
});
