'use strict';
// Bound public syndication only. Never fetch the linked pages. No raw RSS in logs or persisted tips.
const feeds=[
 ['vi','Voetbal International','vi.nl','/feed/news.xml','PXR'],
 ['vp','VoetbalPrimeur','voetbalprimeur.nl','/feed/news.xml','PXR'],
 ['vz','Voetbalzone','voetbalzone.nl','/rss/rss.xml','VZ']
].map(([publisher,name,host,path,owner])=>({publisher,name,host,url:'https://www.'+host+path,owner}));
const clean=s=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/<[^>]*>/g,' ').replace(/&(?:amp|quot|apos|nbsp);/g,x=>({'&amp;':'&','&quot;':'"','&apos;':"'",'&nbsp;':' '})[x]).replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>{const v=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);return v>=32&&v<=0x10ffff?String.fromCodePoint(v):' ';}).replace(/\s+/g,' ').trim();
function parse(xml,source,now){
 if(typeof xml!=='string'||xml.length>1500000||!/<rss\b/i.test(xml)||/<!ENTITY/i.test(xml))return [];
 const items=new Map();
 for(const [,raw] of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
  if(items.size>=45)break;
  const field=k=>clean(raw.match(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+k+'>','i'))?.[1]||'');
  const title=field('title'),at=Date.parse(field('pubDate')||field('dc:date'));
  if(!(at<=now&&now-at<24*3600000)||title.length<12||title.length>230)continue;
  let u;try{u=new URL(field('link'));}catch{continue;}
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.hostname.replace(/^www\./,'')!==source.host||
   !/^\/(?:nieuws|artikel|news|in-beeld|transfernieuws)\/[^/?#]+/i.test(u.pathname)||/%2f|%5c/i.test(u.pathname))continue;
  const url=u.origin+u.pathname;
  const text=field('description');
  if(/\b(?:pro only|premium|gesponsord|advertorial|betaalmuur|abonneer je|alleen voor abonnees)\b/i.test(title+' '+text))continue;
  items.set(url,{publisher:source.publisher,name:source.name,owner:source.owner,url,title,publishedAt:new Date(at).toISOString(),
   text:text.length>=70&&text.length<=1500&&!/[<>]/.test(text)?text:''});
 }
 return [...items.values()];
}
async function scan(fetcher,read,now){
 const responses=await Promise.all(feeds.map(async s=>{
  try{
   const r=await fetcher(s.url,{redirect:'error',headers:{Accept:'application/rss+xml, application/xml, text/xml','User-Agent':'VeldioEditorial/2.0'},signal:AbortSignal.timeout(10000)});
   if(!r.ok){await r.body?.cancel();return {status:'http_'+r.status,rows:[]};}
   const xml=await read(r),rows=parse(xml,s,now);
   return {status:rows.length?'ok':/<rss\b/i.test(xml)?'empty':'not_rss',rows};
  }catch{return {status:'unavailable',rows:[]};}
 }));
 return {items:responses.flatMap(r=>r.rows),stats:responses.map(({status,rows},i)=>({id:feeds[i].publisher,status,signals:rows.length,descriptions:rows.filter(r=>r.text).length}))};
}
module.exports={feeds,parse,scan};
