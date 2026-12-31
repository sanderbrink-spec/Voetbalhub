'use strict';
const {articleUrl}=require('./scripts/editorial-discovery53');
const {newsIndexes}=require('./automatic-editorial.json');
const clean=s=>' '+String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+' ';
const club=s=>clean(s).replace(/^ (?:afc|fc|sc) | (?:fc|afc) $/g,' ');
const tokens=s=>new Set(clean(s).trim().split(' ').filter(w=>w.length>=4&&!/^(?:voor|naar|over|door|deze|tegen|nieuws|club|wedstrijd|verslag|meteen|eerste|laatste|nieuwe|video|terug|reactie|seizoen|contract|transfer|samenvatting|heeft|wordt|ajax|feyenoord|twente|eredivisie|[0-9]+)$/.test(w)));
function reserve(index,seen,leads,docs,matches,now,owner){
 // Filter before ranking. Late feeds must still compete for research slots.
 const topics=[...leads,...docs].filter(d=>{
  const age=now-Date.parse(d?.publishedAt);
  return age>=0&&age<=48*36e5;
 }).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt))
   .slice(0,600).map(d=>tokens(d.title));
 // Prioritize exact names from recent official articles across publishers.
 const people=docs.flatMap(doc=>{
  const age=now-Date.parse(doc.publishedAt);
  if(!(age>=0&&age<=72*36e5)||!articleUrl(doc.url,newsIndexes))return [];
  return require('./editorial-research148').names(doc).map(name=>({name:clean(name),publisher:owner(doc.url)}));
 });
 const hits=[],unique=new Set();
 for(const raw of index){
  const url=articleUrl(raw,newsIndexes);
  if(!url||seen.has(url)||unique.has(url))continue;
  unique.add(url);
  const slug=clean(new URL(url).pathname.split('/').filter(Boolean).pop());
  const words=tokens(slug);
  const fixture=matches.some(m=>m&&[m.homeTeam,m.awayTeam].every(t=>t&&slug.includes(club(t))));
  const person=people.some(p=>slug.includes(p.name)&&p.publisher!==owner(url));
  const score=person?12:fixture?10:Math.max(0,...topics.map(t=>[...t].filter(w=>words.has(w)).length));
  if(score>=2)hits.push({url,score});
 }
 // Rotate ties once per quarter hour. Keep exact matches ahead of keyword
 // hits, with the same per-publisher and total request limits.
 const buckets=new Map();
 for(const hit of hits){
  if(!buckets.has(hit.score))buckets.set(hit.score,[]);
  buckets.get(hit.score).push(hit);
 }
 const ranked=[];
 for(const bucket of buckets.values()){
  const start=Math.floor(now/900000)%bucket.length;
  ranked.push(...bucket.slice(start),...bucket.slice(0,start));
 }
 const counts=new Map();
 return ranked.sort((a,b)=>b.score-a.score).filter(({url})=>{
  const k=owner(url);counts.set(k,(counts.get(k)||0)+1);return counts.get(k)<=3;
 }).slice(0,12).map(h=>h.url);
}
function distinct(a,b,now){
 const x=Date.parse(a.publishedAt),y=Date.parse(b.publishedAt);
 return Math.max(x,y)<=now&&now-Math.min(x,y)<=72*36e5&&Math.abs(x-y)<=36*36e5&&
  clean(a.text).slice(0,240)!==clean(b.text).slice(0,240);
}
function canonical(url){return !!url&&articleUrl(url,newsIndexes)===url;}
const marker='Volgens het aanvullende wedstrijdverslag ';
function moment(record,doc,now){
 const m=record.match,at=Date.parse(doc.publishedAt),kick=Date.parse(record.publishedAt);
 if(!canonical(doc.url)||!(at<=now&&at>=kick+75*60000&&at<=kick+36*36e5))return;
 const intro=doc.title+' '+doc.text.slice(0,450);
 if(/\b(?:o\d\d|u\d\d|jong (?=fc|ajax|psv|az|utrecht)|vrouwen|women|jeugd|youth|academy|beloften|voorbeschouwing|preview|oefenduel|friendly|terugblik op vorig)\b/i.test(intro))return;
 const a=club(m.homeTeam),b=club(m.awayTeam),score=m.homeScore+' '+m.awayScore;
 const label=clean(intro.replace(/(\d+)\s*[-–:]\s*(\d+)/g,' uitslag $1 $2 '));
 if(![a+'uitslag '+score+b,a+b.trim()+' uitslag '+score+' '].some(s=>label.includes(s)))return;
 // Accept independent declarative sentences only. No inference of side, time or cause.
 const event=/(?:^|[.!?]\s+)(\p{Lu}[\p{L}’'-]+(?: (?:van |de |van de |van der )?\p{Lu}[\p{L}’'-]+)?) (?:raakte (?:met (?:een|zijn) (?:schot|kopbal) )?de (paal|lat)|schoot tegen de (paal|lat)|hit the (post|crossbar))\.(?=\s|$)/u.exec(doc.text);
 if(!event||/^(?:Hij|Zij|City|Everton|Daarna|Ook|Vervolgens|He|She|Ajax|PSV|Feyenoord)\b/.test(event[1]))return;
 return marker+'raakte '+event[1]+' de '+(/^(lat|crossbar)$/.test(event[2]||event[3]||event[4])?'lat':'paal')+'.';
}
function enrich(record,docs,now){
 if(!/^sm-\d+$/.test(record?.matchId))return record;
 const sources=[...record.sources],verifiedFacts=[...record.verifiedFacts];
 const used=new Set(sources.map(s=>new URL(s.url).hostname.replace(/^www\./,'')));
 for(const doc of docs){
  if(verifiedFacts.length>=20||sources.length>=record.sources.length+2)break;
  if(!canonical(doc.url))continue;
  const host=new URL(doc.url).hostname.replace(/^www\./,'');
  if(used.has(host))continue;
  const fact=moment(record,doc,now);
  if(!fact||verifiedFacts.includes(fact))continue;
  verifiedFacts.push(fact);sources.push({url:doc.url});used.add(host);
 }
 return {...record,sources,verifiedFacts};
}
function provenance(record,candidate,indices){
 if(!record)return candidate.facts.map(f=>[...new Set(f.evidence.map(e=>indices.indexOf(e.source)))]);
 let next=record.matchEvidence?2:1;
 return record.verifiedFacts.map(f=>[f.startsWith(marker)?next++:record.matchEvidence&&f.startsWith('Volgens het officiële wedstrijdverslag ')?1:0]);
}
async function replay(payload,load){
 if(!/^sm-\d+$/.test(payload.matchId))return [];
 const extra=payload.sources.slice(payload.matchEvidence?2:1);
 if(extra.length>2||extra.some(s=>!canonical(s.url)))return null;
 try{
  return await Promise.all(extra.map(async s=>{
   const doc=await load(s.url);
   if(doc.url!==s.url)throw Error('Onverwachte bron');
   return doc;
  }));
 }catch{return null;}
}
module.exports={reserve,distinct,enrich,provenance,replay};
