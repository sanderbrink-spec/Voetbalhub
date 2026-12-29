'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const multi=require('../editorial-multisource147');
const {candidate,matchesRegistration}=require('../editorial-match55');
const {compactNewsAssignment}=require('../editorial-match-guidance133');
const now=Date.parse('2026-11-08T18:00:00Z');
const fixture={id:'sm-147',competition:'eredivisie',status:'FT',resultSource:'Sportmonks Football API',resultExpiresAt:now+3600000,
 date:'2026-11-08T13:30:00Z',round:'Speelronde 12',home:{name:'FC Utrecht'},away:{name:'Ajax'},
 goals:{home:0,away:0},halfTime:{home:0,away:0}};
const record=candidate(fixture,now);
const doc={url:'https://www.fcutrecht.nl/nieuws/2026/november/utrecht-ajax/',title:'FC Utrecht - Ajax (0-0)',publishedAt:'2026-11-08T16:00:00Z',text:'Jan de Jong schoot tegen de paal.'};
test('extra match context requires exact replay from the original report',async()=>{
 const result=multi.enrich(record,[doc,doc],now);
 assert.equal(result.sources.length,2);
 assert.equal(compactNewsAssignment(result).angle,'houtwerk_zonder_doelpunt');
 assert.deepEqual(multi.provenance(result).at(-1),[1]);
 assert.ok(matchesRegistration(result,[fixture],now,await multi.replay(result,async()=>doc)));
 assert.ok(!matchesRegistration(result,[fixture],now,[{...doc,text:'Jan de Jong raakte de lat.'}]));
 assert.equal(await multi.replay(result,async()=>{throw Error()}),null);
 assert.equal(await multi.replay({...result,sources:[record.sources[0],{url:'https://example.org/'}]},()=>doc),null);
});
test('reject other fixtures, stale, youth or speculative reports',()=>{
 for(const patch of [{title:'FC Utrecht - Ajax (1-0)'},{title:'Jong FC Utrecht - Ajax (0-0)'},{publishedAt:fixture.date},{text:'Jan de Jong raakte bijna de lat.'},{title:'Ajax - Utrecht (0-0)'}])
  assert.deepEqual(multi.enrich(record,[{...doc,...patch}],now),record);
});
test('news and match leads only locate official documents, preserve source order per fact',()=>{
 const url='https://www.sc-heerenveen.nl/nieuws/pieter-jansen-verlengt';
 const lead={title:'Pieter Jansen tekent',publishedAt:doc.publishedAt};
 assert.deepEqual(multi.reserve([url,doc.url,'https://example.org/pieter-jansen'],new Set(),[lead],[],[record.match],now,s=>new URL(s).hostname),[doc.url,url]);
 assert.ok(!multi.distinct(doc,{...doc,url},now));
 assert.ok(multi.distinct(doc,{...doc,url,text:'Ander bericht.'},now));
 assert.deepEqual(multi.provenance(null,{facts:[{evidence:[{source:1}]},{evidence:[{source:0},{source:1}]}]},[1,0]),[[0],[1,0]]);
});
