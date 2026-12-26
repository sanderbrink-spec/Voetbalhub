'use strict';
const {extract}=require('./editorial-transfer-rumours143');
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
  const categories=classifyHeadline(textValue(title));
  counts.accepted++;
  // Feed retrieval time is not an article publication or index time.
  const rumour=extract(textValue(title));
  if(rumour&&!categories.includes('transfer'))categories.push('transfer');
  if(!categories.length)counts.unclassified++;
  results.push({url,...(rumour?{rumour}:{}),sourceFamily:family,retrievedAt:new Date(now).toISOString(),indexedAt:null,publishedAt:null,categories,classification:'metadata_hint_only',evidence:false,publicationAllowed:false});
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
// Transient provider failures and empty results allow a bounded reserve route.
// A denied DOC request skips GAL; do not retry an access-denied provider.
function transient(error){
 return error?.status===429||error?.status===408||error?.status>=500||
 ['TimeoutError','AbortError','SyntaxError'].includes(error?.name)||
 /(?:fetch failed|network|timeout|timed out|GDELT response|GAL RSS|GAL HTTP (?:429|5\d\d)|Missing GAL response)/i.test(error?.message||'');
}
async function scanWithFallback(registry,options={}){
 const {officialScanner}=options;
 const attempts=[];let requests=0,docStatus=null,docRetryAt=null,healthy=false,emptyReport=null;
 const finish=(report,source)=>({...report,source,docStatus,docRetryAt,requests,attempts:[...attempts]});
 function record(source,report){
  requests+=report.requests||0;
  attempts.push({source,status:report.status,accepted:report.counts?.accepted||0});
  if(report.status==='shadow_only'||report.status==='no_leads'){healthy=true;emptyReport=report;}
 }
 function failed(source,e){
  requests+=e.requests??1;
  attempts.push({source,status:'unavailable',error:String(e.message||e).slice(0,200)});
 }
 let denied=false;
 try{
  const report=await scanGdelt(registry,options);
  record('doc',report);
  if(report.results.length||report.status==='no_approved_sources')return finish(report,'doc');
 }catch(error){
  if(!transient(error)&&![401,403].includes(error.status))throw error;
  docStatus=error.status??error.name;
  docRetryAt=error.retryAt??options.now+900000;
  denied=[401,403].includes(error.status);
  failed('doc',error);
 }
 if(!denied){
  try{
   const report=await scanGal(registry,options);
   record('gal_rss',report);
   if(report.results.length)return finish(report,'gal_rss');
  }catch(error){failed('gal_rss',error);if(!officialScanner)throw error;}
 }
 if(typeof officialScanner==='function'){
  try{
   const report=await officialScanner(options);
   record('official_indexes',report);
   if(report.results.length)return finish(report,'official_indexes');
  }catch(error){failed('official_indexes',error);}
 }
 if(healthy&&emptyReport)return finish({...emptyReport,status:'no_leads'},'none');
 const error=Error('All news routes unavailable: '+attempts.map(a=>a.source+': '+(a.error||a.status)).join('; '));
 error.attempts=attempts;error.requests=requests;error.docRetryAt=docRetryAt;throw error;
}
module.exports={parseGal,scanGal,scanWithFallback,FEED,transient};
