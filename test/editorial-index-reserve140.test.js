'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {indexCorroborationCandidates}=require('../scripts/editorial-discovery53');
const indexes=[
 {url:'https://www.ajax.nl/',articlePath:'^/artikelen/[^/]+/?$'},
 {url:'https://english.ajax.nl/articles/',articlePath:'^/articles/[^/]+/?$'},
 {url:'https://www.uefa.com/uefachampionsleague/',articlePath:'^/uefachampionsleague/news/02[a-z0-9-]+/?$'},
 {url:'https://www.psv.nl/media',articlePath:'^/media/artikel/[^/]+/?$'},
 {url:'https://www.onsoranje.nl/',articlePath:'^/nieuws/[^/]+/?$'},
 {url:'https://www.knvb.nl/',articlePath:'^/nieuws/[^/]+/?$'}
];
const lead={url:'https://www.ajax.nl/artikelen/ajax-dortmund-blessure',title:'Ajax Dortmund blessure'};
const uefa='https://www.uefa.com/uefachampionsleague/news/02ab-ajax-dortmund-blessure/';
const psv='https://www.psv.nl/media/artikel/ajax-dortmund';
test('140B index reserve is discovery only, independent, specific, canonical and unread',()=>{
 const reserve=[uefa+'?tracking=1',uefa,psv,'https://english.ajax.nl/articles/ajax-dortmund-blessure',
  'https://www.ajax.nl/artikelen/ajax-dortmund-blessure','https://www.psv.nl/media/artikel/dortmund',
  'https://www.uefa.com/other/02ab-ajax-dortmund-blessure','https://evil.example/ajax-dortmund-blessure',
  'http://www.psv.nl/media/artikel/ajax-dortmund-blessure'];
 assert.deepEqual(indexCorroborationCandidates(lead,indexes,reserve),[uefa,psv]);
 assert.deepEqual(indexCorroborationCandidates(lead,indexes,reserve,new Set([uefa,psv])),[]);
 assert.deepEqual(indexCorroborationCandidates({...lead,title:'Ajax'},indexes,reserve),[]);
});
test('140B same KNVB source family is not independent; at most four candidates',()=>{
 const reserve=[...Array.from({length:8},(_,i)=>'https://www.psv.nl/media/artikel/ajax-dortmund-'+i),
 'https://www.onsoranje.nl/nieuws/ajax-dortmund-blessure'];
 const selected=indexCorroborationCandidates({...lead,url:'https://www.knvb.nl/nieuws/ajax-dortmund-blessure'},indexes,reserve);
 assert.equal(selected.length,4);
 assert.ok(selected.every(url=>url.startsWith('https://www.psv.nl/')));
});

test('141C1 research slots favor actionable news and do not spend searches on unsupported results',()=>{
 const {corroborationPriority,unsupportedNewsResult}=require('../scripts/editorial-discovery53');
 for(const title of ['PSV - Nabeschouwing | PSV evenaart Nederlands record door late gelijkmaker','Luister naar STVV - Ajax via Ajax Radio','Toen Heerenveen met Afonso Alves bijna de topscorer van Europa leverde','Programma FC Twente/Heracles Academie','Top 10 Goals | Christian Eriksen']){
  assert.equal(corroborationPriority({title}),-1,title);
 }
 for(const title of ['AZ akkoord met schikkingsvoorstel Echteld','Selectie voor Europees duel met Aarhus GF','Nieuwe hoofdtrainer bij club','Club bevestigt blessure']){
  assert.equal(corroborationPriority({title}),2,title);
 }
 assert.equal(corroborationPriority({title:'Actuele ontwikkelingen in Utrecht'}),0);
 assert.equal(unsupportedNewsResult('Speler wint duel'),true);
 assert.equal(unsupportedNewsResult('Speler wint duel',true),false);
});
test('141C1 reserve fills unused search capacity without duplicates or unapproved origins',()=>{
 const {mergeResearchLinks}=require('../scripts/editorial-discovery53');
 const other='https://www.psv.nl/media/artikel/nieuws-ajax-dortmund';
 assert.deepEqual(mergeResearchLinks([uefa,uefa+'?q=1',psv,'https://evil.example/x'],[other,uefa],indexes,new Set([psv])),[uefa,other]);
 assert.deepEqual(mergeResearchLinks([], [other,uefa],indexes,new Set(),1),[other]);
 assert.deepEqual(mergeResearchLinks([], [other],indexes,new Set([other])),[]);
});
