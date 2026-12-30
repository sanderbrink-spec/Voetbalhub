'use strict';

const { contentHash } = require('./article-covers');
const { draftIssues, matchSourceStyleIssues } = require('./editorial-desk-model');
const { audit } = require('./editorial-facts');
const { headlineContradictions } = require('./editorial-quality');
const { verifiedIncidentCoverageIssues } = require('./editorial-match-guidance133');
const { halfTimeNarrativeIssues } = require('./editorial-chronology139');
const revisions = require('./editorial-evidence/reviewed-revisions64.json');
const incidentRevisions = require('./editorial-evidence/reviewed-revisions71.json');
const copyRevisions = require('./editorial-evidence/reviewed-revisions96.json');
const vikingScore = require('./editorial-evidence/viking-score-20261208.json');
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' });
const factChecks = { resultVerified: true, namesVerified: true, dateVerified: true, timelineVerified: true };

function sameScore(a, b) {
 return a?.home === b.home && a?.away === b.away;
}

function registrationMatches(row, fixture) {
 const { match, registration } = row;
 const expectedGoals = registration.goalTimeline;
 return fixture?.id === row.matchId && fixture.status === 'FT' &&
  fixture.competition === 'eredivisie' && fixture.resultSource === 'Sportmonks Football API' &&
  fixture.date === registration.date && day.format(new Date(fixture.date)) === match.playedAt &&
  fixture.round === registration.round && fixture.home?.name === match.homeTeam &&
  fixture.away?.name === match.awayTeam && sameScore(fixture.goals, { home: match.homeScore, away: match.awayScore }) &&
  sameScore(fixture.halfTime, registration.halfTime) &&
  (expectedGoals.length === 0 || (fixture.goalTimeline?.length === expectedGoals.length &&
   expectedGoals.every((event, index) => Object.entries(event).every(([key, value]) =>
    fixture.goalTimeline[index][key] === value))));
}

function prepare(previous, row, fixture, updatedAt) {
 if (previous.status !== 'published' || previous.id !== row.id || previous.matchId !== row.matchId ||
     previous.category !== row.category || contentHash(previous) !== row.previousCopy ||
     !Object.entries(row.match).every(([key, value]) => previous.match?.[key] === value))
  throw Error('De opgeslagen versie verschilt van de beoordeelde versie.');
 if (!registrationMatches(row, fixture)) throw Error('De actuele Sportmonks-registratie bevestigt de revisie niet.');

 const { draft, verifiedFacts, sources } = row;
 const payload = { match: row.match, articleKind: 'match_report', verifiedFacts, sources, factChecks, draft };
 const issues = [...draftIssues(draft), ...audit(payload), ...halfTimeNarrativeIssues(payload, draft)];
 if (copyRevisions.includes(row)) issues.push(...matchSourceStyleIssues(payload));
 if (incidentRevisions.includes(row) || copyRevisions.includes(row)) issues.push(...verifiedIncidentCoverageIssues(payload,draft));
 if (headlineContradictions(draft)) issues.push('Tegenstrijdige kop.');
 if (issues.length) throw Error(issues.join(' '));

 const next = { ...previous, ...draft, verifiedFacts, sources, articleKind: payload.articleKind,
  updatedAt, correctionNote: 'Wedstrijdverslag herzien na vergelijking met de wedstrijdgegevens en openbare wedstrijdbronnen.' };
 delete next.compactVerified;
 return next;
}

