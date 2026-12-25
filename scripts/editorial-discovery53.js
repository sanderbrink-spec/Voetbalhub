'use strict';

const GDELT = 'https://api.gdeltproject.org/api/v2/doc/doc';

function articleUrl(value, indexes) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const domain = url.hostname.replace(/^www\./, '');
    const index = indexes.find(entry =>
      new URL(entry.url).hostname.replace(/^www\./, '') === domain &&
      new RegExp(entry.articlePath).test(url.pathname));
    if (!index) return null;
    // Reconstruct links using the configured origin. Discard tracking and fragments.
    return new URL(url.pathname, index.url).href;
  } catch {
    return null;
  }
}

function officialSourceAuthority(canonicalUrl) {
  if (!canonicalUrl) return '';
  const url = new URL(canonicalUrl);
  const domain = url.hostname.replace(/^www\./, '');
  // UEFA is competent to confirm its own men's Nations League qualification
  // status and competition decisions. Match previews, pundit commentary,
  // photographs and unrelated UEFA stories are NOT granted single-source status.
  if (domain === 'uefa.com') {
    const previouslyConfirmed = /^\/uefanationsleague\/news\/02[a-z0-9-]+--[^/]*(?:who-is-through|quarter-final-qualification|state-of-play|qualification-promotion|promotion-relegation|knockout-stage-draw)[^/]*\/?$/.test(url.pathname);
    // These exact article families report decisions by the competition organiser.
    // A preview, interpretation or similarly named analysis is not a decision.
    const decision = /^\/uefanationsleague\/news\/02[a-z0-9-]+--(?:20\d{2}-\d{2}-)?(?:uefa-)?(?:nations-league-)?(?:knockout-stage-and-play-off-draw|quarter-finals-last-eight-confirmed)\/?$/.test(url.pathname);
    return previouslyConfirmed || decision ? 'association_decision' : 'club_decision';
  }
  return ['keukenkampioendivisie.nl', 'eredivisie.nl', 'knvb.nl', 'eurojackpotknvbbeker.nl', 'onsoranje.nl', 'ussoccer.com'].includes(domain)
    ? 'association_decision' : 'club_decision';
}

