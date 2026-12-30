'use strict';
const factRegister=require('./editorial-fact-register142');

// Instructions are grounded only in the already validated match evidence.
// A prompt never replaces fact auditing or the independent publication review.
function isRichMatch(record = {}) {
 return record.articleKind === 'match_report' &&
  (Boolean(record.matchEvidence) ||
   (Array.isArray(record.verifiedFacts) && record.verifiedFacts.length >= 5));
}
function allowedNumbers(facts = []) {
 return [...new Set(facts.flatMap(f => String(f).match(/\d+(?:[.,]\d+)?/g) || []))];
}
function allowedScores(facts = []) {
 return [...new Set(facts.flatMap(f => [...String(f).matchAll(/(?<![\d-])\b(\d{1,2})\s*[-–]\s*(\d{1,2})\b(?![-–]\d)/g)]
  .map(m => Number(m[1])+'-'+Number(m[2]))))];
}
// Give the language model a finite evidence allocation, not vague demands
// for 'more detail'. Fact IDs refer only to original verifiedFacts.
// Limit the writer's allocation, not the underlying verified evidence or audit.
function selectContextCards(cards) {
 const stats=cards.filter(x=>/^Sportmonks registreerde voor /.test(x.text));
 const rank=x=>/\bbij schoten\.$/.test(x.text)?0:/\bbij schoten op doel\.$/.test(x.text)?1:2;
 const selected=new Set([...stats].sort((a,b)=>rank(a)-rank(b)).slice(0,2).map(x=>x.id));
 return cards.filter(x=>!/^Sportmonks registreerde voor /.test(x.text)||selected.has(x.id));
}
function paragraphPlan(record = {}, {rich=isRichMatch(record)}={}) {
 const facts=Array.isArray(record.verifiedFacts)?record.verifiedFacts:[];
 const ids=facts.map((text,index)=>({id:'F'+(index+1),text:String(text)}));
 const event=ids.flatMap(fact=>{
  const moment=/\bminuut\s+(\d{1,3})(?:\+(\d{1,2}))?\b/.exec(fact.text);
  const registered=/^Volgens (?:de Sportmonks-wedstrijdregistratie|het officiële wedstrijdverslag)/.test(fact.text);
  return registered && moment ? [{...fact, order:Number(moment[1])*100+Number(moment[2]||0)}] : [];
 }).sort((a,b)=>a.order-b.order);
 const eventIds=new Set(event.map(fact=>fact.id));
 const context=selectContextCards(ids.filter(x=>!eventIds.has(x.id)&&x.id!=='F1'));
 if(!rich){
  const additional=selectContextCards(ids.filter(x=>x.id!=='F1'));
  const statistics=additional.filter(x=>/^Sportmonks registreerde voor /.test(x.text));
  const statIds=new Set(statistics.map(x=>x.id));
  const narrative=additional.filter(x=>!statIds.has(x.id));
  const body=[{section:1,factIds:[...narrative,...statistics.slice(0,1)].map(x=>x.id)}];
  return {format:'compact',lead:['F1'],body,events:event.length};
 }
 // A verified halftime boundary takes priority over a numerical split.
 // 45+3 belongs before the break; minute 46 onwards belongs after it.
 // Do not send minute 56 into the first-half paragraph just because there
 // are three second-half goals and only two first-half goals.
 const firstAfterBreak=event.findIndex(item=>item.order>=46*100);
 const middle=firstAfterBreak>0&&firstAfterBreak<event.length
  ?firstAfterBreak:Math.max(1,Math.ceil(event.length/2));
 // If structured event coverage is thin, the writer must skip rather than
 // repeat the final result or fabricate the missing body paragraphs.
 if(event.length<2) return {format:'insufficient',lead:['F1'],body:[],events:event.length};
 return {
  format:'rich',lead:[...new Set(['F1',...(editorialAngleTraining(record).selected?.ids||[])])],
  body:[
   {section:1,factIds:event.slice(0,middle).map(x=>x.id),angle:'Open with concrete earlier goals and incidents; chronological order'},
   {section:2,factIds:event.slice(middle).map(x=>x.id),angle:'Later verified goals and decisive incidents; chronological order'},
   {section:3,factIds:context.map(x=>x.id),angle:'Select verified sporting context; statistics may only support a concrete football moment or sporting context, never form a standalone paragraph'}
  ],
  events:event.length
 };
}
// Typed score evidence resolves home-away ambiguity without adding external
// facts. Require the exact registered result sentence and one valid half-time
// receipt. Do not derive scorers, event times, control of play or tactics.
function verifiedScoreContext(record={}){
 const m=record.match,facts=Array.isArray(record.verifiedFacts)?record.verifiedFacts:[];
 if(!m||typeof m.homeTeam!=='string'||typeof m.awayTeam!=='string'||
    ![m.homeScore,m.awayScore].every(n=>Number.isInteger(n)&&n>=0)||
    facts[0]!==m.homeTeam+' – '+m.awayTeam+' eindigde in '+m.homeScore+'-'+m.awayScore+'.')return null;
 const result={homeTeam:m.homeTeam,awayTeam:m.awayTeam,final:{home:m.homeScore,away:m.awayScore,factId:'F1'}};
 const halves=facts.flatMap((f,i)=>{
  const found=/^Ruststand (\d{1,2})-(\d{1,2})\.$/.exec(String(f));
  return found?[{home:Number(found[1]),away:Number(found[2]),factId:'F'+(i+1)}]:[];
 });
 if(halves.length===1&&halves[0].home<=m.homeScore&&halves[0].away<=m.awayScore){
  const half=halves[0];
  result.halfTime={...half,leadingTeam:half.home===half.away?null:half.home>half.away?m.homeTeam:m.awayTeam};
 }
 return result;
}
// The writer gets a bounded evidence packet; reviewers retain the original record.
function omitStatistics(previous,reason){
 return previous===true||/statistiekenlijst|schoten op doel klopt niet|overwicht of dominantie/i.test(String(reason));
}
// Distinguish attempts from attempts on target. Never reinterpret either as chance quality.
function shotAngle(record,cards){
 const m=record.match;
 if(!m?.homeTeam||!m.awayTeam||![m.homeScore,m.awayScore].every(Number.isInteger))return null;
 const choices=[];
 for(const card of cards){
  const pair=card.text.match(/^Sportmonks registreerde voor (.+) (\d+) en voor (.+) (\d+) bij (schoten(?: op doel)?)\.$/);
  if(!pair||pair[1]!==m.homeTeam||pair[3]!==m.awayTeam)continue;
  const h=Number(pair[2]),a=Number(pair[4]),target=pair[5]==='schoten op doel';
  if(Math.max(h,a)>150||Math.abs(h-a)<(target?2:5))continue;
  const side=h>a?'home':'away',other=h>a?'away':'home';
  if(m[side+'Score']>m[other+'Score'])continue;
  choices.push({card,target,metric:pair[5],club:m[side+'Team'],other:m[other+'Team'],
   more:Math.max(h,a),less:Math.min(h,a),result:m.homeScore===m.awayScore?'gelijkspel':'nederlaag'});
 }
 const best=choices.find(x=>x.target)||choices[0];
 if(!best)return null;
 if(best.target&&m.homeScore===0&&m.awayScore===0){
  const possession=cards.find(c=>{
   const v=c.text.match(/^Sportmonks registreerde voor (.+) (\d+(?:\.\d+)?)% en voor (.+) (\d+(?:\.\d+)?)% bij balbezit\.$/);
   if(!v||v[1]!==m.homeTeam||v[3]!==m.awayTeam)return false;
   const h=Number(v[2]),a=Number(v[4]);
   return Math.abs(h+a-100)<=2&&h<=100&&a<=100&&(best.club===m.homeTeam?a:h)>=55;
  });
  if(possession)best.possession=possession;
 }
 return best;
}
const narrativeBrief='Schrijf met het ritme van een voetbalverslag. Kies het scherpste bewezen contrast. Gebruik bij tegengestelde cijfers één contrastzin over balbezit en schoten op doel. Zet een opvallend verschil in schoten op doel direct naast de uitslag als de ploeg met de meeste schoten op doel niet won. Benoem beide clubs en hun juiste aantallen in de intro. Gebruik daarna een ander bewijsstuk, bijvoorbeeld een eerdere ontmoeting met een heel ander scorebeeld of de actuele positie. Schrijf alleen dat een club stijgt of blijft staan als ook de vorige stand is bewezen. Een 0-0 vertelt niets over het aantal hoogtepunten. Geen herhaling van de ruststand bij 0-0, kale formaties, kalenderopening of verzonnen kansen. Schoten op doel bewijzen uitsluitend wie vaker op doel schoot. Gebruik een eerdere ontmoeting alleen als vergelijking, zonder aan te nemen dat die dit seizoen was.';
function writerPlan(record,rich){
 const plan=paragraphPlan(record,{rich});
 const assignment=compactNewsAssignment(record);
 if(!rich&&['schotverschil_zonder_zege','contrast_eerdere_ontmoeting'].includes(assignment?.angle))
  return {...plan,lead:assignment.leadFactIds,body:assignment.bodySections.map((part,i)=>({section:i+1,...part}))};
 return plan;
}
function writerPacket(record={},reason='',previous=false){
 const facts=Array.isArray(record.verifiedFacts)?record.verifiedFacts:[];
 const cards=factRegister.factCards(facts).map(card=>({...card,text:String(card.text)}));
 const isStat=c=>/^Sportmonks registreerde voor /.test(c.text);
 const contrast=shotAngle(record,cards);
 const selected=contrast?[contrast.card,contrast.possession].filter(Boolean):selectContextCards(cards).filter(isStat).slice(0,1);
 const noStats=omitStatistics(previous,reason);
 const allowed=new Set(noStats?[]:selected.map(c=>c.id));
 const retained=cards.filter(c=>!isStat(c)||allowed.has(c.id));
 const verifiedFacts=retained.map(c=>facts[c.index]);
 const writerRecord={...record,verifiedFacts};
 // Recompute all F-identifiers and numeric allowlists against the filtered packet.
 const match=record.match?Object.fromEntries(['homeTeam','awayTeam','homeScore','awayScore','playedAt']
  .filter(key=>Object.hasOwn(record.match,key)).map(key=>[key,record.match[key]])):null;
 return {verifiedFacts,writerFactMap:factRegister.writerFactMap(retained),match,articleKind:record.articleKind,verifiedScoreContext:verifiedScoreContext(writerRecord),
  allowedNumbers:allowedNumbers(verifiedFacts),allowedScores:allowedScores(verifiedFacts),
  paragraphPlan:writerPlan(writerRecord,isRichMatch(record)),
  compactNewsAssignment:compactNewsAssignment(writerRecord),
  editorialAngleTraining:editorialAngleTraining(writerRecord)};
}
// Significant incidents are checked only when they are present in verified
// evidence. We never infer an incident from the final score or a headline.
const significantIncidentPatterns=[
 {type:'red_card',evidence:/\b(?:rode kaart|tweede gele kaart|rood gekregen|met tien man|met negen man|van het veld gestuurd)\b/i,copy:/\b(?:rode kaart|tweede gele kaart|rood|van het veld gestuurd|weggestuurd)\b/i},
 {type:'var',evidence:/\b(?:VAR|videoscheidsrechter|videoarbitrage)\b/i,copy:/\b(?:VAR|videoscheidsrechter|videoarbitrage)\b/i},
 {type:'interrupted_attack',evidence:/\bonderbrak (?:de scheidsrechter )?een kansrijke aanval\b/i,copy:/\b(?:onderbrak|stilgelegd|stillegde|floot|afgefloten|onderbroken)\b[^.!?]{0,110}\b(?:aanval|kans)\w*|\b(?:aanval|kans)\w*[^.!?]{0,110}\b(?:onderbrak|stilgelegd|stillegde|floot|afgefloten|onderbroken)\b/i},
 {type:'penalty',evidence:/\b(?:strafschop(?:moment)?|penalty)\b/i,copy:/\b(?:strafschop(?:moment)?|penalty)\b/i}
];
function verifiedIncidentCoverageIssues(record={},draft={}){
 if(!['match_report','score_update'].includes(record.articleKind))return [];
 const evidence=Array.isArray(record.verifiedFacts)?record.verifiedFacts:[];
 const text=[draft.headline,draft.standfirst,...(Array.isArray(draft.body)?draft.body:[])].filter(x=>typeof x==='string').join(' ');
 const issues=[];
 if (/\b(?:het|de) enige (?:noemenswaardige|vermeldenswaardige) (?:incident|gebeurtenis)\b/i.test(text))
  issues.push('De geregistreerde incidenten bewijzen niet dat dit het enige noemenswaardige incident was.');
 for(const rule of significantIncidentPatterns){
  // Do not let a bare mention of the VAR or a prospective red-card scenario
  // create an obligation. Facts should describe actual match incidents.
  const incident=evidence.some(f=>rule.evidence.test(String(f)));
  if(incident&&!rule.copy.test(text))
   issues.push('Bepalend geverifieerd wedstrijdincident ontbreekt in het artikel: '+rule.type+'. Beschrijf alleen de gecontroleerde gebeurtenis en de juiste bron.');
 }
 // Match each actor to the registered action. A scorer mentioned elsewhere
 // in the article does not cover that player's dismissal or missed penalty.
 const incidents=evidence.flatMap(fact=>{
  const card=/\bkreeg\s+([\p{L}.'’-]+(?:\s+[\p{L}.'’-]+){0,4}?)\s+(?:een directe rode kaart|een rode kaart|(?:een|zijn|haar|de) tweede gele kaart)\b/iu.exec(fact);
  if(card) return [{name:card[1], action:/tweede gele kaart/i.test(card[0]) ?
   /\b(?:tweede (?:gele kaart|keer geel)|twee (?:gele kaarten|keer geel))\b/i :
   /\b(?:rode kaart|(?:direct )?rood|weggestuurd|van het veld gestuurd)\b/i, label:'kaart'}];
  const penalty=/\bmiste\s+([\p{L}.'’-]+(?:\s+[\p{L}.'’-]+){0,4}?)\s+een strafschop\b/iu.exec(fact);
  return penalty?[{name:penalty[1],action:/\b(?:miste|misgeschoten|onbenut|gekeerd|keerde)\b/i,label:'gemiste strafschop'}]:[];
 });
 const normalized=t=>String(t).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\b([A-Z])\.(?=\s+[A-Z])/g,'$1').toLowerCase();
 const clauses=normalized(text).split(/[.!?;]|\ben\b(?=[^.!?;]{0,70}\b(?:kreeg|ontving|pakte|miste)\b)/i);
 for(const {name,action,label} of incidents){
  if(!clauses.some(clause=>clause.includes(normalized(name))&&action.test(clause)))
   issues.push('Geverifieerde '+label+' van '+name+' ontbreekt in het wedstrijdverslag.');
 }
 return [...new Set(issues)];
}
// Facts are allocated to separate verified paragraphs. Flag an event quoted in
// the wrong paragraph; do not invent missing events or change the article score.
function paragraphChronologyIssues(record = {},draft = {}) {
 const halfTimeIssues=require('./editorial-chronology139').halfTimeNarrativeIssues(record,draft);
 const plan=paragraphPlan(record);
 if(plan.format!=='rich'||!Array.isArray(draft.body)||draft.body.length!==plan.body.length)return [...new Set([...halfTimeIssues,...verifiedIncidentCoverageIssues(record,draft)])];
 const facts=Array.isArray(record.verifiedFacts)?record.verifiedFacts:[];
 const minutes=text=>[...String(text||'').matchAll(/\bminuut\s+(\d{1,2})(?:\+(\d{1,2}))?\b/gi)]
  .map(m=>m[1]+(m[2]?'+'+m[2]:''));
 const minutesFor=part=>part.factIds.flatMap(id=>minutes(facts[Number(id.slice(1))-1]));
 const known=new Set(plan.body.flatMap(minutesFor));
 const issues=[];
 plan.body.forEach((part,index)=>{
  const allowed=new Set(minutesFor(part));
  for(const minute of minutes(draft.body[index]))
   if(known.has(minute)&&!allowed.has(minute))
    issues.push('Geverifieerde minuut '+minute+' staat in de verkeerde bodyalinea. Houd de toegewezen wedstrijdchronologie aan.');
 });
 return [...new Set([...issues,...halfTimeIssues,...verifiedIncidentCoverageIssues(record,draft)])];
}
// Choose one news angle BEFORE asking the writer for prose. Use fact IDs,
// not inferred match dynamics. Only a checked stat line can support a contrast.
function compactNewsAssignment(record={}){
 if(record.articleKind!=='score_update')return null;
 const cards=(record.verifiedFacts||[]).map((text,i)=>({id:'F'+(i+1),text:String(text)}));
 const goal=cards.find(c=>/^Volgens de Sportmonks-wedstrijdregistratie viel in minuut \d+.*(?:doelpunt|benutte strafschop)/.test(c.text));
 const incident=cards.filter(c=>/^Volgens de Sportmonks-wedstrijdregistratie (?:kreeg|miste) /.test(c.text));
 const context=cards.find(c=>/, gespeeld op \d{4}-\d{2}-\d{2}\./.test(c.text));
 const half=cards.find(c=>/^Ruststand /.test(c.text));
 const shots=cards.find(c=>/^Sportmonks registreerde voor .* bij schoten\.$/.test(c.text));
 const values=shots?.text.match(/^Sportmonks registreerde voor (.+) (\d+) en voor (.+) (\d+) bij schoten\.$/);
 const match=record.match;
 const verifiedPair=values&&match&&values[1]===match.homeTeam&&values[3]===match.awayTeam;
 const home=Number(values?.[2]),away=Number(values?.[4]);
 const contrast=verifiedPair&&((match.homeScore<match.awayScore&&home>=2*away&&home>=12)||(match.awayScore<match.homeScore&&away>=2*home&&away>=12));
 const stakes=cards.filter(c=>/^Volgens de (?:volledige Sportmonks-seizoensregistratie|Sportmonks-contextregistratie|Sportmonks-analysegegevens):/.test(c.text)&&/wedstrijden op rij|ranglijst van speelronde|topscorerslijst/.test(c.text)).slice(0,2);
 const comparison=cards.find(c=>c.text.includes('eerdere ontmoeting tussen ')&&!c.text.includes(' in 0-0 '));
 const angle=shotAngle(record,cards);
 const moments=cards.filter(c=>/^Volgens het aanvullende wedstrijdverslag /.test(c.text));
 if(moments.length&&!goal&&!incident.length&&match?.homeScore===0&&match?.awayScore===0){
  return {angle:'houtwerk_zonder_doelpunt',leadFactIds:['F1',...(angle?[angle.card.id]:[])],
   bodySections:[{factIds:moments.map(c=>c.id),role:'Beschrijf concreet wie paal of lat raakte. Verzin geen minuut, volgorde, club of reactie.'},
    ...[comparison||stakes[0]].filter(Boolean).map(c=>({factIds:[c.id],role:'Plaats de uitslag in context.'}))],
   mandatoryIncidentIds:[],goalFactId:null,rules:[narrativeBrief,'Gebruik eigen bewoordingen.']};
 }
 if(match?.homeScore===0&&match.awayScore===0&&!incident.length&&(angle||comparison)){
  const leadFactIds=['F1',angle?angle.card.id:comparison.id,...(angle?.possession?[angle.possession.id]:[])];
  const bodySections=[];
  if(angle&&comparison)bodySections.push({factIds:[comparison.id],role:'Vergelijk de eerdere uitslag met het huidige duel. Duid de datum nauwkeurig.'});
  if(stakes.length)bodySections.push({factIds:stakes.map(c=>c.id),role:'Sluit af met de bewezen stand of reeks, zonder een positiewijziging te veronderstellen.'});
  return {angle:angle?'schotverschil_zonder_zege':'contrast_eerdere_ontmoeting',leadFactIds,bodySections,
   mandatoryIncidentIds:[],goalFactId:null,rules:[narrativeBrief,'Zonder zelfstandige vervolgfeiten: skip.']};
 }
 const lead=['F1',...(stakes.length?[stakes[0].id]:contrast?[shots.id]:[])];
 const first=[goal,...incident,...moments,...stakes,context,half,...(!contrast&&(goal||incident.length||stakes.length)?[shots]:[])].filter(Boolean).map(c=>c.id).filter(id=>!lead.includes(id));
 return {angle:stakes.length?'geverifieerd_sportief_belang':contrast?'uitslag_tegen_schotverhouding':goal?'beslissend_doelpunt':'uitslag_met_gecontroleerde_context',
  leadFactIds:lead,bodySections:[{factIds:first,role:'beslissend moment of sportieve inzet; hoogstens één cijferzin ter ondersteuning, nooit als aparte alinea'}],
  mandatoryIncidentIds:incident.map(c=>c.id),goalFactId:goal?.id||null,
  rules:['Geen club van een kaartontvanger zonder expliciete koppeling in het bewijs.','Herhaal de uitslag of de doelpuntenminuut niet in de body wanneer de intro die al geeft.','Schoten zijn geen bewezen kansen of dominantie.','De kop mag de invalshoek aankondigen; de intro en body voegen telkens nieuwe informatie toe.']};
}
// Senior editorial decision exercise: rank evidence-bound angles, never invent facts.
function editorialAngleTraining(record={}){
 const facts=(Array.isArray(record.verifiedFacts)?record.verifiedFacts:[]).map((text,i)=>({id:'F'+(i+1),text:String(text)}));
 const find=regex=>facts.filter(f=>regex.test(f.text)).map(f=>f.id);
 const goals=find(/\b(?:doelpunt van|benutte strafschop van|door .+ naar \d+-\d+)\b/i);
 const missed=find(/\bmiste .+? een strafschop\b/i);
 const cards=find(/\b(?:rode kaart|tweede gele kaart)\b/i);
 const varDecisions=find(/\b(?:VAR|videoscheidsrechter)\b/i);
 const table=find(/\b(?:ranglijst|klassement|groepsstand|kwalificatie|koppositie|kampioenschap|degradatie|degradatiezone|promotie|wedstrijden op rij niet gewonnen|op de \d{1,2}(?:e|de|ste) plaats)\b/i);
 const score=facts.length?['F1']:[];
 const match=record.match;
 const draw=Number.isInteger(match?.homeScore)&&match.homeScore===match.awayScore;
 const contrast=shotAngle(record,facts);
 const candidates=[
 ...(contrast?[{angle:'schotverschil_zonder_zege',ids:[...score,contrast.card.id,...(contrast.possession?[contrast.possession.id]:[])],priority:cards.length||varDecisions.length||missed.length?65:draw?95:75,
  question:(contrast.possession?contrast.other+' had meer balbezit, maar ':'')+contrast.club+' noteerde meer '+contrast.metric+' dan '+contrast.other+' ('+contrast.more+' tegenover '+contrast.less+'). Hoe contrasteert dat met de uitkomst? Beperk de conclusie tot deze meting.'}]:[]),
 {angle:'gemiste_strafschop_bij_gelijkspel',ids:[...score,...missed],priority:draw&&missed.length?100:0,question:'Welke bewezen gebeurtenis had de gelijke stand kunnen veranderen? Schrijf geen zekere overwinning toe aan een gemiste strafschop.'},
 {angle:'geverifieerde_bepalende_incidenten',ids:[...score,...cards,...varDecisions,...missed],priority:cards.length||varDecisions.length||missed.length?80:0,question:'Welk concreet incident geeft het resultaat betekenis? Geen causale koppeling zonder bewijs.'},
 {angle:'geverifieerd_sportief_belang',ids:[...score,...table],priority:table.length?90:0,question:'Welke expliciet bewezen sportieve consequentie of vormreeks maakt deze wedstrijd nieuwswaardig? Schrijf degradatiegevaar alleen wanneer dat afzonderlijk bewezen is; rangnummer of reeks alleen bewijst dit niet.'},
 {angle:'scoreverloop',ids:[...score,...goals],priority:goals.length?60:0,question:'Wie opende de score, hoe veranderde die en wat was de uitkomst? Gebruik alleen de geregistreerde reeks.'},
 {angle:'uitslag_zonder_extra_duiding',ids:score,priority:score.length?10:0,question:'Wat staat vast en welke informatie ontbreekt? Kies een kort bericht in plaats van geforceerde analyse.'}
 ].filter(x=>x.priority>0).sort((a,b)=>b.priority-a.priority);
 return {selected:candidates[0]||null,alternatives:candidates.slice(1),mustCover:[...new Set([...cards,...varDecisions,...missed])],rules:['Kies één nieuwskern; gebruik alleen gekoppelde bewijsnummers.','Onderzoek wat het resultaat betekent; laat gevolgen weg als bewijs ontbreekt.','Een statistiek bewijst geen tactiek of oorzaak.','Onderscheid nieuwsfeiten, toetsbare analyse en mening. Een wedstrijdverslag bevat geen onbewezen mening.','Geen imitatie van een individuele journalist; zelfstandig Veldio-geluid.']};
}
function compactWritingPrompt(){
 return [narrativeBrief,
 "Redactieopleiding: beoordeel intern eerst de beschikbare invalshoeken, kies de best bewezen nieuwskern, zoek een tegenargument tegen een te stellige duiding, bepaal welke informatie ontbreekt en selecteer alleen details die de gekozen kern verdiepen. Gebruik editorialAngleTraining bij deze afweging; de geselecteerde optie is een voorstel, geen bewijs of verplichting om een onbewezen bewering te doen. Schrijf scherp maar neutraal: een gemiste strafschop bij gelijkspel is nieuws, maar bewijst geen zekere overwinning. Een schotenverschil bewijst geen dominantie. Als je een analyse niet kunt staven, laat die weg. Gebruik geen privékennis of stijl van een individuele journalist.",
 'Schrijf één zelfstandig kort Nederlands voetbalnieuwsbericht. Je krijgt geverifieerde feiten en een compactNewsAssignment met de vooraf gekozen invalshoek. De feiten zijn de enige bewijsbron.',
 'Geef uitsluitend JSON met headline (5-14 woorden), standfirst (8-35 woorden) en body als array. EXACT ÉÉN inhoudelijke alinea van 10-65 woorden, of TWEE van elk 10-65 woorden wanneer het feitenplan een zelfstandige tweede sectie biedt. Geen extra velden.',
 'Kop: kies de concrete invalshoek, niet een kalenderopening. Intro: gebruik leadFactIds om de uitslag met de gekozen invalshoek te melden. Bij een opvallend verschil in schoten: benoem de bewezen getallen en uitslag, niet een verondersteld overwicht of oorzaak.',
 'Gebruik verifiedScoreContext voor thuis-uitvolgorde: bij rust 0-1 leidt uitsluitend de uitploeg. Als de ruststand bekend is, schrijf de naam van de ploeg die bij rust voorstond, niet een omgekeerd perspectief. Bij gelijke rust- en eindstand is de ruststand geen zelfstandige nieuwe invalshoek. Schrijf geen scoreverloop buiten de bewezen standen.',
 'Bij slechts een uitslag, competitie/datum en ruststand: kies één korte alinea met uitsluitend een afzonderlijk betekenisvol rustfeit; zet competitie zo nodig in de intro. Geen datum of speelronde als opening, geen tweede alinea, geen herhaalde eindstand. Geef skip wanneer het rustfeit geen nieuwe journalistieke inhoud biedt. De feitenverdeling moet disjunct zijn: leadFactIds niet opnieuw in bodySections.',
 'Gebruik voor Club Atlético de Madrid bij voorkeur de exacte geregistreerde naam; Atlético Madrid is uitsluitend de korte naam van diezelfde bewezen club.',
 'Body: gebruik de afzonderlijke toegewezen facts. Beschrijf maker en minuut van het beslissende doelpunt als die zijn bewezen; noem een benutte strafschop expliciet. Neem de bewezen bepalende kaartincidenten op zonder zelf de club van de speler in te vullen. Vermijd herhaling van de opening, de uitslag en de doelpuntenminuut.',
 'Nooit een losse cijferalinea. Begin met een afzonderlijke zin over een bewezen wedstrijdmoment of sportieve inzet. Zonder zo’n zin vervalt de statistiek. Hoogstens één cijferzin ter ondersteuning van een alinea met een concreet geverifieerd wedstrijdmoment of sportieve inzet. Geen herhaalde ruststand als vultekst. Schoten zijn geen kansen; balbezit bewijst geen dominantie. Vermijd woorden als verdiend, overwicht of kansen wanneer alleen cijfers bekend zijn.',
 'Gebruik uitsluitend exact bewezen namen, cijfers, gebeurtenissen en scorevolgorde. Geen verzonnen clubrelaties, tijdsverschillen, spelbeeld of oorzaken. Bronvermelding blijft in metadata. Schrijf natuurlijk voetbal-Nederlands, niet als databank of agenda.',
 'Controleer iedere zin tegen verifiedFacts en allowedScores. Gebruik geen afgekeurde tekst als bewijs. Bij onvoldoende nieuwe inhoud geef {"skip":true}. De onafhankelijke beoordeling en alle feitelijke, journalistieke en beeldrechtennormen blijven verplicht.'
 ].join(' ');
}
function writingPrompt(record = {}) {
 if(record.articleKind==='score_update')return compactWritingPrompt();
 const rich = isRichMatch(record);
 const common = [narrativeBrief,
  "Redactieopleiding: beoordeel intern eerst de beschikbare invalshoeken, kies de best bewezen nieuwskern, zoek een tegenargument tegen een te stellige duiding, bepaal welke informatie ontbreekt en selecteer alleen details die de gekozen kern verdiepen. Gebruik editorialAngleTraining bij deze afweging; de geselecteerde optie is een voorstel, geen bewijs of verplichting om een onbewezen bewering te doen. Schrijf scherp maar neutraal: een gemiste strafschop bij gelijkspel is nieuws, maar bewijst geen zekere overwinning. Een schotenverschil bewijst geen dominantie. Als je een analyse niet kunt staven, laat die weg. Gebruik geen privékennis of stijl van een individuele journalist.",
  'Je bent de onafhankelijke Nederlandstalige voetbalverslaggever van Veldio. Lever uitsluitend JSON met headline, standfirst en body als array van volledige Nederlandse alinea’s, of {"skip":true} wanneer een goed bericht feitelijk niet haalbaar is.',
  'Gebruik alleen verifiedFacts als bewijs voor beweringen. Match en sourceName helpen bij de identificatie maar leveren geen extra gebeurtenissen of interpretaties. URL’s zijn geen door jou gelezen bronnen.',
  'Controleer vóór het schrijven thuisploeg, uitploeg, eindstand en eventuele ruststand. Neem uitslagen en tussenstanden alleen letterlijk en in exact dezelfde thuis-uit-volgorde over uit verifiedFacts; reconstrueer nooit ontbrekende tussenstanden.',
  'Alle getallen, minuten, blessuretijd, jaartallen en rangnummers moeten letterlijk in verifiedFacts staan. allowedNumbers en allowedScores zijn slechts toegestane schrijfwijzen, geen extra bewijs voor een claim. Geen afgeleide minuut, bijvoorbeeld 7e of 8e, zonder dat deze expliciet is aangetoond.',
  'Gebruik alleen de exacte club- en spelersnamen die verifiedFacts vermeldt. Vermijd kunstmatige hoofdlettercombinaties, zelfbedachte afkortingen en namen zoals Het Eredivisieduel. Schrijf bijvoorbeeld "de wedstrijd" of "de ontmoeting".',
  'SCHRIJFNAAMCONTROLE: noem iedere voetballer met zijn volledige, letterlijk bewezen naam uit verifiedFacts. Gebruik niet alleen een laatste naamdeel gevolgd door "van" en een club; dat bewijst ten onrechte een clubrelatie. Plak geen -speler achter een clubnaam zoals "Willem II-speler". Gebruik "een speler van [club]" uitsluitend als verifiedFacts die relatie daadwerkelijk bevestigt. Anders laat je de clubtoeschrijving weg. Namen uit rejection of voorbeeldzinnen zijn nooit bewijs.',
  'Beschrijf uitsluitend aantoonbare gebeurtenissen. Geen ongedocumenteerde kansen, assists, kaarten, wissels, tactiek, dominantie, blessure, VAR, supporters, ranglijstgevolgen, gevoelens, comeback of kwalificaties als verdiend, overtuigend of spectaculair. Als verifiedFacts wél rode kaarten, strafschoppen, VAR-besluiten of arbitrale incidenten bewijzen, moeten deze bepalende gebeurtenissen juist herkenbaar in het verslag terugkomen. Scheid feiten van kritiek; schrijf nooit dat een aanval zeker een doelpunt was.',
  'Gebruik de geverifieerde wedstrijdregistratie uitsluitend als onderliggende feitenbasis. Vermeld Sportmonks, SportsMonks, databronnen, API, provider, wedstrijdregistratie of het verificatieproces niet in kop, intro of lopende artikeltekst. Bron- en verantwoordingsgegevens blijven in afzonderlijke metadata buiten het verhaal. Presenteer niet alsof Veldio ter plaatse was. Geen letterlijk overgenomen brontekst, nepquotes of bronkoppen.',
  'De kop heeft 5-14 woorden. De intro heeft 8-35 woorden, noemt de gecontroleerde wedstrijd en uitslag en voegt geen onbewezen duiding toe. Introduceer iedere alinea met een ander geverifieerd detail. Vermijd herhaling van het scorefeit uit de intro en generieke slotzinnen. Kies voor de intro naast de uitslag zo mogelijk een concreet bewezen bepalend moment; werk het later uit zonder dezelfde details te herhalen.',
  'Geen losse cijferalinea. Gebruik cijfers alleen ter ondersteuning van een alinea met een concreet geverifieerd wedstrijdmoment of sportieve inzet. Geef skip als er te weinig inhoud is voor het vereiste formaat.',
  'De door Veldio berekende paragraphPlan verdeelt uitsluitend bewezen F1/F2-feiten over de body. Gebruik de toegewezen factIds als harde grens voor iedere alinea. De planlabels zijn instructies, GEEN bewijsmateriaal. Een feit uit een andere sectie mag niet herhaald worden om lengte te maken.',
  'Schrijf uitsluitend wat in de feiten staat, niet wat typisch tijdens een wedstrijd kan zijn gebeurd. Een gelijke eindstand bewijst een gelijkspel; niet dat beide ploegen dominant waren. Een laatste doelpunt bewijst niet dat er daarna niet meer is aangevallen. Omschrijf niet dat iets tot minuut 90 onveranderd bleef zonder bron.',
  'Redactionele ordening: iedere bodyalinea heeft een eigen nieuwsfeit en nieuwe bewijsplaats uit haar factIds. Laat een tweede alinea nooit in andere woorden dezelfde tussenstand of doelpunten noemen als de voorgaande. Verbind alleen expliciet geregistreerde doelpunten in tijdsvolgorde; beschrijf geen fictieve fases of omslagmomenten. Vermijd score-opvulling, standaardopeningen en een generieke slotzin. Maak de eerste zin van elke alinea onmiddellijk concreet en controleerbaar.',
  'Bedenk intern vóór het schrijven de feiten per alinea. Controleer iedere zin tegen verifiedFacts en verwijder iedere onbewezen naam, cijfer, tijdsaanduiding of oorzaak. Geef het feitenplan niet uit als JSON.',
  'REDACTIONELE NIEUWSWAARDE VÓÓR HET SCHRIJVEN: bepaal intern uit de afzonderlijk geverifieerde feiten (1) de kernuitkomst en het belang voor competitie of groepsstand, uitsluitend als die stand aantoonbaar is; (2) het beslissende omslagmoment in het scoreverloop, uitsluitend als de volledige relevante tijdlijn dit ondersteunt; (3) het contrast tussen eerste en tweede helft, uitsluitend wanneer er vergelijkbare, geverifieerde cijfers per helft zijn; (4) bijzonderheden zoals een gemiste en later benutte strafschop, uitsluitend wanneer beide incidenten zijn geregistreerd. Kies de best onderbouwde invalshoek, niet automatisch de meeste doelpunten. Geen invalshoek onderbouwen met alleen een schot- of balbezitgetal zonder wedstrijdcontext.',
  'Elke cijferzin is optioneel. Vermeld in dezelfde alinea eerst in een afzonderlijke zin een geverifieerd wedstrijdmoment of sportieve inzet. Zonder zo’n zin vervalt de statistiek. Een losse ruststand, datum of speelronde volstaat niet.',
  'SELECTIE STATISTIEKEN: balbezit, kansen, doelpogingen en schoten op doel zijn context, niet verplichte opsommingen. Gebruik uitsluitend de statistieken die een aantoonbaar verschil tussen helften, een opvallende kansenverhouding of het resultaat werkelijk verklaren. Een ploeg met meer balbezit hoeft niet beter te spelen; meer kansen bewijst niet dat een overwinning onverdiend was. Als de bron geen vergelijkbare halfcijfers bevat, schrijf er geen halfvergelijking over. Beschrijf een statistisch verband als patroon, niet als bewezen oorzaak.',
  'STIJLREFERENTIE A, uitsluitend redactionele beslislogica, GEEN FEITENBRON: in een door de gebruiker aangeleverd scenario Italië-Frankrijk ligt de journalistieke kern bij vroege achterstand, gelijkmaker, gemiste strafschop, latere voorsprong en herstel door dezelfde strafschopnemer. Een spannende groepsstand is alleen relevant als die onafhankelijk is geverifieerd. Namen, data, doelpunten en ranglijst uit dit scenario mogen NOOIT naar een nieuw verslag worden gekopieerd.',
  'STIJLREFERENTIE B, uitsluitend redactionele beslislogica, GEEN FEITENBRON: in een door de gebruiker aangeleverd scenario Turkije-België toont een verschil tussen balbezit en kansen voor rust waarom de score kantelt, terwijl een verschuiving na rust verklaart waar de spanning vandaan kwam. Vermeld alleen geverifieerde cijfers en doelpunten; schrijf bij gebrek aan bewijs niet dat een ploeg domineerde of meer kansen kreeg. Het voorbeeld mag nooit als zelfstandige bron worden gebruikt.',
  'KWALITEITSTOETS vóór indienen: kan een lezer in één zin benoemen waarom juist dit wedstrijdverhaal nieuwswaardig is en welke geverifieerde feiten die invalshoek dragen? Bevat elke alinea nieuwe wedstrijdinformatie in plaats van herhaling of losse cijferreeksen? Bij onvoldoende bewijs: skip. De bestaande claim-, chronologie-, rechten- en betrouwbaarheidspoorten blijven ongewijzigd.',
  'Bij onvoldoende onafhankelijke feiten voor het vereiste formaat is skip verplicht. Maak het artikel niet langer met speculatie of opvulling. Verlaag nooit redactionele normen. Publiceer niet zelf.'
 ];
 const form = rich ? [
  'Schrijf een inhoudelijk rijk wedstrijdverslag met EXACT DRIE bodyalinea’s, ieder 18-120 woorden en minimaal 70 tekens. Dit is GEEN compact uitslagbericht. Gebruik een eigen zakelijke nieuwsstijl, geen sjabloonachtige vulzinnen.',
  'Volg de drie afzonderlijke bodysecties in paragraphPlan: 1 eerdere gedocumenteerde doelpunten en incidenten, 2 latere gedocumenteerde doelpunten en incidenten, 3 uitsluitend relevante geverifieerde sportieve context. Begin nooit met datum, speelronde of statistieken. Benoem maximaal twee relevante statistische categorieën in maximaal twee cijferzinnen voor het hele artikel. Maak van de cijfers geen inventaris. Schrijf met actieve voetbalwerkwoorden, natuurlijke overgangen en een herkenbare nieuwsinvalshoek; noem geen niet-geregistreerde gebeurtenissen of verondersteld spelbeeld. Verzwijg geen geverifieerde rode kaart, strafschop of VAR-controverse uit de toegewezen feiten. Elke alinea behandelt uitsluitend de aldaar toegewezen feiten. Schrijf geen vierde of vijfde alinea. Als een sectie onvoldoende feiten bevat voor 18 zinvolle woorden is skip verplicht.',
  'Een goal-timeline bewijst uitsluitend de genoemde minuut, speler, soort doelpunt en direct daarbij geregistreerde stand. Een ruststand bewijst niets over kansen of spelbeeld. Verbind gebeurtenissen niet met fictieve causaliteit.',
  'Schrijf de wedstrijdgebeurtenissen direct en natuurlijk als verslag. Vermeld uitsluitend expliciet geverifieerde momenten, namen en scores. Gebruik geen zinnen over broncontroles, de leverancier of de registratie zelf en kopieer geen vaste bewijszinnen als "viel in minuut ... waarna de stand ... was".',
  'Een gebeurtenis op 45+3 valt vóór de rust en een gebeurtenis op 47 valt ná de rust. Schrijf bij die overgang expliciet dat de rust tussendoor viel, nooit dat beide gebeurtenissen twee minuten na elkaar plaatsvonden. De ruststand is een harde chronologische grens.',
  'Gebruik NOOIT een berekend tijdsverschil als "drie minuten later", "zes minuten daarna" of "vlak daarna". Verbind gebeurtenissen alleen met afzonderlijk vastgelegde minuten. Een twee-doelpunten-achterstand en het ombuigen daarvan mogen uitsluitend worden beschreven als een aparte afgeleide verificatiefact in verifiedFacts dat uit een complete gecontroleerde doelpuntenreeks is opgesteld. Anders geen achterstand- of comebacktaal.'
 ] : [
  'Schrijf een compact uitslagbericht: body bevat EXACT ÉÉN inhoudelijke alinea van 10-65 woorden zonder aparte cijferalinea. Kies alleen betekenisvolle feiten, geen verplichte opsomming. Dit is GEEN langwedstrijdverslag.',
  'Gebruik de body alleen voor geverifieerde datum, competitie, speelronde, een expliciet bevestigde ruststand, het enige geverifieerde doelpunt met maker en minuut indien beschikbaar, en bepalende geverifieerde wedstrijdincidenten. Gebruik alleen de feiten uit compactNewsAssignment voor de toegewezen sectie. Benoem een geregistreerde benutte strafschop als strafschop, niet alleen als goal. Zonder zulke aanvullende feiten: {"skip":true}.'
 ];
 return [...common,...form].join(' ');
}
function revisionPrompt(record = {}) {
 const referenceGuide=' De onafhankelijke beoordelaar gebruikt F-nummers uit het volledige dossier; paragraphPlan en verifiedFacts gebruiken de lokale schrijfnummers. Gebruik writerFactMap (reviewFactId naar writerFactId) om een verwijzing uit reviewFeedback te koppelen. Een ontbrekend nummer is geen beschikbaar schrijfbewijs; voeg geen weggelaten feiten toe. ';

 if(record.articleKind==='score_update')return compactWritingPrompt()+referenceGuide+' Dit is een nieuwe versie. Gebruik afwijzingen uitsluitend als waarschuwing. Repareer lage journalistieke kwaliteit door de gekozen invalshoek en feitentoewijzing te volgen, niet door de tekst langer te maken. Bij onvoldoende bewijs geef {"skip":true}.';
 return writingPrompt(record) + referenceGuide + ' Dit is een VOLLEDIGE NIEUWE VERSIE na een afkeuring. Het afgekeurde concept is bewust niet beschikbaar. Bij een statistiekenafwijzing: gebruik geen cijfers uit statistiekkaarten die niet in paragraphPlan staan; kies desnoods nul statistische categorieën. Doelpunten en incidenten zijn de kern, geen lijst van metingen. Gebruik rejection uitsluitend als waarschuwing over eerdere fouten, nooit als bron voor nieuwe feiten. Repareer lage journalistieke kwaliteit met afzonderlijke bewezen feiten per alinea. Repareer lage originaliteit met een nieuwe eigen informatievolgorde en zinsbouw, nooit met verzonnen analyse, extra feit of bronkop. Controleer alle numerieke claims en tussenstanden vóór het antwoord opnieuw tegen verifiedFacts en allowedScores. Bij een eerdere namenafwijzing: schrijf uitsluitend exacte volledige, geverifieerde spelersnamen en bewezen clubrelaties. Vermijd verkorte achternaam-plus-clubformules en samengeplakte clubnaam-spelerwoorden. Gebruik een onbewezen identiteit nooit opnieuw. Behoud het juiste rijke of compacte formaat. Neem geen eerdere beoordeling of goedkeuringsscore over. Als de afwijzing niet zonder nieuwe feiten te herstellen is: {"skip":true}.';
}
// Repair only layout, never remove, invent or rewrite any sentence.
// All factual and editorial gates still run on the returned manuscript.
function repairCompactLayout(record,draft){
 if(isRichMatch(record)||!record||!['score_update','match_report'].includes(record.articleKind)||!Array.isArray(draft?.body)||draft.body.some(p=>typeof p!=='string'||!p.trim()))return draft;
 const count=s=>s.trim().split(/\s+/).length;
 const body=draft.body.map(p=>p.trim());
 const valid=a=>a.length>=1&&a.length<=2&&a.every(p=>count(p)>=10&&count(p)<=65);
 if(valid(body))return draft;
 const joined=body.join(' ');
 if(count(joined)>=10&&count(joined)<=65)return {...draft,body:[joined]};
 // Split only at existing paragraph or sentence boundaries; preserve order.
 const parts=body.flatMap(p=>p.split(/(?<=[.!?])\s+(?=[\p{Lu}])/u));
 for(let i=1;i<parts.length;i++){
  const proposed=[parts.slice(0,i).join(' '),parts.slice(i).join(' ')];
  if(valid(proposed))return {...draft,body:proposed};
 }
 return draft;
}
module.exports = {omitStatistics,verifiedScoreContext,writerPacket,editorialAngleTraining,compactNewsAssignment,repairCompactLayout,isRichMatch,allowedNumbers,allowedScores,paragraphPlan,paragraphChronologyIssues,verifiedIncidentCoverageIssues,writingPrompt,revisionPrompt};