// Validate the exact old content, then retain the full prior article atomically with the change.
const writeRevision = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] or redis.call('EXISTS', KEYS[2]) == 1 then return 0 end
redis.call('MSET', KEYS[2], ARGV[1], KEYS[1], ARGV[2])
return 1
`;

function archiveAndReplace(client,key,history,previous,next) {
 return client.eval(writeRevision,{keys:[key,history],arguments:[previous,JSON.stringify(next)]});
}

async function apply(client, getFixtures, logger = console) {
 if(client.isReady===true){
  try{await require('./editorial-corrections148').apply(client,archiveAndReplace,logger);}catch(error){logger.warn('148 correctie uitgesteld',error.message);}
  try{await require('./editorial-draw146').apply(client,archiveAndReplace);}
  catch(error){logger.warn('Correctie Everton-City niet toegepast:',error.message);}
 }
 await correctVikingScore(client, logger);
 await correctPhase137Audit(client, logger);
 await correctMeilinkContract(client, logger);
 await correctCoventryReport(client, logger);
 await correctKlassiekerReport(client, logger);
 await correctHonoraryMembership(client, logger);
 const pending = [];
 for (const row of [...revisions, ...incidentRevisions, ...copyRevisions]) {
  const key = 'article:' + row.id;
  const version = copyRevisions.includes(row) ? 96 : incidentRevisions.includes(row) ? 71 : 64;
  const history = 'article-revision:' + version + ':' + row.id;
  const [raw, prior] = await client.mGet([key, history]);
  if (raw && !prior) pending.push({ row, key, history, raw, version });
 }
 if (!pending.length) return;
 const fixtures = await getFixtures();
 for (const { row, key, history, raw, version } of pending) {
  let next;
  try {
   next = prepare(JSON.parse(raw), row, fixtures.find(f => f.id === row.matchId), new Date().toISOString());
  } catch (error) {
   logger.warn('Editorial revision '+version+' held:', row.matchId, error.message);
   continue;
  }
  const written = await archiveAndReplace(client,key,history,raw,next);
  if (written) logger.info('Editorial revision '+version+' applied:', row.matchId);
 }
}

const phase137AuditCorrections = [
 {
  id:'03dc498f-3bab-54c5-a138-10e535bde334', marker:'Manchester City kwam op voorsprong in de 28e minuut', image:true,
  draft:{
   headline:'Fernández en Haaland bezorgen Manchester City broodnodige zege',
   standfirst:'Manchester City maakte tegen Leeds United voor rust het verschil en beëindigde met een 2-0-zege een competitieloze reeks die sinds half oktober duurde.',
   body:[
    'Leeds zette Manchester City in het eerste kwartier onder druk, maar de thuisploeg bleef overeind. Daarna nam City het initiatief over. Enzo Fernández opende in de 28e minuut de score en maakte daarmee zijn tweede doelpunt in twee wedstrijden.',
    'Erling Haaland verdubbelde de voorsprong in de 40e minuut. Voor de spits had die treffer extra betekenis: hij klom naar de tweede plaats op de eeuwige topscorerslijst van Manchester City en bereikte ook de top twintig van de Premier League.',
    'Na rust hoefde City niet meer te forceren. Leeds zocht naar aansluiting, maar de thuisploeg hield stand en pakte voor het eerst sinds half oktober weer drie punten in de competitie. De 2-0 was daardoor meer dan een zakelijke zege: City doorbrak een lange competitiedip met een gecontroleerde wedstrijd en een clean sheet.'
   ]
  },
  facts:['Manchester City behaalde zijn eerste Premier League-zege sinds half oktober.','Enzo Fernández maakte zijn tweede doelpunt in twee wedstrijden.','Manchester City bleef in het eerste kwartier tegen de druk van Leeds United overeind.','Erling Haaland klom met zijn doelpunt naar de tweede plaats op de topscorerslijst aller tijden van Manchester City en naar de top twintig van de Premier League.'],
  sources:[{url:'https://www.mancity.com/matchday/fixtures/mens/2026/premier-league/man-city-v-leeds-2-dec-2026'},{url:'https://www.skysports.com/football/man-city-vs-leeds/report/559571'}],
  correctionNote:'Wedstrijdsamenhang en sportieve betekenis toegevoegd op basis van de officiële clubregistratie en een onafhankelijk wedstrijdverslag.'
 },
 {
  id:'cb5dc5d6-f213-5f49-a681-77a2eecb1b2a', marker:'brak Bradley Barcola in blessuretijd', image:true,
  draft:{
   headline:'Barcola bezorgt Liverpool in slotseconden zege op Sunderland',
   standfirst:'Bradley Barcola besliste een moeizaam duel op Anfield in de 95e minuut, nadat Sunderland de vroege voorsprong van Liverpool voor rust had weggepoetst.',
   body:[
    'Liverpool leek na negen minuten op weg naar een rustige avond. Victor Muñoz vond Florian Wirtz in het strafschopgebied en de Duitser wipte de bal over doelman Robin Roefs. De treffer bleef staan na een VAR-controle op de voorafgaande actie.',
    'Sunderland liet zich niet wegdrukken. Trai Hume brak door het centrum en legde af op Wilson Isidor, wiens lage schot in de 33e minuut via de handen van Alisson binnenviel. Daardoor ging Liverpool ondanks de sterke start met een gelijke stand de rust in.',
    'Na een vlak begin van de tweede helft greep trainer Andoni Iraola in. Hij bracht Barcola, Milos Kerkez en Alexis Mac Allister tegelijk. Liverpool voerde de druk daarna op via standaardsituaties en afstandsschoten, maar Sunderland hield tot diep in blessuretijd stand.',
    'De beslissing kwam alsnog in de 95e minuut. Een schot van Mac Allister werd van richting veranderd en belandde bij de vrijstaande Barcola, die van dichtbij de 2-1 binnenschoof. Daarmee werd juist een invaller de beslissende schakel in een wedstrijd waarin Liverpool lang naar een opening moest zoeken.'
   ]
  },
  facts:['Victor Muñoz gaf de pass op Florian Wirtz bij de 1-0 in minuut 9. Florian Wirtz wipte de bal over doelman Robin Roefs.','De 1-0 van Florian Wirtz bleef staan na een VAR-controle.','Trai Hume gaf de pass op Wilson Isidor bij de 1-1 in minuut 33.','Andoni Iraola bracht Bradley Barcola, Milos Kerkez en Alexis Mac Allister tegelijk in minuut 62.','In de 95e minuut werd een schot van Alexis Mac Allister van richting veranderd, waarna Bradley Barcola van dichtbij de 2-1 maakte.'],
  sources:[{url:'https://www.liverpoolfc.com/news/match-report-sunderland-anfield-premier-league-barcola'},{url:'https://www.liverpoolfc.com/matches/mens-team/liverpool-v-sunderland-english-premier-league-20261202'}],
  correctionNote:'Afwijkende schotstatistieken verwijderd en het geverifieerde wedstrijdverloop herbouwd met de officiële wedstrijdbronnen.'
 },
 {
  id:'11021c8b-8f84-4c2e-92b1-84e94fb48a51', marker:'OH Leuven bevestigt dat Kuyt het stokje overneemt',
  draft:{
   headline:'OH Leuven kiest met Kuijt voor ervaring én herstel tot 2028',
   standfirst:'Dirk Kuijt volgt Timmy Simons op bij OH Leuven. De nummer veertien van België bindt de Nederlandse trainer tot juni 2028.',
   body:[
    'OH Leuven heeft Dirk Kuijt aangesteld als nieuwe hoofdtrainer. De 46-jarige Nederlander tekent tot juni 2028 en volgt Timmy Simons op, die eerder naar KRC Genk vertrok.',
    'Kuijt stapt in bij de nummer veertien van de Jupiler Pro League. Onder tijdelijk eindverantwoordelijke Jamath Shoffner verloor OH Leuven van Anderlecht en speelde de club gelijk tegen Kortrijk. De opdracht is duidelijk: de stabielere reeks van vóór die twee wedstrijden herstellen en afstand nemen van de onderste plaatsen.',
    'Voor Kuijt is het zijn tweede trainersfunctie in België. Met Beerschot werd hij kampioen in de Challenger Pro League. Daarna werkte hij bij FC Dordrecht en dit seizoen als assistent bij Fenerbahçe, waar hij na het vertrek van Ismail Kartal ook twee duels als interim-hoofdtrainer leidde.',
    'Leuven kiest dus niet alleen voor zijn naam als voormalig international, maar voor een trainer die promotie, degradatiedruk en verschillende rollen inmiddels van dichtbij kent. Het contract tot 2028 geeft hem tijd, terwijl de positie op de ranglijst direct resultaat vraagt.'
   ]
  },
  facts:['De 46-jarige Dirk Kuijt werd door OH Leuven aangesteld als opvolger van Timmy Simons, die naar KRC Genk vertrok.','OH Leuven stond bij de aanstelling van Dirk Kuijt veertiende in de Jupiler Pro League.','Jamath Shoffner nam tijdelijk de taken van Timmy Simons over; OH Leuven verloor onder hem van Anderlecht en speelde gelijk tegen Kortrijk.','Dirk Kuijt werd met Beerschot kampioen in de Challenger Pro League. Daarna werkte hij bij FC Dordrecht.','Dirk Kuijt was dit seizoen assistent bij Fenerbahçe en leidde de ploeg na het vertrek van Ismail Kartal twee wedstrijden als interim-hoofdtrainer.'],
  sources:[{url:'https://www.vi.nl/nieuws/kuijt-keert-terug-in-belgie-en-gaat-aan-de-slag-bij-oh-leuven'},{url:'https://nos.nl/artikel/2641645-kuijt-vervolgt-trainersloopbaan-bij-oh-leuven-kort-na-vertrek-bij-fenerbahce'}],
  correctionNote:'Herhaling verwijderd en de opdracht, clubpositie en recente trainerservaring met twee onafhankelijke bronnen toegevoegd.'
 }
];

function auditMatchImage(article) {
 return {...article,imageUrl:'https://voetbalhub-redactie.onrender.com/editorial/veldio-arena.webp',imageSource:'Veldio · illustratie',imageCredit:'Veldio',imageRights:'cleared',imageAssetId:'neutral-arena49',imageCaption:'AI-sfeerillustratie van een gevuld fictief stadion; geen opname van de beschreven wedstrijd.',imageReview:{method:'manual-audit137',mode:'approved-library',pipelineVersion:137,generated:true,qualityTier:'contextual-illustration',imageKind:'report',stadiumOccupancy:'full',assetSha256:'9827c7dbb48ac6142389ba4c0edfb6084e876592ef97eb771e2559f7af5ccc4a',kitVerified:true,playerIdentityVerified:true,aiDisclosureVerified:true,clubs:[]}};
}

async function correctPhase137Audit(client, logger) {
 for (const row of phase137AuditCorrections) {
  const key='article:'+row.id, history='article-revision:137-audit:'+row.id;
  const [raw,prior]=await client.mGet([key,history]);
  if (!raw || prior) continue;
  const article=JSON.parse(raw);
  if (article.id!==row.id || article.status!=='published' || !article.body?.some(p=>p.includes(row.marker))) continue;
  const verifiedFacts=[...new Set([...(article.verifiedFacts||[]),...row.facts])];
  const sources=[...new Map([...(article.sources||[]),...row.sources].map(source=>[source.url,source])).values()];
  let corrected={...article,...row.draft,verifiedFacts,sources,factChecks,updatedAt:new Date().toISOString(),correctionNote:row.correctionNote};
  if (row.image) corrected=auditMatchImage(corrected);
  const issues=[...draftIssues(row.draft),...audit({...corrected,draft:row.draft,verifiedFacts})];
  if (article.articleKind==='match_report') issues.push(...halfTimeNarrativeIssues(corrected,row.draft),...verifiedIncidentCoverageIssues(corrected,row.draft));
  if (issues.length) throw Error('Fase 137-auditcorrectie geblokkeerd voor '+row.id+': '+issues.join(' '));
  if (await archiveAndReplace(client,key,history,raw,corrected)) logger.info('Fase 137-auditcorrectie gepubliceerd:',row.id);
 }
}

async function correctCoventryReport(client, logger) {
 const id = 'a9dfcecb-5e0d-5913-aa17-b8939022331c';
 const key = 'article:' + id;
 const history = 'article-revision:136-coventry:' + id;
 const [raw, prior] = await client.mGet([key, history]);
 if (!raw || prior) return;
 const article = JSON.parse(raw);
 if (article.id !== id || article.status !== 'published' || article.articleKind !== 'match_report' ||
     article.match?.homeTeam !== 'Coventry City' || article.match?.awayTeam !== 'Ipswich Town' ||
     article.match?.playedAt !== '2026-12-01' ||
     !article.body?.some(paragraph => paragraph.includes('21 schoten waarvan 8 op doel'))) return;
 const draft = {
  headline: 'Thomas-Asante bezorgt Coventry met dubbelslag zege op Ipswich',
  standfirst: 'Brandon Thomas-Asante scoorde vlak voor rust en in de slotfase bij de 2-0-zege van Coventry City op Ipswich Town.',
  body: [
   'Coventry kreeg voor rust meerdere mogelijkheden via Thomas-Asante. De aanvaller kopte eerst naast en zag daarna een kopbal gestopt. In de 42e minuut viel de bal voor zijn voeten in het strafschopgebied en schoot hij de 1-0 binnen.',
   'Na rust zocht Ipswich naar de gelijkmaker. Julio Enciso schoot na een terugspeelbal van Jack Clarke naast. Coventry hield stand en besliste het duel in de 88e minuut, toen Thomas-Asante een teruggekopte bal controleerde en de 2-0 maakte.',
   'Voor Thomas-Asante waren het zijn eerste doelpunten in de Premier League. Coventry boekte daarmee zijn vierde overwinning in vijf thuiswedstrijden.'
  ]
 };
 const verifiedFacts = [...article.verifiedFacts,
  'Brandon Thomas-Asante kopte voor rust eenmaal naast en zag een andere kopbal gestopt.',
  'In minuut 42 viel de bal voor Brandon Thomas-Asante in het strafschopgebied en schoot hij Coventry City naar 1-0.',
  'Julio Enciso schoot na een terugspeelbal van Jack Clarke naast.',
  'In minuut 88 controleerde Brandon Thomas-Asante een teruggekopte bal en maakte hij de 2-0.',
  'Dit waren de eerste doelpunten van Brandon Thomas-Asante in de Premier League.',
  'Coventry City boekte zijn vierde overwinning in vijf thuiswedstrijden.'
 ];
 const sources = [...article.sources,
  {url:'https://www.premierleague.com/en/news/4778350/coventry-2-town-0'},
  {url:'https://www.flashscore.info/match/football/coventry-GOvB22xg/ipswich-thqhB2MB/'}
 ];
 const nextArticle = {...article, ...draft, verifiedFacts, sources, factChecks, updatedAt:new Date().toISOString(),
  correctionNote:'Het eerdere verslag somde hoofdzakelijk wedstrijdcijfers op. De geverifieerde kansen, doelpunten en sportieve betekenis zijn toegevoegd.'};
 const issues = [...draftIssues(draft), ...audit({...nextArticle, draft, verifiedFacts}),
  ...halfTimeNarrativeIssues(nextArticle,draft), ...verifiedIncidentCoverageIssues(nextArticle,draft)];
 if (issues.length) throw Error('Correctie Coventry-Ipswich geblokkeerd: ' + issues.join(' '));
 const written = await archiveAndReplace(client,key,history,raw,nextArticle);
 if (written) logger.info('Correctie Coventry-Ipswich gepubliceerd.');
}

async function correctKlassiekerReport(client, logger) {
 const id = '2332f397-87cc-5449-a262-3e118a6736f6';
 const key = 'article:' + id;
 const history = 'article-revision:136-klassieker:' + id;
 const [raw, prior] = await client.mGet([key,history]);
 if (!raw || prior) return;
 const article = JSON.parse(raw);
 if (article.id !== id || article.status !== 'published' || article.articleKind !== 'match_report' ||
     article.match?.homeTeam !== 'Feyenoord' || article.match?.awayTeam !== 'Ajax' ||
     article.match?.playedAt !== '2026-11-29' || !article.body?.some(p=>p.includes('het enige noemenswaardige incident'))) return;
 const draft = {
  headline:'Paes stopt strafschop van Ferri en houdt Ajax naast Feyenoord',
  standfirst:'Een redding van Maarten Paes voorkwam dat Feyenoord na rust op voorsprong kwam. De Klassieker eindigde in 1-1.',
  body:[
   'Julian Brandt had voor rust een aandeel in beide doelpunten. In de vierde minuut rondde hij een pass van Steven Berghuis af. In de achtste minuut leverde hij de bal in bij Luciano Valente, die vanaf de rand van het strafschopgebied gelijkmaakte.',
   'Na de pauze kreeg Feyenoord de gelegenheid om voor het eerst op voorsprong te komen. Lucas Rosa maakte in het strafschopgebied een overtreding op Charles Vanhoutte. Nacho Ferri miste in de 67e minuut de strafschop toen Paes zijn inzet keerde.',
   'Ook Ajax zocht in de slotfase nog de winst. Marcos Leonardo, Rayane Bounida en Dies Janse probeerden het van afstand. Geen van drieën kreeg de bal voorbij de doelman.'
  ]
 };
 const verifiedFacts=[...article.verifiedFacts,
  'De Klassieker eindigde in 1-1. Julian Brandt opende de score na een pass van Steven Berghuis. Hij speelde de bal vervolgens in bij Luciano Valente, die vanaf de rand van het strafschopgebied scoorde.',
  'Lucas Rosa maakte een overtreding op Charles Vanhoutte in het strafschopgebied. Maarten Paes stopte de strafschop van Nacho Ferri.',
  'Marcos Leonardo, Rayane Bounida en Dies Janse schoten in de slotfase van afstand zonder te scoren.'];
 const issues = [...require('./editorial-facts').evidenceIssues(draft,verifiedFacts,article.match),
  ...halfTimeNarrativeIssues({...article,verifiedFacts},draft),...verifiedIncidentCoverageIssues({...article,verifiedFacts},draft)];
 if (issues.length) throw Error('Correctie Klassieker geblokkeerd: '+issues.join(' '));
 const next={...article,...draft,verifiedFacts,sources:[...article.sources,{url:'https://english.ajax.nl/articles/no-winner-between-feyenoord-and-ajax'}],
  updatedAt:new Date().toISOString(),correctionNote:'Het eerdere verslag noemde de strafschop zonder grond het enige noemenswaardige incident na rust. Het wedstrijdverloop is aangevuld.'};
 if (await archiveAndReplace(client,key,history,raw,next)) logger.info('Correctie Klassieker gepubliceerd.');
}

async function correctMeilinkContract(client, logger) {
 const id = '4d772b20-db31-4641-999b-0bcf6e12d74b';
 const key = 'article:' + id;
 const history = 'article-revision:136-contract:' + id;
 const [raw, prior] = await client.mGet([key, history]);
 if (!raw || prior) return;
 const article = JSON.parse(raw);
 if (article.id !== id || article.status !== 'published' || article.articleKind !== 'announcement' ||
     article.sources?.[0]?.url !== 'https://fctwente.nl/nieuws/jip-meilink-tekent-contract-bij-fc-twente' ||
     !article.standfirst?.includes('aanvaller Jip Meilink')) return;
 const draft = {
  headline: 'FC Twente legt eigen jeugdspeler Jip Meilink vast na Europees debuut',
  standfirst: 'De negentienjarige verdediger Jip Meilink heeft bij FC Twente getekend tot medio 2028. De club heeft een optie voor nog een seizoen.',
  body: [
   'Meilink begon bij Rigtersbleek in Enschede en doorliep daarna de jeugdopleiding van FC Twente. In oktober maakte hij zijn debuut voor het eerste elftal.',
   'Dat debuut kwam in de Conference League tegen Lincoln Red Imps. In de slotfase nam hij de plaats van Robin Pröpper in.'
  ]
 };
 const verifiedFacts = [...article.verifiedFacts,
  'De negentienjarige verdediger Jip Meilink speelde bij Rigtersbleek in Enschede en doorliep de jeugdopleiding van FC Twente.',
  'Jip Meilink maakte in oktober zijn Europees debuut voor het eerste elftal van FC Twente. Tegen Lincoln Red Imps verving hij in de slotfase Robin Pröpper in de Conference League.'];
 const sources = [...article.sources, {url:'https://www.vi.nl/nieuws/na-europees-debuut-een-profcontract-fc-twente-legt-talentvolle-verdediger-vast'}];
 const issues = require('./editorial-facts').evidenceIssues(draft,verifiedFacts);
 if (issues.length) throw Error('Correctie Meilink geblokkeerd: '+issues.join(' '));
 const next = {...article,...draft,verifiedFacts,sources,updatedAt:new Date().toISOString(),
  correctionNote:'Meilink is verdediger en had voor de contractondertekening al zijn debuut gemaakt.'};
 if (await archiveAndReplace(client,key,history,raw,next)) logger.info('Correctie spelerspositie Jip Meilink gepubliceerd.');
}

async function correctHonoraryMembership(client, logger) {
 const id = 'e91cc5d6-9330-4470-b187-eb1293a74199';
 const key = 'article:' + id;
 const history = 'article-revision:97E:' + id;
 const [raw, prior] = await client.mGet([key, history]);
 if (!raw || prior) return;
 const article = JSON.parse(raw);
 if (article.id !== id || article.status !== 'published' || article.articleKind !== 'announcement' ||
     article.sources?.[0]?.url !== 'https://fctwente.nl/nieuws/koen-groenewold-benoemd-tot-erelid-fc-twente' ||
     !article.body?.some(paragraph => paragraph.includes('Onder zijn leiding en samen met medewerkers')) ||
     !article.verifiedFacts?.some(fact => fact.startsWith('Onder leiding van Dennis Schipper bezocht Groenewold')))
  return;
 const draft = {
  headline: article.headline,
  standfirst: 'FC Twente heeft Koen Groenewold tot erelid benoemd. Algemeen directeur Dominique Scholten reikte hem de gouden speld uit.',
  body: [
   'Groenewold trad in juni 2016 toe tot de raad van commissarissen. FC Twente maakte op 13 november bekend dat hij afscheid had genomen en eerde hem voor zijn jarenlange inzet.',
   'Na de degradatie in 2018 kreeg Groenewold een andere taak. Toen de directie en een aantal commissarissen vertrokken, werd hij benoemd tot gedelegeerd statutair bestuurder.',
   'Onder leiding van Dennis Schipper ging Groenewold met clubmedewerkers langs bij sponsoren. Uit die gesprekken kwamen volgens FC Twente de Noabers en de Ambassadeurs voort. Hun investeringen hielpen de club samen met steun van de gemeente Enschede overeind te blijven.'
  ]
 };
 const verifiedFacts = [...article.verifiedFacts, 'FC Twente publiceerde het bericht op 13 november 2026.'];
 const issues = [...draftIssues(draft), ...audit({...article, draft, verifiedFacts})];
 if (issues.length) throw Error('Correctie FC Twente geblokkeerd: ' + issues.join(' '));
 const corrected = {...article, ...draft, verifiedFacts, updatedAt: new Date().toISOString(),
  correctionNote: 'Datum van het afscheid verduidelijkt en de leiding over de sponsorbezoeken correct toegeschreven aan Dennis Schipper.'};
 const written = await archiveAndReplace(client,key,history,raw,corrected);
 if (written) logger.info('Editorial revision 97E applied:', id);
}

function prepareVikingScore(previous, updatedAt) {
 const row = vikingScore;
 if (previous?.id !== row.id || previous.matchId !== row.matchId || previous.status !== 'published' ||
     previous.articleKind !== 'score_update' || previous.match?.homeTeam !== row.match.homeTeam ||
     previous.match?.awayTeam !== row.match.awayTeam || previous.match?.playedAt !== row.match.playedAt ||
     previous.match?.homeScore !== row.previousScore.home || previous.match?.awayScore !== row.previousScore.away ||
     contentHash(previous) !== row.previousCopy) return null;
 const { draft, match, sources, verifiedFacts, correctionNote } = row;
 const payload = { draft, match, sources, verifiedFacts, factChecks, articleKind: previous.articleKind };
 const issues = [...draftIssues(draft), ...audit(payload), ...halfTimeNarrativeIssues(payload,draft)];
 if (issues.length) throw Error('Viking-scorecorrectie geblokkeerd: '+issues.join(' '));
 const next = {...previous,...draft,match,sources,verifiedFacts,updatedAt,correctionNote};
 // The automatic scores/examples belong to the overwritten copy.
 delete next.exemplarReviewHash;
 delete next.journalismScore;
 delete next.reliabilityScore;
 return next;
}
async function correctVikingScore(client, logger) {
 const key = 'article:'+vikingScore.id, history='article-revision:20261208-score:'+vikingScore.id;
 const [raw, prior] = await client.mGet([key,history]);
 if (!raw || prior) return;
 const next = prepareVikingScore(JSON.parse(raw),new Date().toISOString());
 if (next && await archiveAndReplace(client,key,history,raw,next)) logger.info('Viking-scorecorrectie gepubliceerd:',vikingScore.id);
}

module.exports = { apply, archiveAndReplace, prepare, registrationMatches, prepareVikingScore };
