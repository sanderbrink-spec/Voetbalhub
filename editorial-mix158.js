'use strict';
// Stable order inside each lane. Preserve urgent previews and approved work.
function balance(plan) {
 const entries=plan.runnable.map((item,i)=>({item,d:plan.decisions[i]}));
 const news=entries.filter(({item,d})=>d?.route==='news' && d.ageHours!==null && d.ageHours<=24 &&
  !item.group.officialFinalCandidate && !item.group.officialReactionCandidate && !d.checkpoint);
 const rest=entries.filter(e=>!news.includes(e));
 const out=[];
 for(const slot of [0,2,4,6]){
  if(!news.length)break;
  while(rest.length&&(out.length<slot||rest[0].d?.checkpoint||rest[0].d?.reason==='imminent_verified_preview'))out.push(rest.shift());
  out.push(news.shift());
 }
 const remaining=new Set([...news,...rest]);
 out.push(...entries.filter(e=>remaining.has(e)));
 return {runnable:out.map(e=>e.item),decisions:out.slice(0,20).map(e=>e.d)};
}
function due(articles,now){
 return !articles.some(a=>a.category==='Opinie'&&Date.parse(a.publishedAt)>now-4*3600000);
}
function suitable(facts){
 const text=facts.join(' ');
 return facts.length>=4 && /\b(?:contract\w*|verleng\w*|benoemd|aanstelling|aangesteld|selectie|opgeroepen|huur\w*|appointed|signed|extension|loan|squad|oeuvre award)\b/i.test(text)
  && !/\b(?:blessure\w*|ziek\w*|overleden|strafzaak|schorsing|gerucht\w*|injury|suspension)\b/i.test(text);
}
const brief='Schrijf een opiniestuk over dit besluit. Begin de kop exact met “Opinie | ” binnen de woordlimiet. Open met het controleerbare nieuws en schrijf de feiten en bronvermelding vóór het oordeel. Begin uitsluitend de laatste alinea met “Oordeel |” en neem daarin als auteur een duidelijk standpunt in. Weeg twee concrete bewezen details tegen elkaar af. Leg uit welke afweging zwaarder weegt en waarom. Geen voorspelling, verzonnen motief of nieuwe feitelijke claim. Bij onvoldoende basis schrijf je een gewoon nieuwsbericht zonder beide labels.';
const review=' Beoordeel de slotafweging als persoonlijke mening. Keur alleen goed als het standpunt helder is, de schrijver een serieus tegenargument weegt en beide kanten rechtstreeks steunen op verschillende gecontroleerde feiten. Wijs verzonnen argumenten, gevolgen of motieven af. Controleer alle feitelijke claims ook in het oordeel. Geef uitsluitend bij een geslaagde afweging ook opinionSupported:true in het JSON-object.';
function format(draft){
 const markers=text=>String(text||'').match(/\b(?:Opinie|Oordeel)\s*\|/gi)||[];
 const body=Array.isArray(draft.body)?draft.body:[];
 const count=[draft.headline,draft.standfirst,draft.intro,...body]
  .reduce((n,text)=>n+markers(text).length,0);
 if(!count)return /^Opinie\b/i.test(draft.headline)?'invalid':null;
 return count===2&&body.length>=2&&/^Opinie\s*\|\s*\S/i.test(draft.headline)&&
  /^Oordeel\s*\|\s*\S/i.test(body.at(-1))?'Opinie':'invalid';

}
module.exports={balance,due,suitable,brief,review,format};

// A headline can nominate a story. First-party authority also needs a
// corresponding decision in the lead on a canonical publisher URL.
function decision(domain,publisher,title,lead){
 if(/\b(?:zou|mogelijk|kan worden|kandidaat|gerucht|verwacht|onderhandelt|genomineerd|jeugd|academy)\b/.test(title+' '+lead))return '';
 if(domain==='eredivisie.nl'&&/\beredivisie (?:oeuvre )?award\b/.test(title)&&
    /\b(?:onderscheiden|uitgereikt|ontvangt|toegekend|bekroond|winnaar)\b/.test(lead)&&/\beredivisie (?:oeuvre )?award\b/.test(lead))return 'association_decision';
 if(!publisher||!lead.includes(publisher)||!title.includes(publisher))return '';
 const role=title.match(/\bnieuwe (keeperstrainer|assistent trainer|technisch directeur|sportief directeur)\b/)?.[1];
 if(role&&lead.includes(role)&&/\b(?:aangesteld|benoemd|wordt|is de nieuwe|heeft zich verbonden|getekend|treedt in dienst)\b/.test(lead))return 'club_decision';
 return '';
}
module.exports.decision=decision;

