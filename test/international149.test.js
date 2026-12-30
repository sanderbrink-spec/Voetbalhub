const test=require('node:test');
test('inspect official publication path and structured fields',async()=>{
await Promise.allSettled(['en/actualidad/','en/noticias-primer-equipo/','es/noticias-primer-equipo/','es/actualidad/','en/ilyes-hamache-is-now-a-yellow/','en/ilyes-hamache-ya-es-groguet-26-27/','es/ilyes-hamache-ya-es-groguet-26-27/'].map(async url=>{
 const r=await fetch('https://villarrealcf.es/'+url,{headers:{'User-Agent':'VeldioEditorial/2.0'},redirect:'manual',signal:AbortSignal.timeout(10000)});
 const h=await r.text();
 const fields=[/ilyes-hamache-[a-z]/i,/\\?"slug\\?":\\?"fans-enjoy/,/property="og:url"/,/Villarreal CF have reached/,/canonical"/];
 const tags=fields.map(re=>h.search(re)).filter(i=>i>=0).map(i=>h.slice(Math.max(0,i-75),i+95).replace(/\s+/g,' '));
 console.log('META149',JSON.stringify({url,status:r.status,redirect:r.headers.get('location'),tags}));
}));
});
