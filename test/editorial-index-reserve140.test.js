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
