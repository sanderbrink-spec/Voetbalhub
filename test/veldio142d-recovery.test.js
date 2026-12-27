'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {repairUnverifiedMatchComeback:edit}=require('../editorial-match-narrative71');
const {halfTimeNarrativeIssues:issues}=require('../editorial-chronology139');
const {publicationWindow}=require('../scripts/production-health48');
const goal=(minute,name,score)=>'Volgens de Sportmonks-wedstrijdregistratie viel in minuut '+minute+' een doelpunt van '+name+', waarna de stand '+score+' was.';
const record={articleKind:'match_report',verifiedFacts:[goal(71,'Kai Havertz','0-1'),goal(80,'Axel Disasi','1-1')]};
const draft={body:['Kai Havertz scoorde in de 71e minuut. Zijn doelpunt betekende de 0-1.',
 'Tien minuten later maakte Axel Disasi gelijk in de 80e minuut.']};
test('remove only the unsupported gap across paragraphs before independent checks',()=>{
 assert.ok(issues(record,draft).length);
 const out=edit(draft,record);
 assert.deepEqual(out.body,[draft.body[0],'Daarna maakte Axel Disasi gelijk in de 80e minuut.']);
 assert.deepEqual(issues(record,out),[]);
 assert.deepEqual(edit(out,record),out);
});
test('leave incomplete, contradictory and cross-half evidence for review',()=>{
 for(const facts of [record.verifiedFacts.slice(0,1),[...record.verifiedFacts,goal(79,'Axel Disasi','1-1')],
  [goal(71,'Kai Havertz','0-1'),goal(80,'Axel Disasi','2-1')],['Ruststand 1-0.',...record.verifiedFacts]])
  assert.equal(edit(draft,{...record,verifiedFacts:facts}),draft);
 for(const replacement of ['81e minuut','80+2e minuut','80e minuut en 81e minuut']){
  const bad={body:[draft.body[0],draft.body[1].replace('80e minuut',replacement)]};
  assert.equal(edit(bad,record),bad);
 }
 const half={body:[draft.body[0].replace('71e','45e'),draft.body[1]]};
 assert.equal(edit(half,{...record,verifiedFacts:[goal(45,'Kai Havertz','0-1'),record.verifiedFacts[1]]}),half);
});
test('rolling feed totals exclude duplicates, future dates, drafts and columns',()=>{
 const now=Date.parse('2026-12-28T00:00Z');
 const row=(id,h,articleKind)=>({id,publishedAt:new Date(now-h*3600000).toISOString(),articleKind});
 assert.deepEqual(publicationWindow([row('a',1,'score_update'),row('a',2),row('b',24,'match_report'),
  row('c',168),row('d',-1),{...row('e',1),status:'draft'},{...row('f',2),type:'column'},row('g',60,'news')],now),
  {last24h:1,last7d:3,reports7d:1,scores7d:1,other7d:1});
});
