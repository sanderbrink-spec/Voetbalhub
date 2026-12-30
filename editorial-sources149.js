'use strict';
// Discovery feeds contribute titles only. Never fetch linked media pages or pass
// titles to the writer, verification ledger or primary authority checks.
const feeds=[
 {id:'bbc',url:'https://feeds.bbci.co.uk/sport/football/rss.xml',host:/^(?:www\.)?bbc\.(?:co\.uk|com)$/,path:/^\/sport\/football\/(?:articles\/[a-z0-9]+|\d+)\/?$/},
 {id:'nu',url:'https://www.nu.nl/rss/Voetbal',host:/^(?:www\.)?nu\.nl$/,path:/^\/(?:voetbal|sport|sport-overig)\/\d+\/[^/]+\.html$/}
];
function parse(xml,source,now){
 if(typeof xml!=='string'||xml.length>1500000||!/<rss\b/i.test(xml))return [];
 const found=new Map();
 for(const [,raw] of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
  if(found.size>=35)break;
  const field=name=>((raw.match(new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+name+'>','i'))||[])[1]||'')
   .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
  const title=field('title'),at=Date.parse(field('pubDate'));
  if(title.length<12||title.length>220||!(at<=now&&now-at<=36*36e5))continue;
  try{
   const url=new URL(field('link'));
   if(url.protocol!=='https:'||url.port||url.username||url.password||!source.host.test(url.hostname)||!source.path.test(url.pathname))continue;
   found.set(url.pathname,{publisher:source.id,title,publishedAt:new Date(at).toISOString()});
  }catch{}
 }
 return [...found.values()];
}
async function scout(fetcher,read,now){
 const reports=await Promise.all(feeds.map(async source=>{
  try{
   const response=await fetcher(source.url,{redirect:'error',headers:{Accept:'application/rss+xml, application/xml, text/xml','User-Agent':'VeldioEditorial/2.0'},signal:AbortSignal.timeout(9000)});
   if(!response.ok){await response.body?.cancel();return {id:source.id,status:'http_'+response.status,items:[]};}
   const items=parse(await read(response),source,now);
   return {id:source.id,status:items.length?'ok':'empty',items};
  }catch{return {id:source.id,status:'unavailable',items:[]};}
 }));
 return {leads:reports.flatMap(x=>x.items),stats:reports.map(({id,status,items})=>({id,status,signals:items.length}))};
}
function coverage(indexes,docs,now){
 return indexes.filter(x=>x.expanded149).map(index=>{
  const domain=new URL(index.url).hostname.replace(/^www\./,'');
  const pages=docs.filter(d=>new URL(d.url).hostname.replace(/^www\./,'')===domain);
  return {domain,readable:pages.length,dated:pages.filter(d=>Number.isFinite(Date.parse(d.publishedAt))).length,
    current:pages.filter(d=>{const age=now-Date.parse(d.publishedAt);return age>=0&&age<=72*36e5;}).length};
 });
}
// Round-robin within each scan to avoid sending six simultaneous requests to one publisher.
function spread(urls){
 const lists=new Map();
 for(const url of urls){
  const host=new URL(url).hostname.replace(/^www\./,'');
  if(!lists.has(host))lists.set(host,[]);
  lists.get(host).push(url);
 }
 const result=[];
 while(lists.size)for(const [host,list] of lists){result.push(list.shift());if(!list.length)lists.delete(host);}
 return result;
}
module.exports={feeds,parse,scout,coverage,spread};
