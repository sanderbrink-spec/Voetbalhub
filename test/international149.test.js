const test=require('node:test');
test('inspect public source markup for dates and links',async()=>{
const pages=['https://villarrealcf.es/en/noticias-primer-equipo/','https://villarrealcf.es/en/actualidad/','https://villarrealcf.es/en/','https://villarrealcf.es/en/ilyes-hamache-ya-es-groguet-26-27/','https://www.brightonandhovealbion.com/media-article/spurs-1-albion-1-premier-league-match-report-december-2026','https://www.brightonandhovealbion.com/media-article/player-interview-post-spurs-december-2026'];
await Promise.allSettled(pages.map(async url=>{
 const r=await fetch(url,{headers:{'User-Agent':'VeldioEditorial/2.0'},redirect:'manual',signal:AbortSignal.timeout(10000)});
 const h=await r.text();
 const fields=[/\.articleBody=/,/\.mediaType=/,/\.slug=/,/ilyes-hamache-ya-es-groguet/i,/hamache/i,/villarreal cf have reached/i,/\/en\/noticias-primer-equipo\//,/\.articleBody=\[/,/nodeType:/];
 const tags=fields.map(re=>h.search(re)).filter(i=>i>=0).map(i=>h.slice(Math.max(0,i-45),i+105).replace(/\s+/g,' '));
 console.log('META149',JSON.stringify({url,status:r.status,tags}));
}));
});
