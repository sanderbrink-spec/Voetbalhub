// Temporary diagnostics for public source templates. No article text or headers logged.
const test=require('node:test');
const pages=[
'https://www.nac.nl/nieuws/reactie-op-artikelen-over-financiering-en-zeggenschap',
'https://www.sparta-rotterdam.nl/sparta-rotterdam-koopt-kasteel-spangen/',
'https://www.fcdenbosch.nl/fc-den-bosch-laat-zege-uit-handen-glippen-in-dordrecht/',
'https://www.sportingkc.com/news/sporting-kc-appoints-dick-schreuder-as-head-coach',
'https://www.leedsunited.com/en/news/hull-city-vs-leeds-united-team-news-key-stats-and-everything-you-need-to-know',
'https://fcvolendam.nl/nieuws/','https://www.cambuur.nl/nieuws/','https://www.tottenhamhotspur.com/news/','https://www.brightonandhovealbion.com/latest-news-men','https://www.sportingkc.com/news/'];
test('public template metadata',async()=>{
 await Promise.allSettled(pages.map(async url=>{
 const r=await fetch(url,{headers:{'User-Agent':'VeldioEditorial/2.0'},redirect:'manual',signal:AbortSignal.timeout(10000)});
 const h=await r.text();
 const tags=[...h.matchAll(/<[^<>]{0,100}(?:date|publish|time|datum|article:)[^<>]{0,160}>/gi)].map(m=>m[0].slice(0,170)).filter(x=>!/stylesheet|script src|svg|style=/.test(x)).slice(0,8);
 const dates=[...h.matchAll(/(?:2026-12-\d\d|\d{1,2} dec(?:ember)? 2026|Dec \d{1,2}, 2026|\d\d-12-2026)/gi)].slice(0,4).map(m=>h.slice(m.index-60,m.index+30).replace(/\s+/g,' '));
 const paths=url.includes('nieuws/')||url.endsWith('men')||url.endsWith('news/')?[...new Set([...h.matchAll(/href=["']([^"']{15,120})["']/ig)].map(m=>m[1]).filter(x=>/nieuws|media-article|news\/|december|voetbal/i.test(x)))].slice(0,7):[];
 console.log('META149',JSON.stringify({url,status:r.status,redirect:r.headers.get('location'),tags,dates,paths}));
 }));
});
