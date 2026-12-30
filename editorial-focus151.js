'use strict';
// Use only local references in the exact packet given to this writer.
function focus({verifiedFacts=[],articleKind,match}={}){
 const cards=verifiedFacts.map((s,i)=>({id:'F'+(i+1),text:String(s)}));
 const ref=re=>cards.find(c=>re.test(c.text))?.id;
 if(articleKind==='preview')return 'Open met de bewezen inzet of het concrete selectienieuws. Gebruik een vorig duel alleen als duidelijk gedateerd contrast.';
 if(match||['match_report','score_update'].includes(articleKind)){
  const goals=cards.filter(c=>/viel in minuut \d+(?:\+\d+)? een (?:doelpunt|benutte strafschop) van /i.test(c.text));
  const scorers=new Map();
  for(const c of goals){
   const m=c.text.match(/ een (?:doelpunt|benutte strafschop) van ([^,]+), waarna de stand /i);
   if(m&&!/eigen doelpunt|onbekend/i.test(c.text)){
    const name=m[1].trim().toLowerCase();
    scorers.set(name,[...(scorers.get(name)||[]),c.id]);
   }
  }
  const pair=[...scorers.values()].find(ids=>ids.length>1);
  if(pair)return pair.join(', ')+' hebben dezelfde maker. Verbind die treffers binnen het alineaplan. Geef de speler een actieve rol. Geen berekend tijdsverschil of extra tussenstand.';
  if(match?.homeScore===0&&match?.awayScore===0)
   return 'Geef de lezer één bewezen reden om verder te lezen na de 0-0. Gebruik een geregistreerd incident of cijfercontrast. Zonder bewijs niets zeggen over spektakel, kansen of verdediging.';
  return 'Kies het moment dat de uitslag verklaart. Vertel per fase wat veranderde. Laat namen en actieve werkwoorden het tempo bepalen. Vermijd een opsomming van minuten.';
 }
 const staff=ref(/\b(?:head coach|hoofdtrainer|trainersstaf|assistant coach)\b/i);
 const record=ref(/\b(?:recordtransfer|transferrecord|clubrecord|(?:highest|largest|biggest|duurste|hoogste) (?:ever |outgoing |uitgaande )?(?:transfer|sale|verkoop)|record (?:sale|fee|transfer))\b/i);
 const condition=ref(/\b(?:subject to|pending|onder voorbehoud|werkvergunning|work permit|medical examination)\b/i);
 return [staff&&'Schrijf over de benoeming, de betrokken stafleden en de voorwaarden. Laat eerdere uitslagen, winstreeksen, seizoensbalansen, jaarbereiken met streepjes en standen weg. Noteer contracteinde als tot gevolgd door het geverifieerde jaar.',condition&&('Controleer de voorwaarde in '+condition+' en behoud voorbehoud en status in kop en intro.'),
  record&&('Onderzoek het record in '+record+' als invalshoek. Benoem voor wie het geldt. Geef in de tekst één keer de precieze betekenis.'),
  'Begin met wie wat beslist of meldt. Geef daarna een ander onderbouwd detail per alinea. Sluit af met een concreet gevolg of relevante voorgeschiedenis. Schrijf geen lof of verwachtingen namens een club.'].filter(Boolean).join(' ');
}
const media='Zet de precieze nieuwe melding voorop. Scheid wat de oorspronkelijke melder weet van wat nog openstaat. Voeg alleen relevante voorgeschiedenis toe. Herhaal de melding niet als slot.';
function issues({draft={},articleKind,match}={}){
 const findings=new Set();
 const lead=String(draft?.standfirst||'').trim();
 const blocks=[lead,...(Array.isArray(draft?.body)?draft.body:[])].filter(x=>typeof x==='string');
 if((match||['match_report','score_update'].includes(articleKind))&&/^in (?:de )?(?:speelronde\b|[\p{L}\d .-]{1,48}[- ]speelronde\b)/iu.test(lead))
  findings.add('Open met de hoofdrolspeler of het beslissende moment. Verplaats de speelronde uit de opening.');
 for(const block of blocks){
  if(/\b(?:het )?vertrek van [^.!?]{1,70}\bgemist (?:zal |zou |gaat )?worden\b/i.test(block))
   findings.add('De club mist de vertrekkende speler. Geef de reactie actief en met bron weer, of laat de zin weg.');
  if(/\b(?:deze stap|de overgang|de transfer) (?:markeert|betekent|vormt) een (?:belangrijke|grote|nieuwe) (?:ontwikkeling|stap|mijlpaal) in (?:zijn|haar|de) (?:loopbaan|carrière)\b/i.test(block))
   findings.add('Vervang het algemene oordeel over de carrière door een controleerbaar verschil tussen beide clubs.');
  for(const line of block.split(/(?<=[.!?])\s+(?=[A-ZÀ-Þ])/u)){
   if(line.split(/\s+/).length>=30&&(line.match(/\b(?:waarmee|waardoor|waarna|gevolgd door|om vervolgens|terwijl)\b/gi)||[]).length>=2)
    findings.add('Splits de lange keten van gebeurtenissen in actieve zinnen. Behoud de bewezen volgorde.');
   if(/\b(?:opende de score|maakte de openingstreffer)\b[^.!?]{0,135}\b(?:de )?(?:0-1|1-0) op het (?:score)?bord zette\b/i.test(line))
    findings.add('De openingstreffer wordt in één zin dubbel verteld. Noem maker en minuut één keer.');
   if(/\b(?:weinig hoogtepunten|weinig te beleven|nauwelijks kansen)\b/i.test(line)&&/^(?:match_report|score_update)$/.test(articleKind)&&match?.homeScore===0&&match?.awayScore===0)
    findings.add('Vervang het algemene oordeel over de 0-0 door een concreet bewezen moment of cijfer.');
  }
 }
 return [...findings];
}
module.exports={focus,issues,media};

