'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {published149:date,indexMetadata}=require('../editorial-sources149');
const {articleUrl}=require('../scripts/editorial-discovery53');
const indexes=require('../automatic-editorial.json').newsIndexes;
const read=(domain,html)=>indexMetadata(indexes.find(x=>x.url.includes(domain)),html,articleUrl);
test('Sporting KC requires two matching timestamps, rejects edits and invalid dates',()=>{
 const html='<p data-datetime="12/29/2026 14:00:00" js-date-time-to-convert></p>{"datePublished":"2026-12-29T14:00:00Z"}';
 assert.equal(date('sportingkc.com',html),'2026-12-29T14:00:00Z');
 assert.equal(date('sportingkc.com',html.replace('datePublished','dateModified')),'');
 assert.equal(date('sportingkc.com',html.replace('14:', '13:')),'');
 assert.equal(date('sportingkc.com',html.replace('12/29','02/29').replace('12-29','02-29')),'');
});
test('date tags are club-specific and do not read dates from arbitrary copy or related cards',()=>{
 assert.equal(date('nac.nl','<div class="page-header__date"><p><i></i>27 dec 2026</p></div>'),'2026-12-27');
 assert.equal(date('nac.nl','<p>27 december 2026</p>'),'');
 assert.equal(date('sparta-rotterdam.nl','<p class="datetime">24 december 2026 - 13:00</p>'),'2026-12-24T12:00:00.000Z');
 assert.equal(date('fcvolendam.nl','<span class="subtitle orange">22 december 2026</span>'),'2026-12-22');
 assert.equal(date('leedsunited.com','{"publishDate":{"date":"2026-12-28T16:00:00.000Z"}}'),'2026-12-28T16:00:00.000Z');
});
test('publisher feeds only supply metadata to a matching article',()=>{
 const item=url=>'<item><link>'+url+'</link><pubDate>Thu, 24 Dec 2026 12:24:12 +0000</pubDate></item>';
 const good='https://www.fcdenbosch.nl/speler-tekent-een-contract/';
 assert.deepEqual([...read('fcdenbosch.nl',item(good)+item('https://example.org/a-b-c-d/'))],[[good,'2026-12-24T12:24:12.000Z']]);
 assert.equal(read('fcvolendam.nl','<a href=/nieuws/nieuwe-trainer/ title=x>').size,1);
 const script='o.slug="article";o.mediaType="Article";g.publishDateTime="2026-12-29T22:05+00:00"';
 assert.deepEqual([...read('brightonandhovealbion',script).values()],['']);
 assert.deepEqual([...read('brightonandhovealbion',script.replace('g.publish','o.publish')).values()],['2026-12-29T22:05:00.000Z']);
});
