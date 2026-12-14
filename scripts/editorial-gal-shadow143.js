'use strict';
const {classifyHeadline}=require('./editorial-news-shadow143');
const {scanGdelt,ATTRIBUTION}=require('./editorial-gdelt-shadow143');
const FEED='https://data.gdeltproject.org/gdeltv3/gal/feed.rss';
const MAX_BYTES=8*1024*1024;
function textValue(s){
 return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi,e=>{
 const named={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"};
 if(named[e])return named[e];
 const n=e.startsWith('&#x')?parseInt(e.slice(3,-1),16):Number(e.slice(2,-1));
 return Number.isInteger(n)&&n>=0&&n<=0x10ffff?String.fromCodePoint(n):'';
 }).trim();
}
function parseGal(xml,registry,now){
 if(typeof xml!=='string'||xml.length>MAX_BYTES||!Number.isFinite(now)||!/<rss(?:\s|>)/i.test(xml)||!/<\/rss\s*>/i.test(xml)||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Invalid GAL RSS');
 const hosts=new Map(registry.filter(r=>r?.metadataAllowed===true&&typeof r.approvalRef==='string'&&r.approvalRef.trim()&&typeof r.family==='string'&&r.family.trim()&&typeof r.hostname==='string').map(r=>[r.hostname.toLowerCase(),r.family]));
 const seen=new Set(),results=[];
 const counts={received:0,accepted:0,unapproved:0,invalid:0,duplicate:0,unclassified:0,truncated:0};
 for(const m of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item\s*>/gi)){
  counts.received++;
  const link=m[1].match(/<link(?:\s[^>]*)?>([\s\S]*?)<\/link\s*>/i)?.[1];
  const title=m[1].match(/<title(?:\s[^>]*)?>([\s\S]*?)<\/title\s*>/i)?.[1];
  let u;try{u=new URL(textValue(link||''));if(u.protocol!=='https:'||u.port||u.username||u.password||!title||!textValue(title))throw Error();}catch{counts.invalid++;continue;}
  const family=hosts.get(u.hostname.toLowerCase());if(!family){counts.unapproved++;continue;}
  u.hash='';for(const k of [...u.searchParams.keys()])if(/^utm_/i.test(k)||/^(fbclid|gclid)$/i.test(k))u.searchParams.delete(k);u.searchParams.sort();
  const url=u.href;if(seen.has(url)){counts.duplicate++;continue;}seen.add(url);
  if(results.length>=50){counts.truncated++;continue;}
  const categories=classifyHeadline(textValue(title));if(!categories.length)counts.unclassified++;
  counts.accepted++;
  // Feed retrieval time is not an article publication or index time.
  results.push({url,sourceFamily:family,retrievedAt:new Date(now).toISOString(),indexedAt:null,publishedAt:null,categories,classification:'metadata_hint_only',evidence:false,publicationAllowed:false});
 }
 return {attribution:ATTRIBUTION,counts,results};
}
async function scanGal(registry,{now,fetcher=globalThis.fetch}={}){
 if(!registry.some(r=>r?.metadataAllowed===true&&r.approvalRef))return {...parseGal('<rss></rss>',registry,now),status:'no_approved_sources',requests:0};
 const response=await fetcher(FEED,{redirect:'error',headers:{Accept:'application/rss+xml, application/xml, text/xml'},signal:AbortSignal.timeout(20000)});
 if(!response.ok){await response.body?.cancel();throw Error('GAL HTTP '+response.status);}
 if(!response.body)throw Error('Missing GAL response body');
 const reader=response.body.getReader(),chunks=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BYTES)throw Error('GAL response too large');chunks.push(Buffer.from(value));}}
 catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
 return {...parseGal(Buffer.concat(chunks).toString('utf8'),registry,now),status:'shadow_only',requests:1};
}
async function scanWithFallback(registry,options={}){
 try{return {...await scanGdelt(registry,options),source:'doc',docRetryAt:null};}
 catch(error){
  if(error.status!==429)throw error;
  const fallback=await scanGal(registry,options);
  return {...fallback,source:'gal_rss',docStatus:429,docRetryAt:error.retryAt,requests:fallback.requests+(error.requests||0)};
 }
}
module.exports={parseGal,scanGal,scanWithFallback,FEED};
