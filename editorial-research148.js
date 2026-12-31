'use strict';
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const themes=[/\b(?:hoofdtrainer|trainer|head coach|manager|coach|appoints|appointed)\b/,/\b(?:transfer|tekent|versterkt|aangetrokken|signs|signed|huurt|verhuurt|overstap|vertrekt|verlaat|joins|leaves|loan|overgang)\b/,/\b(?:contract|verlengt|verlenging|verlengt zijn|contractverlenging|extends)\b/,/\b(?:blessure|geblesseerd|injury|injured|uitgeschakeld)\b/,/\b(?:schorsing|geschorst|suspended|suspension)\b/];
function names(doc){
 return [...String(doc.title||'').matchAll(/\b\p{Lu}[\p{Ll}’'-]{2,}(?: (?:van|de|den|der|ten|ter)){0,2} \p{Lu}[\p{Ll}’'-]{2,}/gu)].map(m=>norm(m[0])).filter(n=>!/\b(?:ajax|psv|telstar|nec|feyenoord|utrecht|groningen|manchester|city|united|premier|league|nieuw|nieuwe|oranje|jong|trainer|nederlands|voetbal|sport|champions|hull|hotspur|willem|eindhoven|twente|beker)\b/.test(n));
}
function related(a,b){
 const lead=d=>' '+norm(d.title+' '+(d.text||'').slice(0,420))+' ';
 const x=lead(a),y=lead(b);
 return themes.some(t=>t.test(x)&&t.test(y))&&[...names(a),...names(b)].some(name=>x.includes(' '+name+' ')&&y.includes(' '+name+' '));
}
// Publisher feeds only steer selection. No RSS passage is evidence or writer input.
function tips(doc,leads,now){
 return new Set(leads.filter(l=>l&&['nos','vi','vp','vz','bbc','nu','guardian','sky'].includes(l.publisher)&&now>=Date.parse(l.publishedAt)&&
  now-Date.parse(l.publishedAt)<36*36e5&&related(doc,{title:l.title})).map(l=>l.publisher)).size;
}
function partners(doc,docs,existing,owner){
 const seen=new Set([owner(doc.url)]);
 return [...existing,...docs.filter(d=>owner(d.url)!==owner(doc.url)&&related(doc,d))]
  .filter(d=>{const key=owner(d.url);if(seen.has(key))return false;seen.add(key);return true;}).slice(0,2);
}
function brief(record,facts){
 if(!record)return 'Open met het concrete nieuws en voor wie dit iets verandert. Laat elke volgende alinea een nieuw controleerbaar detail toevoegen, zoals ingangsdatum, voorganger of contractduur. Combineer aanvullende feiten uit de bronnen in eigen woorden. Geen verzonnen motieven of citaten.';
 const guide='Kies het beslissende moment en één verrassend feit dat het resultaat verklaart of relativeert. Gebruik korte actieve zinnen. Noem de beslissende minuut één keer. Verzin geen kopbal, sfeer, druk, kansen of gevolgen voor de ranglijst. Schoten en schoten op doel zijn verschillende tellingen.';
 const m=record.match;
 const pair=facts.map(f=>f.match(/^Sportmonks registreerde voor (.+) (\d+) en voor (.+) (\d+) bij schoten\.$/)).find(r=>r&&r[1]===m?.homeTeam&&r[3]===m?.awayTeam);
 if(pair&&(m.homeScore-m.awayScore)*(Number(pair[2])-Number(pair[4]))<0)return guide+' De verliezer schoot vaker. Gebruik dit contrast alleen als de schotcijfers in het schrijfpakket staan. Trek geen conclusie over de kwaliteit van de kansen.';
 return guide;
}
module.exports={names,related,tips,partners,brief};
