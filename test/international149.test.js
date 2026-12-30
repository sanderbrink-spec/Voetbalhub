'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {article149,indexMetadata}=require('../editorial-sources149');
const {articleUrl}=require('../scripts/editorial-discovery53');
const indexes=require('../automatic-editorial.json').newsIndexes;
test('Villarreal matches dated entries to news cards, never menu destinations',()=>{
 const index=indexes.find(x=>x.url.includes('villarrealcf.es'));
 const menu='<a href="/en/estadio-de-la-ceramica/">stadium</a>';
 const card='<a class="group flex h-full flex-col no-underline" href="/club-confirms-new-arrival/">';
 const item='{"slug":"club-confirms-new-arrival","title":"New arrival","date":"2026-12-28T15:22:13"}';
 assert.equal(indexMetadata(index,menu+item,articleUrl).size,0);
 const [url]=indexMetadata(index,menu+card+item,articleUrl).keys();
 assert.equal(url,'https://villarrealcf.es/en/club-confirms-new-arrival/');
 const html='<meta property="og:title" content="Arrival"><meta property="og:url" content="https://villarrealcf.es/club-confirms-new-arrival/"><meta property="article:published_time" content="2026-12-28T15:22:13"><script>self.__next_f.push([1,"<p>First</p>"])</script>';
 assert.equal(article149('villarrealcf.es',html,url).body,'<p>First</p>');
 assert.equal(article149('villarrealcf.es',html,url.replace('arrival','player')).body,'');
});
test('Brighton rich text belongs only to the selected slug and stops before other stories',()=>{
 const url='https://www.brightonandhovealbion.com/media-article/report';
 const content='a.slug="report";a.mediaType="Article";a.articleBody={body:{nodeType:"document",data:{},content:[{nodeType:"paragraph",data:{},content:[{nodeType:"text",value:"Full time [1-1]",marks:[]}]}]}};';
 assert.equal(article149('brightonandhovealbion.com',content+'{nodeType:"text",value:"Other story"}',url).body,'Full time [1-1]');
 assert.equal(article149('brightonandhovealbion.com',content,url+'-other'),null);
});
test('full names from another club outrank generic matches and survive the two-day cutoff',()=>{
 const now=Date.parse('2026-12-30T09:00:00Z');
 const doc={url:'https://www.cambuur.nl/nieuws/recordtransfer-ilyes-hamache/',title:'Recordtransfer: Ilyes Hamache naar Spanje',publishedAt:'2026-12-28T00:00:00Z'};
 const link='https://villarrealcf.es/en/ilyes-hamache-is-now-a-yellow/';
 const index=indexes.find(x=>x.url.endsWith('/noticias-primer-equipo/'));
 const items=indexMetadata(index,'{"slug":"ilyes-hamache-is-now-a-yellow","title":"Ilyes Hamache","date":"2026-12-28T16:43:09"}',articleUrl);
 const reserve=require('../editorial-multisource147').reserve;
 const owner=url=>new URL(url).hostname;
 assert.deepEqual(reserve(items.keys(),new Set(),[],[doc],[],now,owner),[link]);
 assert.deepEqual(reserve(items.keys(),new Set(),[],[doc],[],now+86400000,owner),[]);
 assert.deepEqual(reserve(items.keys(),new Set([link]),[],[doc],[],now,owner),[]);
});
