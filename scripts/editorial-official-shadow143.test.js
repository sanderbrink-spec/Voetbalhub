'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {scanWithFallback,FEED}=require('./editorial-gal-shadow143');
const {selectedIndexes,indexHints,scanOfficialReserve}=require('./editorial-official-shadow143');
const start=Date.parse('2026-12-14T12:15:00Z');
const now=Array.from({length:8},(_,i)=>start+i*900000).find(t=>selectedIndexes(t).some(i=>i.url.includes('fcgroningen.nl')));
const registry=[{hostname:'club.example',family:'club',metadataAllowed:true,approvalRef:'fixture'}];
const rss='<rss><channel><item><title>Transfer</title><link>https://club.example/news/1</link></item></channel></rss>';
const index=selectedIndexes(now).find(i=>i.url.includes('fcgroningen.nl'));
const html='<a href="/nieuws/voorbeeld/">Trainer reageert</a><a href="/nieuws/voorbeeld/?utm_source=x">Blessure</a><a href="https://evil.example/nieuws/voorbeeld/">Transfer</a>';
const officialScanner=options=>scanOfficialReserve({...options,indexes:[index]});
test('timeout fails over to GAL exactly once',async()=>{const calls=[];const r=await scanWithFallback(registry,{now,fetcher:async url=>{calls.push(url);if(url!==FEED)throw new DOMException('deadline','TimeoutError');return new Response(rss);}});assert.equal(r.source,'gal_rss');assert.equal(r.requests,2);assert.equal(calls.length,2);assert.equal(r.docStatus,'TimeoutError');assert.ok(r.docRetryAt>now);});
test('empty DOC fails over to nonempty GAL',async()=>{const r=await scanWithFallback(registry,{now,fetcher:async url=>url===FEED?new Response(rss):new Response('{"articles":[]}')});assert.equal(r.source,'gal_rss');assert.equal(r.attempts.length,2);});
test('DOC timeout and GAL 503 activate official reserve',async()=>{const calls=[];const r=await scanWithFallback(registry,{now,officialScanner,fetcher:async url=>{calls.push(url);if(url===FEED)return new Response('unavailable',{status:503});if(url===index.url)return new Response(html,{headers:{'content-type':'text/html'}});throw new DOMException('deadline','TimeoutError');}});assert.equal(r.source,'official_indexes');assert.equal(r.requests,3);assert.equal(r.counts.accepted,1);assert.deepEqual(r.results[0].categories,['coach','interview','injury']);assert.equal(r.results[0].publicationAllowed,false);assert.equal(r.results[0].publishedAt,null);assert.equal(r.attempts.length,3);assert.equal(calls.length,3);});
test('403 skips GAL, uses only independent official reserve',async()=>{const calls=[];const r=await scanWithFallback(registry,{now,officialScanner,fetcher:async url=>{calls.push(url);if(url===index.url)return new Response(html,{headers:{'content-type':'text/html'}});return new Response('denied',{status:403});}});assert.equal(r.source,'official_indexes');assert.equal(calls.length,2);assert.ok(!calls.includes(FEED));});
test('all unavailable gives diagnostic failure, not successful zero',async()=>{await assert.rejects(scanWithFallback(registry,{now,officialScanner,fetcher:async()=>new Response('unavailable',{status:503})}),e=>e.attempts.length===3&&e.requests===3&&/All news routes unavailable/.test(e.message));});
test('healthy empty responses are explicitly no leads',async()=>{const r=await scanWithFallback(registry,{now,officialScanner,fetcher:async url=>url===FEED?new Response('<rss></rss>'):url===index.url?new Response('<html></html>',{headers:{'content-type':'text/html'}}):new Response('{"articles":[]}')});assert.equal(r.status,'no_leads');assert.equal(r.results.length,0);assert.equal(r.source,'none');});
test('official reserve rejects unapproved index before network',async()=>{await assert.rejects(scanOfficialReserve({now,indexes:[{url:'https://evil.example',articlePath:'.*'}],fetcher:()=>{throw Error('network called')}}),/Unapproved official index/);});
test('official hints never assert dates or evidence',()=>{const r=indexHints(html,index,now);assert.equal(r.length,1);assert.equal(r[0].indexedAt,null);assert.equal(r[0].publishedAt,null);assert.equal(r[0].evidence,false);assert.equal(r[0].publicationAllowed,false);});
test('official reserve isolates denied or malformed source',async()=>{const r=await scanOfficialReserve({now,indexes:[index],fetcher:async()=>new Response('denied',{status:403})});assert.equal(r.status,'unavailable');assert.equal(r.results.length,0);assert.equal(r.sources[0].status,'unavailable');});
test('two adjacent rounds broaden coverage within eight requests per round',()=>{
 const first=selectedIndexes(now),second=selectedIndexes(now+900000);
 assert.equal(first.length,8);
 assert.equal(second.length,8);
 assert.ok(new Set([...first,...second].map(i=>i.url)).size>8);
});
test('unknown index with missing article path fails before fetch',async()=>{
 let calls=0;
 await assert.rejects(scanOfficialReserve({now,indexes:[{url:'https://example.org'}],fetcher:()=>{calls++;}}),/Unapproved official index/);
 assert.equal(calls,0);
});

test('all approved configured indexes are visited without adding requests per quarter',()=>{
 const config=require('../automatic-editorial.json');
 const seen=new Set();
 for(let quarter=0;quarter<100;quarter++){
  const indexes=selectedIndexes(start+quarter*900000);
  assert.equal(indexes.length,8);
  assert.equal(new Set(indexes.map(i=>new URL(i.url).hostname.replace(/^www\./,''))).size,8);
  for(const index of indexes){
   assert.ok(config.officialDomains.includes(new URL(index.url).hostname.replace(/^www\./,'')));
   assert.ok(config.newsIndexes.some(i=>i.url===index.url&&i.articlePath===index.articlePath));
   seen.add(index.url);
  }
 }
 for(const i of config.newsIndexes)assert.ok(seen.has(i.url),'Index never visited: '+i.url);
});