async function discoverGdelt(indexes, fetcher, readBody) {
  const domains = [...new Set(indexes.map(entry => new URL(entry.url).hostname.replace(/^www\./, '')))];
  if (!domains.length) return [];
  const url = new URL(GDELT);
  url.search = new URLSearchParams({
    query: '(' + domains.map(domain => 'domain:' + domain).join(' OR ') + ')',
    mode: 'artlist',
    format: 'json',
    timespan: '72h',
    maxrecords: '25',
    sort: 'datedesc'
  });
  const response = await fetcher(url.href, {
    redirect: 'error',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw Error('GDELT HTTP ' + response.status);
  }
  const data = JSON.parse(await readBody(response));
  if (!Array.isArray(data.articles)) throw Error('Onverwacht GDELT-antwoord.');
  // Only links are used. Headlines, imagery and indexing dates never enter evidence.
  return [...new Set(data.articles.slice(0, 25).map(article => articleUrl(article?.url, indexes)).filter(Boolean))].slice(0, 8);
}


// Bounded search for independent official sources about a specific unpaired
// lead. Search results are URLs only, never proof; the existing independent
// partner selection, literal quote extraction and publication gates still run.
function researchTerms(title){
 const stop=new Set('voor tegen naar over deze dit een het zijn wordt worden door heeft hebben met van bij aan als ook meer nieuws nieuwe club clubs wedstrijd wedstrijden duel duels voetbal seizoen laatste the and with from this that news team teams match matches season league champions conference europese eredivisie europa league speelt grote eerste tweede volgende vandaag vanavond morgen'.split(' '));
 return [...new Set(String(title||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(/[a-z0-9]{3,24}/g)||[])].filter(w=>!stop.has(w)).slice(0,4);
}
async function discoverCorroboration(doc,indexes,fetcher,readBody){
 let searchError;
 try{
  const found=await queryCorroboration(doc,indexes,fetcher,readBody);
  if(found.length)return found;
 }catch(error){searchError=error;}
 // A successful general scan does not guarantee that targeted searches work.
 // Fall back to the existing independently validated publisher links.
 const links=await linkedOfficialArticles(doc,indexes,fetcher,readBody);
 if(searchError&&!links.length)throw searchError;
 return links;
}

async function queryCorroboration(doc,indexes,fetcher,readBody){
 const terms=researchTerms(doc?.title);
 if(terms.length<2)return [];
 const origin=new URL(doc.url).hostname.replace(/^www\./,'');
 const domains=[...new Set(indexes.map(entry=>new URL(entry.url).hostname.replace(/^www\./,'')))].filter(d=>d!==origin);
 if(!domains.length)return [];
 const url=new URL(GDELT);
 // Use at most three headline anchors; all returned pages are independently
 // checked again. Never send article text, private data, or arbitrary URLs.
 url.search=new URLSearchParams({query:terms.slice(0,3).join(' ')+' ('+domains.map(d=>'domain:'+d).join(' OR ')+')',mode:'artlist',format:'json',timespan:'72h',maxrecords:'12',sort:'datedesc'});
 const response=await fetcher(url.href,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
 if(!response.ok){await response.body?.cancel();throw Error('GDELT gericht onderzoek HTTP '+response.status);}
 const data=JSON.parse(await readBody(response));
 if(!Array.isArray(data.articles))throw Error('Ongeldig gericht GDELT-antwoord.');
 return [...new Set(data.articles.slice(0,12).map(a=>articleUrl(a?.url,indexes)).filter(u=>u&&new URL(u).hostname.replace(/^www\./,'')!==origin))].slice(0,4);
}


// An official men's first-team club controls its own travelling squad and
// availability announcements. Not a predicted XI, transfer, or independent
// medical finding. Require the club identity AND explicit confirmation in
// the body, not a headline alone. Literal fact and review checks still apply.
function confirmedClubSquad(doc){
 let u;try{u=new URL(doc?.url);}catch{return false;}
 if(u.protocol!=='https:'||u.username||u.password||u.port)return false;
 const clubs={'fctwente.nl':'FC Twente','psv.nl':'PSV','ajax.nl':'Ajax','english.ajax.nl':'Ajax','az.nl':'AZ','feyenoord.com':'Feyenoord','fcgroningen.nl':'FC Groningen','liverpoolfc.com':'Liverpool'};
 const club=clubs[u.hostname.replace(/^www\./,'')];
 const title=String(doc.title||''),text=String(doc.text||'');
 if(!club||!/(?:\bselectie\b|\b(?:travelling|traveling|confirmed) squad\b)/i.test(title)||
  /\b(?:gerucht|verwacht(?:e)?|mogelijk(?:e)?|vermoedelijke|predicted|expected|rumou?r|women|vrouwen|academy|onder \d+|jong ajax|jong psv|u[12]\d)\b/i.test(title))return false;
 const c=club; // club names come only from the fixed dictionary above.
 const confirmation=new RegExp('(?:^|\\b)'+c+'(?: FC)?\\s+(?:is met de volgende selectie afgereisd|reist met de volgende selectie af|heeft de volgende selectie bekendgemaakt|heeft zijn selectie bekendgemaakt|have named (?:their|a|the) (?:travelling |traveling )?squad|has named (?:its|a|the) (?:travelling |traveling )?squad)\\s*[:.]','i');
 return confirmation.test(text);
}

// When GDELT is down, use previously fetched official index pages as a
// bounded discovery reserve. Slug overlap is a lead, never evidence.
function indexCorroborationCandidates(doc,indexes,reserve,alreadySeen=new Set()){
 const family=value=>{
  const h=new URL(value).hostname.replace(/^www\./,'');
  return ['knvb.nl','eurojackpotknvbbeker.nl','onsoranje.nl'].includes(h)?'knvb.nl':h.replace(/^english\.ajax\.nl$/,'ajax.nl');
 };
 let origin;try{origin=family(doc.url);}catch{return [];}
 const terms=researchTerms(doc.title).filter(t=>!/^\d+$/.test(t));
 if(terms.length<2)return [];
 const ranked=new Map();
 for(const value of reserve||[]){
  const url=articleUrl(value,indexes);
  if(!url||alreadySeen.has(url)||family(url)===origin||ranked.has(url))continue;
  const slug=new URL(url).pathname.split('/').filter(Boolean).at(-1)||'';
  const words=new Set(slug.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const score=terms.filter(t=>words.has(t)).length;
  if(score>=2)ranked.set(url,score);
 }
 return [...ranked].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,4).map(([url])=>url);
}

// An outbound link is a lead only. The normal loader checks the publisher,
 // freshness and literal evidence after following it.
async function linkedOfficialArticles(doc,indexes,fetcher,readBody){
 let html=doc.html;
 if(!html&&doc.discoveryOnly){
  const url=new URL(doc.url);
  if(url.protocol!=='https:'||url.username||url.password||url.port||
     !['www.vi.nl','www.voetbalprimeur.nl','nos.nl'].includes(url.hostname))return [];
  const response=await fetcher(url.href,{redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok){await response.body?.cancel();throw Error('Scoutbron HTTP '+response.status);}
  html=await readBody(response);
 }
 const sourceHost=new URL(doc.url).hostname.replace(/^www\./,'');
 const urls=new Set();
 for(const match of String(html||'').matchAll(/<a\b[^>]*\bhref=["'](https:\/\/[^"'<>]+)["']/gi)){
  const url=articleUrl(match[1],indexes);
  if(url&&new URL(url).hostname.replace(/^www\./,'')!==sourceHost)urls.add(url);
  if(urls.size===4)break;
 }
 return [...urls];
}

// Preserve index order and isolate failed sources. Four independent origins may
// be scanned concurrently; never issue simultaneous index requests to one host.
async function scanOfficialIndexes(indexes, readIndex) {
 const groups=new Map(), results=new Array(indexes.length);
 for(const [i,index] of indexes.entries()){
  const host=new URL(index.url).hostname.replace(/^www\./,'');
  if(!groups.has(host))groups.set(host,[]);
  groups.get(host).push({i,index});
 }
 const work=[...groups.values()];
 let next=0;
 async function worker(){
  while(next<work.length){
   const group=work[next++];
   for(const {i,index} of group){
    try{results[i]={status:'fulfilled',value:await readIndex(index)};}
    catch(reason){results[i]={status:'rejected',reason};}
   }
  }
 }
 await Promise.all(Array.from({length:Math.min(4,work.length)},worker));
 return results;
}

// Research-slot triage only; never grant source authority or publication approval.
// Keep the result exclusion identical to the normal discovery gate.
// An organiser's aggregate can enter corroboration, never single-source approval.
function leagueSeasonStatistics(doc){
 if(!/^https:\/\/(?:www\.)?eredivisie\.nl\/nieuws\/[a-z0-9-]+\/?$/i.test(doc?.url||''))return false;
 const title=String(doc.title||''),lead=String(doc.text||'').slice(0,2000);
 if(!/\beredivisie\b/i.test(title)||!/\b(?:kerstrapport|seizoenshelft|seizoensoverzicht|seizoenscijfers)\b/i.test(title))return false;
 if(/\b(?:wedstrijdverslag|uitslag|eindstand|derby|tegen|scoort|gelijkspel|vrouwen|jeugd)\b|\d\s*[-–:]\s*\d/i.test(title))return false;
 return /\b(?:seizoenshelft|speelrondes)\b/i.test(lead)&&
  /\b(?:gemiddeld\s+\d+[,.]\d+\s+doelpunten per wedstrijd|doelpuntengemiddelde)\b/i.test(lead);
}
function unsupportedNewsResult(title,scoring=false,doc){
 if(scoring)return false;
 const text=String(title||'');
 if(/\b(?:uitgeschakeld|nederlaag|overwinning|zege|verslaat|wint|won|nabeschouwing|samenvatting|highlights|liveblog|in beeld|komt tekort)\b/i.test(text))return true;
 return /\bdoelpunten\b/i.test(text)&&!(doc?.title===title&&leagueSeasonStatistics(doc));
}
function corroborationPriority(doc,{scoring=false}={}){
 const title=String(doc?.title||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(!title||unsupportedNewsResult(doc.title,scoring,doc)||
    /\b(?:luister naar|ajax radio|wedstrijd op de radio|top 10 goals|top 10 doelpunten|programma .*academie|toen .* bijna)\b/.test(title))return -1;
 if(/\b(?:schikkingsvoorstel|tuchtvoorstel|schorsing|ontslag|hoofdtrainer|trainerswissel|contractverlenging|blessure|geblesseerd|selectie|opstelling|kwalificatie|loting|transfer|appointed|travelling squad|confirmed line.up)\b/.test(title))return 2;
 return 0;
}
function mergeResearchLinks(primary,reserve,indexes,seen=new Set(),limit=4){
 return [...new Set([...primary,...reserve].map(value=>articleUrl(value,indexes)).filter(url=>url&&!seen.has(url)))].slice(0,limit);
}

module.exports = { unsupportedNewsResult, corroborationPriority, mergeResearchLinks, articleUrl, officialSourceAuthority, discoverGdelt, researchTerms, discoverCorroboration, linkedOfficialArticles, indexCorroborationCandidates, confirmedClubSquad, scanOfficialIndexes };
