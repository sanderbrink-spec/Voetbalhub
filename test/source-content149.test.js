const test=require('node:test');
test('inspect date and body attribute names',async()=>{
const pages=[
'https://www.cambuur.nl/nieuws/recordtransfer-ilyes-hamache-maakt-overstap-naar-villarreal-cf/',
'https://villarrealcf.es/en/ilyes-hamache-ya-es-groguet-26-27/',
'https://www.brightonandhovealbion.com/media-article/spurs-1-albion-1-premier-league-match-report-december-2026',
'https://www.leedsunited.com/en/news/farke-declares-perfect-night-after-five-star-performance'];
await Promise.allSettled(pages.map(async url=>{
 const r=await fetch(url,{headers:{'User-Agent':'VeldioEditorial/2.0'},redirect:'manual',signal:AbortSignal.timeout(10000)});
 const h=await r.text();
 const tags=[...h.matchAll(/<[^<>]{0,80}(?:time|date|publish|2026|article|og:title)[^<>]{0,130}>/gi)].map(m=>m[0]).filter(t=>/datetime|publish|og:title|date |article:|date"|date'|post-date/.test(t)).slice(0,8);
 const fields=[...new Set([...h.matchAll(/\ba\.([a-zA-Z0-9]+)=/g)].map(m=>m[1]))].slice(0,60);
 const markers=[/28 dec/i,/28.12.2026/i,/article:published/i,/published_time/i,/hamache is now a yellow/i,/\\u003cp\\u003e/i,/\.body=/,/\.content=/,/\.slug=/,/\\?"publishDate\\?":/];
 const dates=markers.map(re=>h.search(re)).filter(i=>i>=0).map(i=>h.slice(Math.max(0,i-60),i+65).replace(/\s+/g,' '));
 console.log('META149',JSON.stringify({url:url.split('/')[2],tags,fields,dates}));
}));
});
