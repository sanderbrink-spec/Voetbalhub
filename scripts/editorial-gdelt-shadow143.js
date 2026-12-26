'use strict';
const {extract}=require('./editorial-transfer-rumours143');
// Separate shadow-only GDELT connector. Never fetch publisher pages or publish.
const {classifyHeadline}=require('./editorial-news-shadow143');
const ATTRIBUTION='The GDELT Project — https://www.gdeltproject.org/';
const ENDPOINT='https://api.gdeltproject.org/api/v2/doc/doc';
const LIMIT=50, MAX_BYTES=512*1024;
function approvedHosts(registry){
 if(!Array.isArray(registry))throw new TypeError('Expected source registry');
 const approved=new Map();
 for(const r of registry){
  if(r?.metadataAllowed!==true||typeof r.hostname!=='string'||typeof r.family!=='string'||!r.family.trim()||typeof r.approvalRef!=='string'||!r.approvalRef.trim())continue;
  const host=r.hostname.toLowerCase();
  if(!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(host))continue;
  if(approved.has(host))throw Error('Duplicate approved hostname');
  approved.set(host,r.family);
 }
 return approved;
}
function queryUrl(registry){
 const hosts=[...approvedHosts(registry).keys()].sort();
 if(!hosts.length)return null;
 if(hosts.length>10)throw Error('Maximum ten source hosts per request');
 const url=new URL(ENDPOINT);
 // Combine approved bare/www pairs in the provider query only.
 // parseGdelt still validates every returned hostname against the exact registry.
 const terms=hosts.filter(h=>!h.startsWith('www.')||!hosts.includes(h.slice(4)))
  .map(h=>hosts.includes('www.'+h)?'domain:'+h:'domainis:'+h);
 const domain=terms.join(' OR ');
 url.search=new URLSearchParams({query:terms.length===1?domain:'('+domain+')',mode:'artlist',format:'json',timespan:'24h',sort:'datedesc',maxrecords:String(LIMIT)});
 return url.href;
}
function parseSeen(value){
 if(typeof value!=='string'||!/^\d{8}T\d{6}Z$/.test(value))return null;
 const iso=value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6,8)+'T'+value.slice(9,11)+':'+value.slice(11,13)+':'+value.slice(13,15)+'.000Z';
 const n=Date.parse(iso);
 return Number.isFinite(n)&&new Date(n).toISOString()===iso?n:null;
}
function parseGdelt(payload,registry,now){
 if(!Number.isFinite(now)||!Array.isArray(payload?.articles))throw Error('Invalid GDELT response or clock');
 const approved=approvedHosts(registry),seen=new Set(),results=[];
 const counts={received:payload.articles.length,accepted:0,invalid:0,unapproved:0,duplicate:0,outsideWindow:0,unclassified:0,truncated:Math.max(0,payload.articles.length-LIMIT)};
 for(const a of payload.articles.slice(0,LIMIT)){
  let u;try{u=new URL(a?.url);if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error();}catch{counts.invalid++;continue;}
  const family=approved.get(u.hostname.toLowerCase());
  if(!family){counts.unapproved++;continue;}
  const indexed=parseSeen(a.seendate);
  if(indexed===null||typeof a.title!=='string'||!a.title.trim()){counts.invalid++;continue;}
  if(indexed>now||now-indexed>24*3600000){counts.outsideWindow++;continue;}
  u.hash='';for(const k of [...u.searchParams.keys()])if(/^utm_/i.test(k)||/^(fbclid|gclid)$/i.test(k))u.searchParams.delete(k);u.searchParams.sort();
  const url=u.href;if(seen.has(url)){counts.duplicate++;continue;}seen.add(url);
  const categories=classifyHeadline(a.title);
  
  counts.accepted++;
  // seendate is discovery/index time, NOT verified publisher publication time.
  const rumour=extract(a.title);
  if(rumour&&!categories.includes('transfer'))categories.push('transfer');
  if(!categories.length)counts.unclassified++;
  results.push({url,...(rumour?{rumour}:{}),sourceFamily:family,indexedAt:new Date(indexed).toISOString(),publishedAt:null,categories,classification:'metadata_hint_only',evidence:false,publicationAllowed:false});
 }
 return {attribution:ATTRIBUTION,counts,results};
}
function retryAfterAt(value,now){
 const seconds=typeof value==='string'&&/^\d+$/.test(value.trim())?Number(value):NaN;
 const at=Number.isFinite(seconds)?now+seconds*1000:typeof value==='string'&&value.includes(',')?Date.parse(value):NaN;
 return Math.max(now+15*60*1000,Number.isFinite(at)?at:0);
}
async function scanGdelt(registry,{now,fetcher=globalThis.fetch,blockedUntil=0}={}){
 if(!Number.isFinite(now))throw new TypeError('Explicit audit clock required');
 if(blockedUntil>now){const error=Error('GDELT HTTP 429 cooldown');error.status=429;error.retryAt=blockedUntil;error.requests=0;throw error;}
 const url=queryUrl(registry);
 if(!url)return {...parseGdelt({articles:[]},registry,now),status:'no_approved_sources',requests:0};
 const response=await fetcher(url,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)});
 if(!response.ok){const error=Error('GDELT HTTP '+response.status);error.status=response.status;error.requests=1;if(response.status===429)error.retryAt=retryAfterAt(response.headers.get('retry-after'),now);await response.body?.cancel();throw error;}
 if(!response.body)throw Error('Missing GDELT response body');
 const reader=response.body.getReader(), chunks=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BYTES)throw Error('GDELT response too large');chunks.push(Buffer.from(value));}}
 catch(e){await reader.cancel().catch(()=>{});throw e;}
 finally{reader.releaseLock();}
 const report=parseGdelt(JSON.parse(Buffer.concat(chunks).toString('utf8')),registry,now);
 return {...report,status:'shadow_only',requests:1};
}
module.exports={queryUrl,parseGdelt,scanGdelt,ATTRIBUTION,retryAfterAt};
