'use strict';
// Read-only research: reuse existing official page reader and partner triage.
// No publication, generated claims, source-authority overrides or AI calls.
const {assign}=require('./newsroom-specialists128');
const config=require('../automatic-editorial.json');
const {articleUrl,scanOfficialIndexes}=require('./editorial-discovery53');
const {classifyHeadline}=require('./editorial-news-shadow143');
const canonical=u=>articleUrl(u,config.newsIndexes);
const host=u=>new URL(u).hostname.replace(/^www\./,'');
// Known language editions belong to the same publisher, never independent partners.
function sourceFamily(u){
 const name=host(u);
 if(['knvb.nl','eurojackpotknvbbeker.nl','onsoranje.nl'].includes(name))return 'knvb.nl';
 return name==='english.ajax.nl'?'ajax.nl':name;
}
function selectResearch(hints,limit=30){
 if(!Array.isArray(hints)||!Number.isInteger(limit)||limit<1||limit>30)throw TypeError('Invalid research limits');
 const groups=new Map(),seen=new Set();
 for(const h of hints){
  const url=canonical(h?.url);
  if(!url||!config.officialDomains.includes(host(url))||seen.has(url))continue;
  seen.add(url);const key=host(url);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({url,hintCategories:Array.isArray(h.categories)?h.categories:[]});
 }
 const selected=[];
 for(let i=0;i<6&&selected.length<limit;i++)for(const g of groups.values()){
  if(g[i]&&selected.length<limit)selected.push(g[i]);
 }
 return selected;
}
function strictDate(value,now){
 if(typeof value!=='string')return {status:'missing_date'};
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))return {status:'ambiguous_date'};
 const at=Date.parse(value),day=value.slice(0,10),d=Date.parse(day+'T00:00:00Z');
 if(!Number.isFinite(at)||!Number.isFinite(d)||new Date(d).toISOString().slice(0,10)!==day)return {status:'invalid_date'};
 if(at>now)return {status:'future_date'};
 if(now-at>72*3600000)return {status:'stale'};
 return {status:'current',publishedAt:new Date(at).toISOString()};
}
function tags(html,tag){return [...html.matchAll(new RegExp('<'+tag+'\\b[^>]*>','gi'))].map(m=>m[0]);}
function attr(tag,key){return tag.match(new RegExp('(?:^|\\s)'+key+'\\s*=\\s*(["\\\'])(.*?)\\1','i'))?.[2]||'';}
function explicitDate(doc,url,now){
 // Require article-bound canonical identity and a single explicit publisher
 // publication timestamp; never use retrieval time, dateModified or body dates.
 if(typeof doc.html!=='string')return {status:'missing_date_evidence'};
 const links=tags(doc.html,'link').filter(t=>attr(t,'rel').toLowerCase().split(/\s+/).includes('canonical'));
 const canonicalValues=[...new Set(links.map(t=>canonical(attr(t,'href').replace(/&amp;/g,'&'))))];
 if(canonicalValues.length!==1||canonicalValues[0]!==url)return {status:'unbound_date'};
 const dateValues=[];
 for(const t of tags(doc.html,'meta')){
  if(['article:published_time','og:datepublished'].includes((attr(t,'property')||attr(t,'name')).toLowerCase()))dateValues.push(attr(t,'content'));
 }
 for(const m of doc.html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
  try{
   const walk=x=>{
    if(!x||typeof x!=='object')return;
    if(Array.isArray(x)){x.forEach(walk);return;}
    const types=[x['@type']].flat();
    if(types.some(t=>['NewsArticle','Article','BlogPosting','ReportageNewsArticle'].includes(t))&&typeof x.datePublished==='string'){
     const identity=x.url||x.mainEntityOfPage?.['@id']||x.mainEntityOfPage||x['@id'];
     if(typeof identity==='string'&&canonical(identity)===url)dateValues.push(x.datePublished);
    }
    if(x['@graph'])walk(x['@graph']);
   };walk(JSON.parse(m[1]));
  }catch{}
 }
 const unique=[...new Set(dateValues)];
 if(!unique.length)return {status:'missing_date_evidence'};
 const parsed=unique.map(v=>strictDate(v,now));
 if(unique.length>1){
  const instants=unique.map(Date.parse);
  if(instants.some(n=>!Number.isFinite(n))||new Set(instants).size>1||parsed.some(p=>p.status==='ambiguous_date'||p.status==='invalid_date'))return {status:'conflicting_dates'};
 }
 return parsed[0];
}
// These desks assign research work. A publisher or keyword cannot confirm a claim.
function researchAssignment(doc,categories){
 const assignment=assign({subject:doc.title});
 const publisher=host(doc.url);
 const beats=new Set();
 if(categories.includes('transfer')||categories.includes('contract'))beats.add('transfers');
 if(categories.includes('match'))beats.add('wedstrijd');
 if(categories.includes('analysis'))beats.add('tactiek-en-data');
 if(categories.includes('interview'))beats.add('achtergrond-en-interviews');
 if(publisher==='keukenkampioendivisie.nl')beats.add('keuken-kampioen-divisie');
 if(publisher==='eredivisie.nl')beats.add('eredivisie');
 const international=['uefa.com','inter.it','liverpoolfc.com','ussoccer.com','ohleuven.com'].includes(publisher);
 if(international&&/\b(?:nederlander|nederlandse (?:voetballer|aanvaller|verdediger|middenvelder|doelman)|dutch (?:player|forward|defender|midfielder|goalkeeper))\b/i.test(doc.title))beats.add('nederlanders-in-het-buitenland');
 if(international)beats.add('internationaal');
 if(['fcgroningen.nl','az.nl','ajax.nl','psv.nl','feyenoord.com','peczwolle.nl','fctwente.nl','fortunasittard.nl','willem-ii.nl'].includes(publisher))beats.add('regionaal');
 beats.add('onderzoeksjournalistiek');
 const [leadBeat,...supportBeats]=beats;
 return {...assignment,leadBeat,supportBeats};
}
async function researchOfficial(hints,{now,reader,partnerFinder=()=>[],limit=30}={}){
 if(!Number.isFinite(now)||typeof reader!=='function')throw TypeError('Explicit audit clock and reader required');
 const selected=selectResearch(hints,limit);
 const rows=await scanOfficialIndexes(selected.map(x=>({url:x.url})),async item=>{
  let doc;
  try { doc=await reader(item.url); }
  catch (error) {
   return {url:item.url,status:'unavailable',categories:[],reason:String(error.message||error).slice(0,200)};
  }
  if(!doc||canonical(doc.url)!==item.url||typeof doc.title!=='string'||!doc.title.trim()||typeof doc.text!=='string'||doc.text.trim().length<80)return {url:item.url,status:'unreadable',categories:[]};
  const date=explicitDate(doc,item.url,now);
  const categories=classifyHeadline(doc.title);
  return {url:item.url,status:date.status,categories,publishedAt:date.publishedAt??null,doc};
 });
 const results=rows.map((r,i)=>r.status==='fulfilled'?r.value:{url:selected[i].url,status:'unavailable',categories:[]});
 const dated=results.filter(r=>r.status==='current');
 const documents=dated.map(r=>({...r.doc,publishedAt:r.publishedAt}));
 const currentByUrl=new Map(dated.map(r=>[r.url,r]));
 // A syndicated copy is not a second account, even on another domain.
 // Keep text inside this audit; report counts and URLs only.
 const bodyKey=text=>text.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
 const bodies=new Map(dated.map(r=>[r.url,bodyKey(r.doc.text)]));
 const candidates=dated.map((r,index)=>{
  // A proposal is only a lead. Require it to resolve to a page that actually
  // passed this audit's identity, readability and freshness checks.
  const possible=new Map(),own=sourceFamily(r.url);
  const usedBodies=new Set([bodies.get(r.url)]);
  let partnerStatus='no_candidate';
  // The production ranker returns only its top two pages. If both belong
  // to one publisher, try once more in memory without that publisher.
  for(let pass=0;pass<2;pass++){
   const pool=documents.filter(d=>sourceFamily(d.url)!==own&&!possible.has(sourceFamily(d.url))&&
    !usedBodies.has(bodies.get(canonical(d.url))));
   if(!pool.length)break;
   let proposed;
   try{proposed=partnerFinder(documents[index],pool);}
   catch{possible.clear();partnerStatus='partner_lookup_failed';break;}
   if(!Array.isArray(proposed))break;
   let duplicate=false;
   for(const p of proposed){
    const verified=currentByUrl.get(canonical(p?.url));
    if(!verified)continue;
    const family=sourceFamily(verified.url);
    if(family===own)continue;
    if(possible.has(family)||usedBodies.has(bodies.get(verified.url))){duplicate=true;continue;}
    usedBodies.add(bodies.get(verified.url));
    possible.set(family,verified.url);
    if(possible.size===2)break;
   }
   if(!duplicate||possible.size!==1)break;
  }
  if(possible.size)partnerStatus='candidate_only';
  return {assignment:researchAssignment(r.doc,r.categories),url:r.url,sourceDate:r.publishedAt,categories:r.categories,partnerCandidates:[...possible.values()],partnerStatus,evidence:false,publicationAllowed:false};
 });
 const counts={duplicateCurrentTexts:dated.length-new Set(bodies.values()).size,selected:selected.length,readable:results.filter(r=>r.doc).length,classified:results.filter(r=>r.categories.length).length,current:dated.length,withPartnerCandidates:candidates.filter(r=>r.partnerCandidates.length).length,partnerLookupFailures:candidates.filter(r=>r.partnerStatus==='partner_lookup_failed').length};
 const statusCounts={};for(const r of results)statusCounts[r.status]=(statusCounts[r.status]||0)+1;
 // Multi-label totals overlap. A matched publisher is still only a lead.
 const byCategory={};
 const partners=new Map(candidates.map(c=>[c.url,c.partnerStatus]));
 for(const r of results)for(const category of r.categories.length?r.categories:['unclassified']){
  const bucket=byCategory[category]??={selected:0,current:0,withPartnerCandidates:0,lookupFailures:0,withheld:{}};
  bucket.selected++;
  if(r.status!=='current')bucket.withheld[r.status]=(bucket.withheld[r.status]||0)+1;
  else {
   bucket.current++;
   if(partners.get(r.url)==='candidate_only')bucket.withPartnerCandidates++;
   if(partners.get(r.url)==='partner_lookup_failed')bucket.lookupFailures++;
  }
 }
 const reviewLog=results.map(r=>({url:r.url,status:r.status,reason:r.reason||r.status,
  action:r.status==='current'?'assigned_for_fact_check':'withheld_from_assignment'}));
 return {counts,statusCounts,candidates,reviewLog,byCategory};
}
async function supplementResearch(report,{now,officialScanner,limit=30}={}){
 const before=selectResearch(report.results,limit).length;
 if(before>=limit||report.attempts?.some(a=>a.source==='official_indexes'))return {hints:report.results,supplement:null,before,after:before};
 const reserve=await officialScanner({now});
 const hints=[...report.results,...reserve.results];
 return {hints,supplement:{source:reserve.source,status:reserve.status,requests:reserve.requests,counts:reserve.counts,sources:reserve.sources},before,after:selectResearch(hints,limit).length};
}
module.exports={researchAssignment,selectResearch,strictDate,explicitDate,researchOfficial,supplementResearch};
