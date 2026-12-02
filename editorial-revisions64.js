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

module.exports = { apply, archiveAndReplace, prepare, registrationMatches };
