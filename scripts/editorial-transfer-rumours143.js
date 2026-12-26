'use strict';
const {createHash}=require('node:crypto');
// GDELT metadata only. Count coverage, not independent confirmation.
const outlets=['vi.nl','voetbalprimeur.nl','fcupdate.nl','voetbalzone.nl','soccernews.nl'];
const media=outlets.flatMap(domain=>[domain,'www.'+domain].map(hostname=>({
 hostname,family:'unverified-sports-media',metadataAllowed:true,
 approvalRef:'https://gdeltproject.org/about.html#termsofuse — dataset metadata only',
 publisherFetchAllowed:false,articleReuseAllowed:false
})));
const clubs=['PSV','Ajax','Feyenoord','FC Groningen','AZ','FC Twente','FC Utrecht',
 'SC Heerenveen','NEC','Sparta Rotterdam','PEC Zwolle','Go Ahead Eagles','Heracles Almelo',
 'Fortuna Sittard','Excelsior','FC Volendam','NAC Breda','Telstar','Real Madrid','Barcelona',
 'Manchester City','Manchester United','Liverpool','Arsenal','Chelsea','Bayern München',
 'Borussia Dortmund','AC Milan','Inter Milan','Napoli','Juventus','Tottenham Hotspur','PSG'];
const normalize=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim();
const name="\\p{Lu}[\\p{L}’'-]+(?: (?:van|de|der|den|ten|ter|da|di|el|\\p{Lu}[\\p{L}’'-]+)){0,5}";
const direct=new RegExp('^('+name+') (?:in gesprek met|in onderhandeling met|vliegt naar|reist af naar|mogelijk naar|op weg naar|in beeld bij|gelinkt aan|in de belangstelling van|op de radar van|staat op de radar van|zou naar|lijkt op weg naar|op het lijstje van|linked with) ('+clubs.join('|')+')(?: gaan| te gaan)?$','u');
const reverse=new RegExp('^('+clubs.join('|')+') (?:onderhandelt met|praat met|wil|volgt|denkt aan|heeft interesse in|toont interesse in|heeft belangstelling voor|richt pijlen op|lonkt naar|interested in) ('+name+')(?: halen| aantrekken| huren| vastleggen)?$','u');
function extract(title) {
 if(typeof title!=='string'||title.length>300)return null;
 const clean=title.normalize('NFC').replace(/\s+/g,' ').trim();
 if(/\b(?:interview|exclusief|persconferentie|zegt|vertelt|vertelde|aldus|reageert|liveblog|column|opinie)\b/i.test(clean))return null;
 const deny=/\b(?:ontkent|ontkennen|ontkend|geen|niet|onzin|onwaar|uitgesloten|weerlegt|afgeketst)\b/i.test(clean);
 const credited=/\b(?:volgens|meldt|schrijft|via|bron)\b/i.test(clean)||(/^[^:]+:/.test(clean)&&!/^transfergerucht:/i.test(clean));
 let line=clean.replace(/^[^:]{1,40}:\s*/,'').replace(/^[‘’“”'"]+|[‘’“”'".!?]+$/g,'').trim();
 if(deny)line=line.replace(/ (?:heeft )?geen interesse in /i,' heeft interesse in ').replace(/ niet naar /i,' mogelijk naar ').replace(/ wil niet /i,' wil ').replace(/ontkent interesse in /i,'heeft interesse in ');
 const a=direct.exec(line),b=reverse.exec(line);
 if(!a&&!b)return null;
 const club=a?a[2]:b[1],player=a?a[1]:b[2];
 if(clubs.includes(player)||/^(?:Een|De|Het|Nieuwe|Speler|Trainer|Coach|Aanvaller|Verdediger|Middenvelder|Doelman|Sterspeler|Transfer|Transfernieuws|Nederlander|Oranje|Nieuws|Talent)$/i.test(player))return null;
 const subject=/vliegt naar|reist af naar/.test(line)?'vertrek':
  /in gesprek met|in onderhandeling met|onderhandelt met|praat met/.test(line)?'gesprekken':
  /volgt|interesse|radar|in beeld/.test(line)?'radar':'mysterie';
 return {club,player,deny,credited,subject,digest:createHash('sha256').update(normalize(line)).digest('hex')};
}

function summarize(rows,now){
 if(!Number.isFinite(now))throw TypeError('Explicit discovery clock required');
 const groups=new Map(),seen=new Set();
 for(const row of rows){
  const hint=row.rumour;
  if(!hint)continue;
  const u=new URL(row.url),domain=u.hostname.replace(/^www\./,'');
  if(!outlets.includes(domain)||u.protocol!=='https:'||seen.has(u.href))continue;
  seen.add(u.href);
  const key=normalize(hint.player)+'|'+hint.club;
  if(!groups.has(key))groups.set(key,{player:hint.player,club:hint.club,sources:[],headlines:new Set(),domains:new Set(),disputed:false});
  const group=groups.get(key);
  const age=now-Date.parse(row.indexedAt);
  const counted=age>=0&&age<=86400000&&!hint.credited&&!hint.deny&&!group.headlines.has(hint.digest)&&!group.domains.has(domain);
  if(counted){group.headlines.add(hint.digest);group.domains.add(domain);}
  if(hint.deny)group.disputed=true;
  group.sources.push({domain,subject:hint.subject,url:row.url,indexedAt:row.indexedAt??null,counted,denial:hint.deny,attributed:hint.credited});
 }
 return [...groups.values()].map(({player,club,sources,domains,disputed})=>{
  const widespread=domains.size>=3&&!disputed;
  return {player,club,sources,distinctMedia:domains.size,
   status:disputed?'tegenbericht':widespread?'veelbesproken':'nader_onderzoek',
   ...(widespread?{label:'Transfergerucht',draft:{
    headline:'Transfergerucht: '+player+' in verband gebracht met '+club,
    intro:'Meerdere sportmedia noemen '+club+' als mogelijke bestemming voor '+player+'. Een overstap is daarmee niet bevestigd.',
    sourceLinks:sources.filter(s=>s.counted).map(s=>s.url)
   }}:{}),
   transferStatus:'rumour',independenceVerified:false,evidence:false,publicationAllowed:false};
 }).sort((a,b)=>b.distinctMedia-a.distinctMedia).map(item=>{
  const cover=require('./editorial-rumour-art143').suggestCover(item);
  if(cover)item.draft.cover=cover;
  return item;
 });
}
module.exports={extract,summarize,media};
