'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {attach,evidence}=require('../editorial-match-evidence122');
const {writerPacket,paragraphChronologyIssues}=require('../editorial-match-guidance133');
const {leadContext,leadIssue,repairSameHalfInterval}=require('../editorial-match-turning-point143');
const {halfTimeNarrativeIssues}=require('../editorial-chronology139');

const at=Date.parse('2026-12-13T18:13:00Z');
const mk=(teams,result,half,events)=>{
 const [homeTeam,awayTeam]=teams,[homeScore,awayScore]=result;
 return {articleKind:'match_report',category:'Eredivisie',publishedAt:'2026-12-13T13:30:00Z',
  match:{homeTeam,awayTeam,homeScore,awayScore},sources:[{url:'https://www.sportmonks.com/'}],
  verifiedFacts:[homeTeam+' – '+awayTeam+' eindigde in '+result.join('-')+'.','Eredivisie, speelronde 16, gespeeld op 2026-12-13.','Ruststand '+half.join('-')+'.',
   ...events.map(([minute,player,score,side,kind='doelpunt'])=>
    'Volgens de Sportmonks-wedstrijdregistratie viel in minuut '+minute+' een '+kind+' van '+player+', waarna de stand '+score+' was.'+
    (kind==='eigen doelpunt'?'':' De Sportmonks-participantregistratie koppelt '+player+' als doelpuntenmaker aan '+teams[side]+'.'))]};
};
const gr=mk(['FC Groningen','Feyenoord'],[6,5],[3,2],[
 [3,'Jacob Ondrejka','1-0',0],[25,'Brynjolfur Willumsson','2-0',0],[31,'Jacob Ondrejka','3-0',0],
 [40,'Gjivai Zechiël','3-1',1],['45+2','Mika Marmol','3-2',1],[47,'Anis Hadj Moussa','3-3',1],
 [58,'Thom van Bergen','4-3',0],[84,'Thom van Bergen','5-3',0],[87,'Brynjolfur Willumsson','6-3',0],
 [90,'Jakub Moder','6-4',1],['90+4','Sem Steijn','6-5',1]]);
// Reconstructed article shape, not syndicated article text.
const recap={url:'https://www.fcgroningen.nl/nieuws/wedstrijdverslag-voorbeeld/',
 title:'Spektakel in de Euroborg',publishedAt:'2026-12-13T17:00:33Z',
 text:'De supporters zagen bij FC Groningen – Feyenoord elf goals. De thuisploeg won (6-5). Na een voorsprong voor de thuisploeg maakte Feyenoord direct na rust gelijk via Anis Hadj Moussa. De thuisploeg pakte hierna weer de leiding. Een poging van de thuisploeg werd van richting veranderd door Van Bergen en vloog langs de keeper: 4-3. Er volgden nog meer doelpunten in de Euroborg.'};
test('clubproza vult alleen het door de doelpuntenregistratie gestaafde kantelpunt aan',()=>{
 assert.equal(evidence(gr,recap,at),null);
 const enriched=attach(gr,recap,at);
 assert.equal(enriched.matchEvidence.kind,'corroborated_narrative');
 assert.deepEqual(enriched.match,gr.match);
 assert.deepEqual(enriched.verifiedFacts.slice(0,-1),gr.verifiedFacts);
 assert.match(enriched.verifiedFacts.at(-1),/Thom van Bergen.*4-3/);
 assert.equal(enriched.sources.length,2);
 assert.equal(leadContext(enriched).decisive.minute,58);
 assert.equal(leadContext(enriched).previous.home,3);
 assert.equal(leadContext(enriched).previous.away,3);
 assert.equal(writerPacket(enriched).editorialAngleTraining.selected.angle,'voorsprong_na_gelijkmaker');
});
test('clubproza van verkeerde ploeg, datum, stand, speler of aard wordt niet gekoppeld',()=>{
 for(const patch of [
  {url:'https://niet-fcgroningen.nl/nieuws/voorbeeld/'},{title:'Kaartverkoop en toss'},
  {title:'FC Groningen Onder 21 in Euroborg'},{publishedAt:'2026-12-12T17:00:33Z'},
  {publishedAt:'2026-12-13T14:00:33Z'},{publishedAt:'2026-12-14T17:00:33Z'},
  ...[[' – Feyenoord',' – Ajax'],['(6-5)','(5-5)'],['Van Bergen','Willumsson'],[': 4-3.',': 5-3.'],
   ['werd van richting veranderd','werd mogelijk van richting veranderd']].map(([from,to])=>({text:recap.text.replace(from,to)})),
 ])assert.equal(attach(gr,{...recap,...patch},at),null,JSON.stringify(patch));
 const sparse={...gr,verifiedFacts:gr.verifiedFacts.slice(0,4)};
 assert.equal(attach(sparse,recap,at),null);
});
const psv=mk(['PSV','Telstar'],[4,1],[2,0],[
 [26,'Guus Til','1-0',0],[29,'Ricardo Pepi','2-0',0],[82,'Ricardo Pepi','3-0',0],
 [90,'Rui Mendes','3-1',1],['90+3','Ricardo Pepi','4-1',0,'benutte strafschop']]);
