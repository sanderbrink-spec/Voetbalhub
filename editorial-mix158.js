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
 return facts.length>=4 && /\b(?:contract\w*|verleng\w*|benoemd|aanstelling|aangesteld|selectie|opgeroepen|huur\w*|appointed|signed|extension|loan|squad)\b/i.test(text)
  && !/\b(?:blessure\w*|ziek\w*|overleden|strafzaak|schorsing|gerucht\w*|injury|suspension)\b/i.test(text);
}
const brief='Schrijf een opiniestuk over dit besluit. Begin de kop exact met “Opinie | ” binnen de woordlimiet. Open met het controleerbare nieuws en schrijf de feiten en bronvermelding vóór het oordeel. Begin uitsluitend de laatste alinea met “Oordeel |” en neem daarin als auteur een duidelijk standpunt in. Weeg twee concrete bewezen details tegen elkaar af. Leg uit welke afweging zwaarder weegt en waarom. Geen voorspelling, verzonnen motief of nieuwe feitelijke claim. Bij onvoldoende basis schrijf je een gewoon nieuwsbericht zonder beide labels.';
const review=' Beoordeel de slotafweging als persoonlijke mening. Keur alleen goed als het standpunt helder is, de schrijver een serieus tegenargument weegt en beide kanten rechtstreeks steunen op verschillende gecontroleerde feiten. Wijs verzonnen argumenten, gevolgen of motieven af. Controleer alle feitelijke claims ook in het oordeel. Geef uitsluitend bij een geslaagde afweging ook opinionSupported:true in het JSON-object.';
function format(draft){
 const headline=/^Opinie\s*\|\s*\S/i.test(draft.headline);
 const closing=/^Oordeel\s*\|\s*\S/i.test(draft.body.at(-1));
 if(headline&&closing&&draft.body.length>=2&&!draft.body.slice(0,-1).some(p=>/^Oordeel\s*\|\s*\S/i.test(p)))return 'Opinie';
 return headline||closing||/^Opinie\b/i.test(draft.headline)?'invalid':null;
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