// Selection by index only. No generated name, number, quote or paraphrase
// enters the primary evidence packet. Regular validation runs on the packet.
function sentences(doc){
 const body=doc.title&&doc.text.startsWith(doc.title)?doc.text.slice(doc.title.length).trim():doc.text;
 return [...new Set(body.split(/(?<=[.!?])\s+/u).map(s=>s.trim())
  .filter(s=>s.length>=25&&s.length<=480&&s.endsWith('.')&&!/https?:\/\//i.test(s)))].slice(0,20);
}
function select(doc,authority,rows,pick){
 const ids=pick?.sentenceIds;
 if(pick?.skip||!Array.isArray(ids)||!ids.length||ids.length>8||new Set(ids).size!==ids.length||
   !ids.every(n=>Number.isInteger(n)&&n>=0&&n<rows.length&&doc.text.includes(rows[n])))return null;
 return {kind:'announcement',topic:doc.title,category:'Nieuws',primaryAuthority:authority,
  eventDate:'',teams:[],sharedEventEvidence:[],facts:ids.map(n=>({text:rows[n],evidence:[{source:0,quote:rows[n]}]}))};
}
module.exports.sentences=sentences;
module.exports.select=select;

// A transfer signal is a search key only. It never supplies a fact, a URL,
// a second publisher, a confirmation or a publication date to the writer.
const words159=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function transferTips(signals,now){
 const found=new Map();
 for(const s of signals){
  const at=Date.parse(s.date);
  const player=words159(s.player);
  if(!(at<=now&&now-at<=48*36e5)||player.length<5||!player.includes(' ')||found.has(player))continue;
  const clubs=[s.from,s.to].filter(c=>c&&!/^(?:TBC|unknown|n\/a)$/i.test(c));
  if(!clubs.length)continue;
  found.set(player,{title:[s.player,...clubs].join(' '),player,publishedAt:new Date(at).toISOString()});
 }
 return [...found.values()].slice(0,100);
}
function extraResearch(index,seen,first,tips,now,canonical,owner){
 const skip=new Set([...seen,...first]),hits=[];
 for(const raw of index){
  const url=canonical(raw);
  if(!url||skip.has(url))continue;
  skip.add(url);
  const slug=' '+words159(new URL(url).pathname.split('/').filter(Boolean).at(-1))+' ';
  if(/\b(?:academy|jeugd|tickets|kaartverkoop|highlights|samenvatting|women|vrouwen|liveblog|o1[0-9])\b/.test(slug))continue;
  const player=tips.some(t=>slug.includes(' '+t.player+' '));
  if(gallery(slug))continue;
  if(player||/\b(?:verlengt|verlenging|tekent|contract\w*|aangesteld|benoemd|vertrekt|aangetrokken|vastgelegd|verhuurd|gehuurd|versterkt zich|nieuw contract|neemt afscheid|keeperstrainer|huur\w*|opgeroepen|selectie|nieuwe trainer|signs|appointment|appointed|extension|joins|completes signing|loan move|new contract|on loan|new deal)\b/.test(slug))
   hits.push({url,player});
 }
 const offset=Math.floor(now/900000)%Math.max(1,hits.length);
 const ranked=hits.slice(offset).concat(hits.slice(0,offset)).sort((a,b)=>Number(b.player)-Number(a.player));
 const counts=new Map();
 for(const url of first)counts.set(owner(url),(counts.get(owner(url))||0)+1);
 // Within each priority, check an uncovered publisher before taking
 // a second or third link from one site. Keep the existing request budget.
 const candidates=[];
 for(const {url,player} of ranked){
  const key=owner(url),n=counts.get(key)||0;
  if(n>=3)continue;
  counts.set(key,n+1);
  candidates.push({url,player,n});
 }
 return candidates.sort((a,b)=>Number(b.player)-Number(a.player)||a.n-b.n)
  .slice(0,8).map(hit=>hit.url);
}
Object.assign(module.exports,{transferTips,extraResearch});

function gallery(title){
 return /\b(?:best (?:images|pictures|photos)|photo gallery|in pictures|fotoverslag|fotoserie|jaar in beeld|fotoalbum|in beeld|through the lens)\b/.test(words159(title));
}
// Research briefs use the live official pages only. They are never a
// substitute for the source checks or a credential for publication.
function research(groups,assign){
 const briefs=[],seen=new Set();
 for(const group of groups){
  if(!group.length||group.matchRecord||group.officialFinalCandidate||group.clubPreview||group.internationalPreview||gallery(group[0].title))continue;
  const key=group.map(d=>d.url).sort().join('|');
  if(seen.has(key))continue;
  seen.add(key);
  const rows=group.map(doc=>sentences({...doc,text:doc.text||''}));
  const lead=rows[0].slice(0,5);
  if(!lead.length)continue;
  const writer=assign({articleKind:'announcement',verifiedFacts:lead});
  const checks=rows.map(list=>({
   sentences:list.length,
   dates:list.filter(s=>/\b(?:20\d\d|januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december)\b/i.test(s)).length,
   conditions:list.filter(s=>/\b(?:mits|indien|onder voorbehoud|tenzij|subject to|pending|unless)\b/i.test(s)).length
  }));
  briefs.push({writer,source:group[0].url,checks,opinionCandidate:suitable(lead)});
 }
 return briefs;
}
Object.assign(module.exports,{gallery,research});
