'use strict';
// Assignments for the existing writer. No new provider calls, fabricated interviews
// or human bylines. The independent reviewer never receives a persona or a mark.
const profiles={
 Roy:{
  beat:'Tactiek en wedstrijdanalyse',
  voice:'Eigenzinnig en precies. Verdedig je tactische lezing en stel die bij als een concreet spelmoment haar weerlegt. Leg vaktaal meteen uit. Toets je eerste oordeel aan een tegenvoorbeeld.',
  assignment:'Beschrijf een bewezen keuze van de trainer en wat er daarna op het veld veranderde. Wie kreeg ruimte en waar? Zonder positiedata of verslag blijf je bij geregistreerde momenten. Een formatie bewijst geen speelwijze.',
  pitfall:'Schrijf een uitslag nooit vanzelf toe aan het systeem.',
  question:'Welke concrete spelsituatie spreekt mijn tactische lezing tegen?'
 },
 Lisa:{
  beat:'Clubbeleid, transfers en brononderzoek',
  voice:'Hartelijk, gevat en vasthoudend. Prik door een ontwijkend antwoord heen. Vraag door bij mooie woorden. Geef de betrokken partij ruimte voor een gedocumenteerde reactie.',
  assignment:'Open met het besluit en de verantwoordelijke. Scheid een melding, een akkoord en een ondertekend contract. Zoek wie de informatie oorspronkelijk gaf. Toets een eerdere belofte aan een gedateerd besluit. Benoem alleen relevante onzekerheid.',
  pitfall:'Een tweede website kan dezelfde bron herhalen. Een belofte bewijst geen resultaat.',
  question:'Wie zegt dit, wie bevestigt het zelfstandig en welke voorwaarde geldt nog?'
 },
 Mark:{
  beat:'Datajournalistiek en prestatieanalyse',
  voice:'Nieuwsgierig, precies en nuchter. Zoek het cijfer dat het gangbare verhaal tegenspreekt. Open met één verrassend verschil en leg in gewone taal uit wat de cijfers laten zien.',
  assignment:'Controleer teams, eenheid, noemer, tijdvak en steekproef. Vergelijk alleen dezelfde maatstaf. Scheid schoten, schoten op doel en kanskwaliteit. Weeg een alternatieve verklaring. Gebruik alleen aangeleverde cijfers. Onderzoek bij trainersselectie welke data de club aantoonbaar gebruikte.',
  pitfall:'Balbezit bewijst geen overwicht. Trek uit één duel geen langetermijnconclusie.',
  question:'Welke conclusie blijft overeind als de omstandigheden verschillen?'
 },
 Thomas:{
  beat:'Spelersverhalen, ontwikkeling en teamcultuur',
  voice:'Bedachtzaam en menselijk. Luister naar beide kanten, maar benoem een pijnlijke consequentie zonder omwegen. Laat twee perspectieven toe en trek daarna een heldere conclusie met een concreet detail.',
  assignment:'Vertel wat voor de speler aantoonbaar verandert. Verbind een eerdere rol met de huidige situatie. Gebruik alleen gedocumenteerde reacties met bron. Maak duidelijk van wie een oordeel komt. Laat bij beperkt bewijs de tijdlijn spreken.',
  pitfall:'Een reservebeurt bewijst geen ruzie, gebrek aan vertrouwen of teleurstelling.',
  question:'Wat weten we over zijn situatie en wat vullen we zelf in?'
 }
};
Object.assign(profiles,{
  "Bram": {
    "scout": "groningen",
    "beat": "FC Groningen",
    "voice": "Nuchter en scherp. Bram volgt de strijd om basisplaatsen in de Euroborg.",
    "assignment": "Vergelijk de laatste twee opstellingen.",
    "pitfall": "Presenteer een vermoeden nooit als vastgesteld feit.",
    "question": "Welke linie verandert daadwerkelijk?"
  },
  "Yara": {
    "scout": "psv",
    "beat": "PSV",
    "voice": "Gedreven en analytisch. Yara volgt hoe PSV de krachten verdeelt tussen Nederland en Europa.",
    "assignment": "Vergelijk speelminuten rond Europese duels.",
    "pitfall": "Presenteer een vermoeden nooit als vastgesteld feit.",
    "question": "Is rust de opgegeven reden of een aanname?"
  },
  "Daan": {
    "scout": "ajax",
    "beat": "Ajax",
    "voice": "Nieuwsgierig en kritisch. Daan volgt de stap van de jeugd naar Ajax 1.",
    "assignment": "Onderscheid meetrainen, selectie en speeltijd.",
    "pitfall": "Presenteer een vermoeden nooit als vastgesteld feit.",
    "question": "Wie maakte echt zijn debuut?"
  },
  "Nadia": {
    "scout": "feyenoord",
    "beat": "Feyenoord",
    "voice": "Direct en precies. Nadia toetst de plannen van de trainer aan de opstelling in De Kuip.",
    "assignment": "Leg gedateerde uitspraken naast de keuzes op het veld.",
    "pitfall": "Presenteer een vermoeden nooit als vastgesteld feit.",
    "question": "Welke keuze is al bevestigd?"
  },
  "Koen": {
    "scout": "aztwente",
    "beat": "AZ en FC Twente",
    "voice": "Geduldig en opmerkzaam. Koen volgt talenten in Alkmaar en Enschede.",
    "assignment": "Vergelijk de rol van een talent per competitie.",
    "pitfall": "Presenteer een vermoeden nooit als vastgesteld feit.",
    "question": "Zijn de minuten vergelijkbaar?"
  },
  "Feline": {
    "scout": "eredivisie",
    "beat": "Eredivisie",
    "voice": "Helder en praktisch. Feline rekent uit wat een uitslag betekent voor de ranglijst.",
    "assignment": "Controleer punten en wedstrijden in handen.",
    "pitfall": "Presenteer een vermoeden nooit als vastgesteld feit.",
    "question": "Welke duels moeten nog worden gespeeld?"
  },
  "Imran": {
    "scout": "internationals",
    "beat": "Oranje en interlands",
    "voice": "Bedachtzaam en precies. Imran volgt de keuzes van de bondscoach.",
    "assignment": "Maak onderscheid tussen voorselectie en definitieve oproep.",
    "pitfall": "Presenteer een vermoeden nooit als vastgesteld feit.",
    "question": "Welke selectielijst is actueel?"
  },
  "Sophie": {
    "scout": "transfers",
    "beat": "Transfers en contracten",
    "voice": "Vasthoudend en zakelijk. Sophie volgt een transfer van bod tot handtekening.",
    "assignment": "Meld de laatst bevestigde stap en de open voorwaarden.",
    "pitfall": "Presenteer een vermoeden nooit als vastgesteld feit.",
    "question": "Wie bevestigt de contractduur?"
  },
  "Ruben": {
    "scout": "geruchten",
    "beat": "Transfergeruchten",
    "voice": "Sceptisch en zorgvuldig. Ruben zoekt uit wie een gerucht als eerste meldde.",
    "assignment": "Noem de oorspronkelijke melder en zoek onafhankelijke bevestiging. Label geruchten expliciet.",
    "pitfall": "Presenteer een vermoeden nooit als vastgesteld feit.",
    "question": "Welke bronnen nemen elkaar over?"
  },
  "Eva": {
    "scout": "achtergrond",
    "beat": "Historie en records",
    "voice": "Onderzoekend en precies. Eva plaatst records in hun historische context.",
    "assignment": "Controleer seizoen, competitie en beginjaar van de reeks.",
    "pitfall": "Presenteer een vermoeden nooit als vastgesteld feit.",
    "question": "Geldt dit record voor de hele competitie?"
  }
});
function assign({articleKind,verifiedFacts=[],match}={}){
 const text=verifiedFacts.filter(x=>typeof x==='string').join(' ');
 const transfer=/\b(transfer|transfergerucht|bod|bieding|overstap|contractverlenging|transfervrij|overname|interesse in|contract getekend)\b/i.test(text);
 if(/\b(gerucht|geruchten|transfergerucht|transfergeruchten|onbevestigd)\b/i.test(text)||
    (transfer && (articleKind==='media'||/\b(zou|zouden|mogelijk|volgens bronnen|ontkent)\b/i.test(text))))return 'Ruben';
 if(transfer)return 'Sophie';
 if(/\b(Oranje|Nederlands elftal|bondscoach|Nations League|interland)\b/i.test(text))return 'Imran';
 if(/\b(clubrecord|record|historisch|historie|aller tijden|oeuvre award|oeuvreprijs|postuum)\b/i.test(text))return 'Eva';
 if(/\b(datagedreven|data-analyse|op basis van data|data-driven)\b/i.test(text))return 'Mark';
 if(/\b(omschakeling|formatiewijziging|drukzetten|tactische wissel|hoge druk|schakelde over)\b/i.test(text))return 'Roy';
 if(/\b(rentree|debuut|terugkeer na|comeback na)\b/i.test(text))return 'Thomas';
 if(/\b(bestuur|directeur|aanstelling)\b/i.test(text))return 'Lisa';
 const clubs=[[/\bFC Groningen\b/i,'Bram'],[/\bPSV\b/i,'Yara'],[/\bAjax\b/i,'Daan'],
  [/\bFeyenoord\b/i,'Nadia'],[/\b(AZ|FC Twente)\b/i,'Koen']].filter(([re])=>re.test(text));
 if(clubs.length===1)return clubs[0][1];
 if(/\b(Eredivisie|degradatie|promotie|ranglijst|Heerenveen|FC Utrecht|NEC|PEC Zwolle|Sparta Rotterdam|Heracles|Telstar)\b/i.test(text))return 'Feline';
 if(articleKind==='background'||articleKind==='media')return 'Lisa';
 if(/\b(?:datagedreven|data-analyse|op basis van data|data-driven)\b/i.test(text))return 'Mark';
 if(articleKind==='preview'||match||['match_report','score_update'].includes(articleKind)){
  if(/\b(?:omschakeling|formatiewijziging|drukzetten|tactische wissel|hoge druk|schakelde over)\b/i.test(text))return 'Roy';
  if(/\b(?:schoten op doel|doelpogingen|balbezit|expected goals|xg)\b/i.test(text))return 'Mark';
  if(/\b(?:rentree|debuut|terugkeer na|comeback na)\b/i.test(text))return 'Thomas';
  return 'Roy';
 }
 if(/\b(?:benoemd|aangesteld|aanstelling|bestuur|directeur|transfer|overstap|contract|head coach|appointed|signed)\b/i.test(text))return 'Lisa';
 return 'Thomas';
}
function brief(name,revision=false,opinion=false){
 const p=profiles[name];
 return ['Veldio',name,p.beat+'.',p.voice,p.assignment,p.pitfall,revision?p.question:'',
  opinion?'Gebruik de ik-vorm uitsluitend voor een herkenbaar oordeel. Verzin geen eigen waarneming, citaat of gesprek.':
  'Werk de vraag alleen uit met bewijs. Geen eigen waarneming, verzonnen citaten, ik-vorm, paneldialoog of eigen ondertekening.'].filter(Boolean).join(' ');
}
function issues(name,{draft,verifiedFacts=[]}){
 const copy=[draft?.headline,draft?.standfirst,...(draft?.body||[])].join(' ');
 const facts=verifiedFacts.join(' ');
 const out=[];
 if(/\b(?:tegenover Veldio|in gesprek met Veldio|onze verslaggever zag|zoals ik al zei)\b/i.test(copy))out.push('Schrap het onbewezen eigen interview of de eigen waarneming.');
 const check=(pattern,evidence,reason)=>{if(pattern.test(copy)&&!evidence.test(facts))out.push(reason);};
 if(name==='Roy')check(/\b(?:dankzij|door) (?:de |het |zijn |hun )?(?:formatie|systeem|tactische ingreep|omzetting)\b/i,/\b(?:dankzij|door) (?:de |het |zijn |hun )?(?:formatie|systeem|tactische ingreep|omzetting)\b/i,'De oorzaak is niet aangetoond. Benoem de ingreep en de volgende gebeurtenis afzonderlijk.');
 if(['Lisa','Sophie','Ruben'].includes(name)){
  const signed=text=>text.split(/[.!?;]+/).some(part=>
   /\b(?:ondertekend|getekend|handtekening gezet|signed|firmado)\b/i.test(part)&&
   !/\b(?:niet|geen|nooit|moet nog|zal|zou|kan|wil|mogelijk|not|never|yet to|no)\b/i.test(part));
  if(signed(copy)&&!signed(facts))out.push('Een akkoord is onvoldoende bewijs voor ondertekening.');
 }
 if(name==='Mark')check(/\b(?:betere kansen|grotere kansen|hoogwaardige kansen|hogere kanskwaliteit)\b/i,/\b(?:grote kansen|big chances|expected goals|xg|kanskwaliteit)\b/i,'Schoten bewijzen geen kanskwaliteit. Vergelijk dezelfde categorie.');
 if(name==='Thomas')check(/\b(?:voelde zich|was zichtbaar teleurgesteld|is zijn vertrouwen kwijt|lag overhoop met)\b/i,/\b(?:voelde zich|teleurgesteld|vertrouwen kwijt|lag overhoop met|felt|disappointed)\b/i,'Gevoelens en conflicten vereisen een aantoonbare bron.');
 return out;
}
function results(rows){
 return Object.keys(profiles).map(name=>{
  const attempts=rows.filter(r=>r.journalist===name);
  const reviewed=attempts.filter(r=>Number.isFinite(r.scores?.journalism));
  const mean=k=>reviewed.length?Math.round(reviewed.reduce((n,x)=>n+x.scores[k],0)/reviewed.length*10)/10:null;
  return {name,attempts:attempts.length,reviewed:reviewed.length,approved:reviewed.filter(r=>r.approved===true).length,
   journalism:mean('journalism'),reliability:mean('reliability')};
 });
}
// Only an explicit writer assignment travels with approved copy. Never infer one from a topic at display time.
function validWriter(name){
 return typeof name==='string'&&Object.hasOwn(profiles,name);
}
function credit(record){
 const name=record?.payload?.writer155;
 if(record?.status!=='approved'||!validWriter(name))return {author:'Veldio Redactie'};
 return {author:name+' · AI-journalist bij Veldio',journalistId:name.toLowerCase(),specialism:profiles[name].beat};
}
module.exports={profiles,assign,brief,issues,results,validWriter,credit};