const draft={body:['Guus Til scoorde in de 26e minuut. Slechts drie minuten later verdubbelde Ricardo Pepi de voorsprong.']};
test('PSV: vervangt alleen ondubbelzinnig relatieve tijd en geeft de hattrick voorrang',()=>{
 assert(halfTimeNarrativeIssues(psv,draft).some(x=>x.startsWith('Niet-geverifieerd tijdsverschil')));
 const fixed=repairSameHalfInterval(psv,draft);
 assert.match(fixed.body[0],/In de 29e minuut verdubbelde Ricardo Pepi/);
 assert.deepEqual(halfTimeNarrativeIssues(psv,fixed),[]);
 assert.deepEqual(writerPacket(psv).editorialAngleTraining.selected.ids,['F1','F5','F6','F8']);
});
test('geen herschrijving bij dubbele, foutieve of rustoverschrijdende tijdsclaim',()=>{
 for(const variant of [
  draft.body[0].replace('drie','vier'),draft.body[0].replace('26e','25e'),draft.body[0].replace('Guus Til','Rui Mendes'),
  draft.body[0].replace('Ricardo Pepi','Malik Tillman'),draft.body[0].replace('de voorsprong','na de rust de voorsprong'),
  draft.body[0].replace('de voorsprong','de voorsprong in de 33e minuut'),
 ]){
  const copy={body:[variant]};
  assert.equal(repairSameHalfInterval(psv,copy),copy);
  assert(halfTimeNarrativeIssues(psv,copy).some(x=>x.startsWith('Niet-geverifieerd tijdsverschil')));
 }
 const crossHalf=mk(['PSV','Telstar'],[2,0],[1,0],[[44,'Guus Til','1-0',0],[47,'Ricardo Pepi','2-0',0]]);
 const copy={body:[draft.body[0].replace('26e','44e')]};
 assert.equal(repairSameHalfInterval(crossHalf,copy),copy);
});
test('Arsenal: gelijkmaker en definitieve voorsprong boven de vroege strafschop; geen geforceerde doelpuntenkop',()=>{
 const ars=mk(['Arsenal','AFC Bournemouth'],[4,1],[1,1],[
  [9,'Kai Havertz','1-0',0,'benutte strafschop'],[32,'James Hill','1-1',1],
  [52,'Martin Ødegaard','2-1',0,'benutte strafschop'],[56,'Bruno Guimarães','3-1',0],[75,'Martin Ødegaard','4-1',0]]);
 const headline='Arsenal wint overtuigend van AFC Bournemouth na vroege strafschop';
 assert.match(leadIssue(ars,{headline}),/F6/);
 assert(paragraphChronologyIssues(ars,{headline}).some(x=>x.includes('maakte daarna gelijk')));
 assert.deepEqual(writerPacket(ars).editorialAngleTraining.selected.ids,['F1','F5','F6']);
 assert.equal(leadIssue(ars,{headline:'Ødegaard zet Arsenal na gelijkmaker weer op voorsprong'}),null);
 assert.equal(leadIssue(ars,{headline:'Arsenal benut vroege strafschop, Ødegaard beslist het duel na rust'}),null);
 assert.equal(leadIssue(ars,{headline:'Arsenal loopt verder uit aan kop'}),null); // Separate source rules still apply.
 const noEqualizer=mk(['Arsenal','AFC Bournemouth'],[2,0],[1,0],[[9,'Kai Havertz','1-0',0,'benutte strafschop'],[52,'Martin Ødegaard','2-0',0]]);
 assert.equal(leadIssue(noEqualizer,{headline}),null);
});
test('publicatiecontrole haalt alleen voor de extra claim de officiële bron opnieuw op',async()=>{
 const {currentNarrativeReceipt}=require('../editorial-match-evidence122');
 const {candidate,matchesRegistration}=require('../editorial-match55');
 const goalTimeline=require('../editorial-match-turning-point143').checkedGoals(gr).map((g,i,all)=>({
  ...g,kind:'goal',scorerSide:g.home>(all[i-1]?.home||0)?'home':'away'
 }));
 const fixture={id:'sm-101',competition:'eredivisie',status:'FT',date:gr.publishedAt,round:'Speelronde 16',
  home:{name:gr.match.homeTeam},away:{name:gr.match.awayTeam},goals:{home:6,away:5},halfTime:{home:3,away:2},
  goalTimeline,resultSource:'Sportmonks Football API',resultExpiresAt:at+60000};
 const registered=candidate(fixture,at);
 const enriched=attach(registered,recap,at);
 const fake={...enriched,matchEvidence:{...enriched.matchEvidence,text:'Door de aanvrager gewijzigde bron.',kind:undefined}};
 let called=0;
 const receipt=await currentNarrativeReceipt(fake,async url=>{called++;assert.equal(url,recap.url);return recap;});
 assert.equal(called,1);
 assert.equal(matchesRegistration(receipt,[fixture],at),true);
 const altered=await currentNarrativeReceipt(enriched,async()=>({...recap,text:recap.text.replace('Van Bergen','Willumsson')}));
 assert.equal(matchesRegistration(altered,[fixture],at),false);
 assert.equal(await currentNarrativeReceipt(enriched,async()=>{throw Error('offline');}),null);
 assert.equal(await currentNarrativeReceipt(registered,async()=>assert.fail('Geen hercontrole nodig')),registered);
});
