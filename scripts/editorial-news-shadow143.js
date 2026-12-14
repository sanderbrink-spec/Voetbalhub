'use strict';
// Metadata-only audit. No network, AI calls, claim evidence or publication authority.
function classifyHeadline(title) {
 const t=String(title||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const rules=[
 ['transfer',/\b(transfer|transfergerucht|interesse|belangstelling|overstap|vertrek|huurovereenkomst|transferdoelwit|signing|loan move)\b/],
 ['injury',/\b(blessure|geblesseerd|kwetsuur|fitheid|injury|injured|sidelined|medische update)\b/],
 ['discipline',/\b(schorsing|geschorst|tuchtzaak|suspension|suspended|ban)\b/],
 ['coach',/\b(trainer|coach|manager|trainerswissel|ontslag|ontslaat|ontslagen|ontslagdreiging|sacked|dismissed)\b/],
 ['contract',/\b(contract|contractverlenging|verlengt|extension|renewal)\b/],
 ['interview',/\b(interview|persconferentie|zegt|reageert|uitspraak|uitspraken|speaks|says|press conference)\b/],
 ['analysis',/\b(analyse|historisch|historische|record|vrije val|analysis|statistieken|duiding)\b/],
 ['club',/\b(clubbeleid|bestuur|directie|aanvoerdersband|captaincy|stadion|supporters|board)\b/]
 ];
 return rules.filter(([,re])=>re.test(t)).map(([key])=>key);
}
function auditLeads(leads,registry,{now,maxAgeHours=72}={}) {
 if(!Number.isFinite(now)||!Number.isFinite(maxAgeHours)||maxAgeHours<=0)throw new TypeError('Invalid audit clock/window');
 if(!Array.isArray(leads)||!Array.isArray(registry))throw new TypeError('Expected arrays');
 const allowed=new Map(registry.filter(r=>r?.metadataAllowed===true&&typeof r.hostname==='string'&&typeof r.family==='string'&&r.family.trim()).map(r=>[r.hostname.toLowerCase(),r]));
 const seen=new Set(), results=[], counts={accepted:0,unknown:0,duplicate:0,invalid:0,stale:0,unclassified:0};
 for(const lead of leads){
  let u; try{u=new URL(lead?.url);if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error();}catch{counts.invalid++;continue;}
  const entry=allowed.get(u.hostname.toLowerCase());
  if(!entry){counts.unknown++;continue;}
  const at=typeof lead.publishedAt==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(lead.publishedAt)?Date.parse(lead.publishedAt):NaN;
  if(!Number.isFinite(at)||at>now||typeof lead.title!=='string'||!lead.title.trim()){counts.invalid++;continue;}
  if(now-at>maxAgeHours*3600000){counts.stale++;continue;}
  u.hash='';for(const key of [...u.searchParams.keys()])if(/^utm_/i.test(key)||/^(fbclid|gclid)$/i.test(key))u.searchParams.delete(key);u.searchParams.sort();
  const url=u.href;if(seen.has(url)){counts.duplicate++;continue;}seen.add(url);
  const categories=classifyHeadline(lead.title);
  if(!categories.length)counts.unclassified++;
  counts.accepted++;
  results.push({url,sourceFamily:entry.family,publishedAt:new Date(at).toISOString(),categories,classification:'metadata_hint_only',evidence:false,publicationAllowed:false});
 }
 return {counts,results};
}
module.exports={classifyHeadline,auditLeads};