// A replay is only a writing sample. It cannot reach the publication route.
function sampleOrder(jobs){
 const selected=[];
 for(const test of [
  g=>g.matchRecord?.articleKind==='match_report',
  g=>!g.matchRecord&&g.some(d=>/recordtransfer|transfer|signs|overstap/i.test(d.title)),
  g=>g.matchRecord?.articleKind==='score_update'
 ]){
  const found=jobs.find(j=>test(j.group));
  if(found)selected.push(found);
 }
 return [...new Set([...selected,...jobs])];
}
function sameFixture(article,record){
 if(!record)return false;
 if(record.matchId&&article.matchId===record.matchId)return true;
 const a=article.match,b=record.match;
 return Boolean(a?.playedAt&&a.playedAt===b?.playedAt&&a.homeTeam&&a.awayTeam&&
  a.homeTeam===b.homeTeam&&a.awayTeam===b.awayTeam);
}
module.exports.sampleOrder=sampleOrder;
module.exports.sameFixture=sameFixture;

// Compare meanings across paragraphs, including different formulations of one result.
// Keep historical scores and explicitly attributed quotes separate.
function progression({articleKind,draft,match}){
 if(!draft||!Array.isArray(draft.body))return [];
 const lead=String(draft.standfirst||''),body=draft.body.filter(s=>typeof s==='string');
 const findings=[];
 if(['match_report','score_update'].includes(articleKind)&&Number.isInteger(match?.homeScore)&&Number.isInteger(match.awayScore)){
  const score=new RegExp('(?:^|[^0-9])'+match.homeScore+'\\s*[-–:]\\s*'+match.awayScore+'(?![0-9])','u');
  const current=[lead,...body].flatMap(b=>b.split(/(?<=[.!?])\s+/)).filter(s=>!/(?:eerder|vorig|destijds|vorige|onderlinge ontmoeting|heenwedstrijd|“|”)/i.test(s));
  if(current.filter(s=>score.test(s)).length>=3)
   findings.push('De eindstand staat in minstens drie zinnen. Noem de uitslag in de intro. Vertel daarna wie het verschil maakte en wat de stand op de ranglijst is, alleen indien bewezen.');
  if(/\bschot(?:en)? op doel\b/i.test(lead)&&body.some(p=>/\bschot(?:en)? op doel\b/i.test(p)&&/\bbalbezit\b/i.test(p))&&/\bbalbezit\b/i.test(lead))
   findings.push('De intro en de tekst herhalen hetzelfde schot- en balbezitcontrast. Bewaar de cijfers voor de intro. Gebruik in de tekst alleen de bewezen eerdere ontmoeting of de ranglijst.');
  if(current.some(s=>/\bongewijzigd in doelpunten\b|\bde rust viel met een stand\b|\bleverden geen aanwijzingen voor het wedstrijdverloop\b|\bopende de score\b[^.!?]*waardoor [^.!?]*op voorsprong kwam/i.test(s)))
   findings.push('Schrap de omslachtige uitleg van de stand. Maak van de scorer het onderwerp en laat de volgende zin een ander moment beschrijven.');
 }
 if(articleKind==='announcement'){
  const record=/\b(?:recordtransfer|transferrecord|hoogste uitgaande transfer|duurste uitgaande transfer|recordbedrag)\b/i;
  if(record.test(lead)&&body.some(p=>record.test(p)))
   findings.push('Het verkooprecord is al in de intro uitgelegd. Noem in de tekst alleen nieuwe details zoals de looptijd, de onbekende transfersom of een toegeschreven reactie.');
  if(body.some(p=>/\binvesteert (?:hiermee |daarmee )?in de toekomst\b/i.test(p)))
   findings.push('Schrap de algemene formulering over investeren in de toekomst. Kies een concrete uitspraak met bron of laat de zin weg.');
 }
 return findings;
}
module.exports.progression=progression;
