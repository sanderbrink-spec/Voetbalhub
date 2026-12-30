const test=require('node:test');
test('inspect public article structure only',async()=>{
const pages=[
'https://www.cambuur.nl/nieuws/recordtransfer-ilyes-hamache-maakt-overstap-naar-villarreal-cf/',
'https://fcvolendam.nl/nieuws/fc-volendam-stelt-jeroen-burghout-aan-als-nieuwe-hoofdtrainer/',
'https://www.brightonandhovealbion.com/media-article/spurs-1-albion-1-premier-league-match-report-december-2026',
'https://www.leedsunited.com/en/news/farke-declares-perfect-night-after-five-star-performance',
'https://www.leedsunited.com/en/news/mauled-the-tigers-watch-leeds-5-0-win-away-to-hull-city',
'https://www.sportingkc.com/news/'];
await Promise.allSettled(pages.map(async url=>{
 const r=await fetch(url,{headers:{'User-Agent':'VeldioEditorial/2.0'},redirect:'manual',signal:AbortSignal.timeout(11000)});
 const h=await r.text();
 const a=h.replace(/<(script|svg|style|nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<!--.*?-->/g,'').replace(/\s+/g,' ');
 const tags=[...a.matchAll(/<(?:main|article|h1|time)\b[^>]*>/gi)].slice(0,5).map(m=>m[0].slice(0,100));
 const p=[...a.matchAll(/<p\b[^>]*>([\s\S]{1,4000}?)<\/p>/gi)].filter(m=>m[1].replace(/<[^>]*>/g,'').length>90);
 const first=p[0]?.index||a.search(/<h1/);
 const deeper=a.slice(Math.max(first-1100,0),first+160).replace(/>[^<]+</g,'><').slice(-650);
 const dates=[...h.matchAll(/(?:[0-9]{2}[-\/.]12[-\/.]2026|(?:[0-9]{1,2}) dec(?:ember)? 2026|publishDate\\?"|publishDateTime|article:published_time)/gi)].slice(0,3).map(m=>h.slice(m.index-43,m.index+60).replace(/\s+/g,' '));
 console.log('META149',JSON.stringify({url:url.split('/')[2],tags,p:p.length,deeper,dates}));
}));
});
