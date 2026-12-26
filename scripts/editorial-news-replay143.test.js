'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {classifyHeadline}=require('./editorial-news-shadow143');
const {replay}=require('./editorial-news-replay143');
test('recognise interviews, league analyses, schedules and previews',()=>{
 for(const [title,expected] of [
  ['De diepte in met de nieuwe aanvoerder','interview'],
  ['In-depth with the captain','interview'],
  ['Eredivisie op kerstrapport met record aantal doelpunten','analysis'],
  ['Wrap up van de tweede seizoenshelft','analysis'],
  ['Team of the season so far','analysis'],
  ['Kick-off times confirmed for March','competition'],
  ['January fixtures','competition'],
  ['The opposition lowdown: United','match']
 ])assert.deepEqual(classifyHeadline(title),[expected]);
 assert.deepEqual(classifyHeadline('Club wenst iedereen fijne feestdagen'),[]);
 assert.deepEqual(classifyHeadline('Eerste zege in seizoenshelft met historisch aantal doelpunten'),['analysis','match']);
});
test('replay keeps latest URL outcome, multi-label counts, no raw headlines or authority',()=>{
 const s={url:'https://example.org/a',topic:'Trainer reageert',outcome:'no_national_relevance'};
 const result=replay([{signals:[s,{...s,url:'https://example.org/b',topic:'Kerstgroet'}]},
  {signals:[{...s,url:s.url+'?utm_source=x#test',outcome:'unsupported_result'},
  {...s,outcome:'stale_date',url:'https://example.org/c'},null]}]);
 assert.deepEqual(result,{observations:3,uniqueUrls:2,classified:1,unclassified:1,
  categories:{coach:1,interview:1},outcomeCounts:{no_national_relevance:2},publicationAllowed:false});
 assert.throws(()=>replay([{}]),TypeError);
});
