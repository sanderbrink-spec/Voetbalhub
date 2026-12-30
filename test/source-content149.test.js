'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {article149,indexMetadata,published149}=require('../editorial-sources149');
const {articleUrl}=require('../scripts/editorial-discovery53');
const indexes=require('../automatic-editorial.json').newsIndexes;
test('skip sidebar cards and read the actual Dutch article',()=>{
 const extra='<article>Other news</article>';
 assert.equal(article149('cambuur.nl','<main><div class="m-text u-wysiwygLarge u-containerSmall"><p>Main</p></div>'+extra).body,'<p>Main</p>');
 assert.equal(article149('fcvolendam.nl','<div class="col-md-9 col-sm-12"><h1>Title</h1><p>Main</p></div>'+extra).body,'<h1>Title</h1><p>Main</p>');
 const link='https://www.cambuur.nl/nieuws/transfer/';
 const index=indexes.find(x=>x.url.includes('cambuur.nl'));
 assert.equal(indexMetadata(index,'<span class="a-date u-upper">28-12-2026</span></span></div><h3 class="m-article__title u-heading"><a href="'+link+'">',articleUrl).get(link),'2026-12-28T00:00:00.000Z');
});
test('read only the exact Brighton article literal, never expressions',()=>{
 const url='https://www.brightonandhovealbion.com/media-article/news-item';
 const html='a.slug="news-item";a.mediaType="Article";a.articleBody=';
 assert.equal(article149('brightonandhovealbion.com',html+'"Main"',url).body,'Main');
 assert.equal(article149('brightonandhovealbion.com',html+'compute()',url),null);
 assert.equal(article149('brightonandhovealbion.com',html+'"Other"',url+'-other'),null);
});
test('Leeds date must agree with the byline rather than related news',()=>{
 const html='<div data-testid="publish-date"><span>29 Dec 26</span></div>{"publishDate":{"date":"2026-12-29T23:59:00.000Z"}}';
 assert.equal(published149('leedsunited.com',html),'2026-12-29T23:59:00.000Z');
 assert.equal(published149('leedsunited.com',html.replace('29 Dec','28 Dec')),'');
});
