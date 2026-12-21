'use strict';
// Independent reserve: only existing production-approved official index URLs.
// No media-site requests, article body fetch, publication, or new permissions.
const config=require('../automatic-editorial.json');
const {articleUrl,scanOfficialIndexes}=require('./editorial-discovery53');
const {classifyHeadline}=require('./editorial-news-shadow143');
const HOSTS=new Set(['ajax.nl','fcgroningen.nl','psv.nl','feyenoord.com','eredivisie.nl','knvb.nl','onsoranje.nl','uefa.com','az.nl','peczwolle.nl','fctwente.nl','fortunasittard.nl','willem-ii.nl','keukenkampioendivisie.nl','ussoccer.com','inter.it','liverpoolfc.com','eurojackpotknvbbeker.nl','english.ajax.nl','ohleuven.com']);
const MAX_BYTES=3000000;
const canonicalHost=u=>new URL(u).hostname.replace(/^www\./,'');
function selectedIndexes(now=Date.now()){
 const groups=new Map();
 for(const i of config.newsIndexes){
  const h=canonicalHost(i.url);
  if(!HOSTS.has(h)||!config.officialDomains.includes(h))continue;
  if(!groups.has(h))groups.set(h,[]);
  const group=groups.get(h);
  if(!group.some(entry=>entry.url===i.url))group.push(i);
 }
 const fixed=['ajax.nl','eredivisie.nl'].filter(h=>groups.has(h)).map(h=>{const desk=groups.get(h);groups.delete(h);return desk[0];});
 const desks=[...groups.values()];
 if(!desks.length)return fixed;
 // Visit distinct hosts in each quarter; on each full traversal rotate that
 // host's configured index, so UEFA's other competitions are not starved.
 const count=Math.min(8-fixed.length,desks.length);
 const start=Math.floor(now/900000)*count;
 return fixed.concat(Array.from({length:count},(_,offset)=>{
  const visit=start+offset;
  const group=desks[((visit%desks.length)+desks.length)%desks.length];
  const cycle=Math.floor(visit/desks.length);
  return group[((cycle%group.length)+group.length)%group.length];
 }));
}
function indexHints(html,index,now){
 const found=new Map();
 for(const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a\s*>/gi)){
  let url;try{url=articleUrl(new URL(m[1].replace(/&amp;/g,'&'),index.url).href,[index]);}catch{continue;}
  if(!url||url===index.url)continue;
  const title=m[2].replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
  const categories=classifyHeadline(title);
  if(found.has(url)){const item=found.get(url);item.categories=[...new Set([...item.categories,...categories])];continue;}
  if(found.size>=12)continue;
  found.set(url,{url,sourceFamily:canonicalHost(index.url),retrievedAt:new Date(now).toISOString(),indexedAt:null,publishedAt:null,categories,classification:'metadata_hint_only',evidence:false,publicationAllowed:false});
 }
 return [...found.values()];
}
async function scanOfficialReserve({now,fetcher=globalThis.fetch,indexes=selectedIndexes(now)}={}){
 if(!Number.isFinite(now))throw TypeError('Explicit audit clock required');
 const allowed=new Map(selectedIndexes(now).map(i=>[i.url,i.articlePath]));
 if(!Array.isArray(indexes)||indexes.length>8||indexes.some(i=>!i||!allowed.has(i.url)||allowed.get(i.url)!==i.articlePath))throw Error('Unapproved official index');
 let requests=0;
 const results=await scanOfficialIndexes(indexes,async index=>{
  requests++;
  const response=await fetcher(index.url,{redirect:'error',headers:{'User-Agent':'VeldioEditorial/2.0','Accept':'text/html'},signal:AbortSignal.timeout(12000)});
  if(!response.ok){await response.body?.cancel();throw Error('HTTP '+response.status);}
  if(!response.body||!/text\/html|application\/xhtml\+xml/i.test(response.headers.get('content-type')||'')){await response.body?.cancel();throw Error('Invalid index content type');}
  const reader=response.body.getReader(),chunks=[];let total=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BYTES)throw Error('Index response too large');chunks.push(Buffer.from(value));}}
  catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
  return indexHints(Buffer.concat(chunks).toString('utf8'),index,now);
 });
 const sources=[];
 for(const [i,r] of results.entries()){
  sources.push({url:indexes[i].url,status:r.status==='fulfilled'?'ok':'unavailable',links:r.status==='fulfilled'?r.value.length:0,error:r.status==='rejected'?String(r.reason?.message||r.reason).slice(0,160):null});
 }
 // Interleave origins so a busy first index cannot crowd out later clubs.
 const groups=results.filter(r=>r.status==='fulfilled').map(r=>r.value);
 const balanced=new Map();
 for(let offset=0;offset<12 && balanced.size<50;offset++){
  for(const group of groups){
   const item=group[offset];
   if(item && balanced.size<50)balanced.set(item.url,item);
  }
 }
 const hints=[...balanced.values()];
 return {source:'official_indexes',status:hints.length?'shadow_only':sources.some(s=>s.status==='ok')?'no_leads':'unavailable',requests,sources,counts:{accepted:hints.length,unclassified:hints.filter(h=>!h.categories.length).length},results:hints};
}
module.exports={selectedIndexes,indexHints,scanOfficialReserve};

