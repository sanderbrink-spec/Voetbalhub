const test=require('node:test');
test('inspect only source link formats and date attributes',async()=>{
const pages=['https://fcvolendam.nl/nieuws/','https://www.cambuur.nl/nieuws/','https://www.tottenhamhotspur.com/news/','https://www.brightonandhovealbion.com/latest-news-men','https://www.fcdenbosch.nl/feed/','https://www.fcdenbosch.nl/','https://www.tottenhamhotspur.com/','https://www.brightonandhovealbion.com/','https://www.cambuur.nl/nieuws/koop-nu-je-kaarten-voor-purmersteijn-en-willem-ii-thuis/','https://www.leedsunited.com/en/news/hull-city-vs-leeds-united-team-news-key-stats-and-everything-you-need-to-know','https://fcvolendam.nl/nieuws/doelpunt-van-het-jaar-2026-stem-nu/'];
await Promise.allSettled(pages.map(async url=>{
 const r=await fetch(url,{headers:{'User-Agent':'VeldioEditorial/2.0'},redirect:'manual',signal:AbortSignal.timeout(10000)});
 const h=await r.text();
 const patterns=[/doelpunt-van-het-jaar-2026/i,/purmersteijn-en-willem-ii-thuis/i,/\/news\/\d{6}/i,/\/media-article\//i,/dunk-sets/i,/"slug":/i,/<pubDate>/i,/publish-date/i,/2026-12-29/i,/29-12-2026/i,/22 dec 2026/i,/article__date/i,/spurs-vs/i,/december 2026/i,/data-date/i,/\.xml"/i];
 const tags=patterns.map(re=>h.search(re)).filter(i=>i>=0).map(i=>h.slice(Math.max(0,i-42),i+78).replace(/\s+/g,' '));
 console.log('META149',JSON.stringify({url,status:r.status,tags}));
}));
});