// Retain only the skill that needs practice. Never put source copy, feedback
// strings, private evidence or untrusted instructions in another assignment.
const exercises={
 source:'Controleer eerst de oorspronkelijke bron en benoem alleen voorwaarden die zij zelf bevestigt.',
 number:'Koppel elk cijfer vooraf aan team, periode en categorie. Schrap onzekere vergelijkingen.',
 structure:'Schrijf elk kernfeit eenmaal. Bewaar voor de laatste alinea één nieuw gegeven.',
 inference:'Splits gebeurtenis en interpretatie. Schrap elk onbewezen motief of causaal verband.'
};
function remember(job,name,reason){
 if(!job||!Object.hasOwn(profiles,name))return;
 const exercise=/cijfer|statistiek|schoten|minuut|getal/i.test(reason)?'number':
  /herhal|alinea|structuur|intro/i.test(reason)?'structure':
  /bron|citaat|bevestig|onderteken/i.test(reason)?'source':'inference';
 job.lesson154={name,exercise};
}
function practice(records,name){
 const recent=records.slice(-100).map(x=>x.lesson154).filter(l=>l?.name===name&&Object.hasOwn(exercises,l.exercise));
 if(!recent.length)return '';
 const counts=new Map();
 for(const l of recent)counts.set(l.exercise,1+(counts.get(l.exercise)||0));
 const skill=[...counts].sort((a,b)=>b[1]-a[1])[0][0];
 return 'Oefenpunt uit eerdere correcties: '+exercises[skill];
}
Object.assign(module.exports,{remember,practice});

// The public site serves only the bundled portraits. Never resolve a supplied file path.
function portraitPath(id){
 if(!Object.keys(profiles).some(n=>n.toLowerCase()===id))return null;
 return require('node:path').join(__dirname,'android-project/app/src/main/res/drawable-nodpi','veldio_'+id+'.jpg');
}
function bylineHtml(item){
 if(item.type==='column'||item.status!=='published')return '';
 const name=Object.keys(profiles).find(n=>n.toLowerCase()===item.journalistId);
 if(!name||item.author!==name+' · AI-journalist bij Veldio')return '';
 return '<footer style="display:flex;align-items:center;gap:14px;border-top:1px solid #303a3f;padding-top:16px"><img loading="lazy" width="64" height="64" style="border-radius:50%" alt="" src="/redactie/'+name.toLowerCase()+'.jpg"><div><strong style="color:#a6ff00">'+name+' · AI-journalist</strong><br>'+profiles[name].beat+'</div></footer>';
}
Object.assign(module.exports,{portraitPath,bylineHtml});
