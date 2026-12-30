'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-writing150');
const {EditorialProviderRouter}=require('../editorial-provider-router');
const recovery=require('../editorial-recovery-desk');
const docs=[
 {title:'Jan Janssen maakt overstap',text:'Jan Janssen tekent een contract voor drie jaar. De speler heeft nog een werkvergunning nodig.'},
 {title:'Town signs Jan Janssen',text:'The club has signed Jan Janssen, pending a permit. The midfielder played for his former club since August.'}];
const details=[0,1].flatMap(source=>[0,1].map(fragment=>({source,fragment})));
const selection={kind:'announcement',category:'Voetbal',teams:['Town','Test'],topic:'Overstap van Jan Janssen',transferStatus:'confirmed',details,confirmations:[details[0],details[2]]};
test('bilingual evidence is selected by reference and stays verbatim, without accepting invented facts',async()=>{
 assert.ok(desk.suitable(docs));
 const parts=docs.map(desk.passages);
 const result=await desk.collect(docs,async()=>({...selection,facts:[{text:'Fictieve transfersom'}]}));
 assert.equal(result.facts[2].text,parts[1][0]);
 assert.ok(result.facts[2].text.includes('pending a permit'));
 assert.deepEqual(result.facts.map(f=>f.text),parts.flat());
 for(const wrong of [{details:details.slice(1)},{details:[...details,details[0]]},{confirmations:details.slice(0,2)},{details:[...details,{source:4,fragment:12}]}])
  assert.equal(desk.selected({...selection,...wrong},parts),null);
 assert.deepEqual(await desk.collect(docs,async()=>({skip:true})),{skip:true});
});
test('match analysis uses the exact teams and the allowed stat, never hidden statistics',()=>{
 const match={homeTeam:'A',awayTeam:'B',homeScore:0,awayScore:1};
 const row='Sportmonks registreerde voor A 5 en voor B 2 bij schoten op doel.';
 const brief=verifiedFacts=>desk.guide({articleKind:'match_report',match,verifiedFacts});
 assert.match(brief([row]),/F1 toont meer schoten op doel voor de thuisploeg/);
 assert.doesNotMatch(brief([]),/F1/);
 assert.doesNotMatch(brief([row.replace('voor A','voor C')]),/F1/);
});
test('copy edit feeds recurring defects back into the existing lesson register',()=>{
 const sentence='Het doelpunt zette de toon in een wedstrijd zonder winnaar.';
 const issues=desk.copyIssues({draft:{standfirst:sentence,body:[sentence,'Dit onderstreept de lange termijnvisie.']}});
 assert.equal(issues.length,3);
 const job={};recovery.remember(job,'announcement',issues.join(' '));
 assert.ok(job.editorLessons.ids.includes('unsupported'));
 assert.ok(job.editorLessons.ids.includes('structure'));
 assert.deepEqual(desk.copyIssues({draft:{body:['Een andere zin.']}}),[]);
});
test('a different writer takes the rewrite and independent review switches back',async()=>{
 const router=new EditorialProviderRouter({groqKey:'test',openaiKey:'test',intervalMs:0,fetcher:async(url,options)=>{
  const task=JSON.parse(options.body).messages[0].content;
  const result=task==='review'?{approved:true,issues:[],scores:{actuality:90,reliability:95,nationalValue:90,originality:90,journalism:90,diversity:90}}:{headline:'Titel',standfirst:'Intro',body:['Nieuw']};
  return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(result)}}],usage:{total_tokens:100}}));
 }});
 router.rotateRevisions150=true;
 for(const task of ['writing','revision','review'])await router.complete([{role:'user',content:task}],{task});
 assert.deepEqual(router.trace.map(t=>t.provider),['groq','openai','groq']);
 assert.ok(router.trace[1].writerChanged);
});
test('skip ancillary schedules, retain contract terms and visa conditions',()=>{
 const rows=desk.passages({text:'The club has signed a player until June 2032. The open training session is at 6pm. His presentation is at 1.00 pm. The transfer is subject to a work permit.'});
 assert.deepEqual(rows,['The club has signed a player until June 2032.','The transfer is subject to a work permit.']);
});
test('a disputed shot count is omitted from the next writing packet',()=>{
 const guide=require('../editorial-match-guidance133');
 const packet=guide.writerPacket({articleKind:'score_update',match:{homeTeam:'A',awayTeam:'B',homeScore:1,awayScore:0},verifiedFacts:['A – B eindigde in 1-0.','Sportmonks registreerde voor A 5 en voor B 2 bij schoten op doel.']},'Het aantal schoten op doel klopt niet met de registratie.');
 assert.deepEqual(packet.verifiedFacts,['A – B eindigde in 1-0.']);
});
test('copy desk flags a repeated fee record and an unsupported tactical conclusion',()=>{
 const check=text=>desk.copyIssues({draft:{body:[text]}});
 assert.equal(check('De hoogste uitgaande transfer van de club. Daarmee zet de club een record neer.').length,1);
 assert.equal(check('De beginformaties waren 4-2-3-1 en 3-4-2-1, zonder dat dit een directe invloed op het wedstrijdverloop liet zien.').length,1);
 assert.deepEqual(check('Het is de hoogste uitgaande transfer van de club. De transfersom blijft geheim.'),[]);
 assert.deepEqual(check('De ploeg begon in een 4-3-3-formatie. Na rust werd het 0-3.'),[]);
});
