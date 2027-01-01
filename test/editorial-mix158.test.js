'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-autonomous120');
const mix=require('../editorial-mix158');
const media=require('../editorial-media152');
const now=Date.parse('2026-12-31T12:00Z');
const publishedAt=new Date(now).toISOString();
test('four fresh news assignments among eight, stable and lossless',()=>{
 const jobs=Array.from({length:24},(_,i)=>{
  const group=[{title:'Onderwerp '+i,publishedAt,url:'https://example.org/'+i}];
  if(i<15)group.matchRecord={publishedAt,topic:'Ajax '+i};
  return {group,job:{i}};
 });
 const result=mix.balance(desk.plan(jobs,now));
 assert.deepEqual(result.decisions.slice(0,8).map(d=>d.route),Array(4).fill(['news','match']).flat());
 assert.deepEqual(new Set(result.runnable),new Set(jobs));
 assert.equal(result.runnable.length,jobs.length);
});
test('opinion needs both labels and a decision with enough facts',()=>{
 assert.equal(mix.format({headline:'Opinie | Een risico',body:['Feit','Oordeel | Een afweging']}),'Opinie');
 assert.equal(mix.format({headline:'Opinie | Een risico',body:['Feit']}),'invalid');
 assert.equal(mix.format({headline:'Nieuws',body:['Feit']}),null);
 assert.ok(mix.suitable(['contract','duur','rol','optie']));
 assert.ok(!mix.suitable(['contract','duur','rol','blessure']));
 assert.ok(!mix.due([{category:'Opinie',publishedAt}],now));
 assert.ok(mix.due([{category:'Opinie',publishedAt}],now+14400000));
});
test('own staff decision or league award, no speculation or external appointment',()=>{
 const staff=lead=>mix.decision('fcvolendam.nl','fc volendam','nieuwe keeperstrainer fc volendam',lead);
 assert.equal(staff('fc volendam heeft een keeperstrainer aangesteld'),'club_decision');
 assert.equal(staff('fc volendam heeft mogelijk een keeperstrainer aangesteld'),'');
 assert.equal(staff('ajax heeft een keeperstrainer aangesteld'),'');
 assert.equal(mix.decision('eredivisie.nl','eredivisie','eredivisie oeuvre award','de eredivisie oeuvre award is uitgereikt'),'association_decision');
});
test('name in headline can link two reports, never substitute for body evidence',async()=>{
 const docs=['Jan Visser tekent een contract','Jan Visser verlengt bij Ajax'].map((title,i)=>({name:'bron'+i,title,text:'Hij verlengt bij de club. '+('tekst '+i).repeat(20),owner:i,url:'https://bron'+i+'.nl/nieuws/a',publishedAt}));
 assert.equal(media.pairs(docs,[],now).length,1);
 assert.equal((await media.prepare(docs,async()=>({skip:true}))).reason,'insufficient_distinct_evidence');
});
test('source indices preserve full sentences, polarity and terms and reject invented references',()=>{
 const doc={title:'Benoeming',text:'Benoeming De club heeft de trainer niet voor drie jaar vastgelegd. De overeenkomst geldt tot juni, mits de bond instemt.'};
 const rows=mix.sentences(doc);
 const select=sentenceIds=>mix.select(doc,'club_decision',rows,{sentenceIds,text:'verzonnen',facts:[]});
 assert.equal(rows.length,2);
 assert.equal(select([1]).facts[0].text,'De overeenkomst geldt tot juni, mits de bond instemt.');
 assert.equal(select([0]).facts[0].evidence[0].quote,rows[0]);
 for(const x of [[-1],[0,0],[2],['0'],[],null])assert.equal(select(x),null);
});
test('misplaced, empty or repeated labels cannot pass as news or opinion',()=>{
 const valid={headline:'Opinie | Een risico',standfirst:'Feit',body:['Feit','Oordeel | Mijn oordeel']};
 for(const edit of [{standfirst:'OORDEEL |'},{headline:'Opinie |'},{body:['Opinie | tekst',valid.body[1]]},
  {body:['Feit','Oordeel | tekst Oordeel |']},{body:['Feit','Oordeel | ']}])
  assert.equal(mix.format({...valid,...edit}),'invalid');
 for(const text of ['Oordeel | Ik vind dit verkeerd.','Tekst opinie |','oordeel|'])
  assert.equal(mix.format({headline:'Nieuws',body:[text,'Feit']}),'invalid');
 assert.equal(mix.format({...valid,headline:'Nieuws',body:['Het oordeel is bekend.']}),null);
});
test('eight research slots reach eight publishers before repeat links and exclude galleries',()=>{
 const urls=Array.from({length:8},(_,i)=>['verhuurd','vastgelegd','new-contract','in-beeld-contract'].map(slug=>'https://club'+i+'.nl/'+slug)).flat();
 const owner=u=>new URL(u).host;
 const result=mix.extraResearch(urls,[],[],[],now,u=>u,owner);
 assert.equal(result.length,8);
 assert.equal(new Set(result.map(owner)).size,8);
 assert.ok(result.every(u=>!u.includes('in-beeld')));
});
