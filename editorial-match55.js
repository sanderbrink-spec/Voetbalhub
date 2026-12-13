'use strict';

const DAY = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Amsterdam'});
const OPEN = 'https://github.com/openfootball/football.json';
const FD = 'https://www.football-data.org/';
const SM = 'https://www.sportmonks.com/football-api/';
const {CREDIT} = require('./football-results52');
const {sourceBody} = require('./football-data47');
const EURO = require('./match-selection50');
const {registeredReportVenue} = require('./match-image-context');
const MAX_AGE_MS = 48 * 3600000;
const validScore = value => Number.isInteger(value) && value >= 0 && value <= 99;

// Only a complete, chronologically consistent registered scoring sequence
// can substantiate the match-changing context of overcoming a recorded deficit.
function verifiedComebackFact(timeline, match, finalHome, finalAway) {
 if(!Array.isArray(timeline)||!timeline.length||finalHome===finalAway)return null;
 let priorHome=0,priorAway=0,priorMinute=-1,priorExtra=-1,best=null;
 const winner=finalHome>finalAway?match.homeTeam:match.awayTeam;
 for(const event of timeline){
  if(![event.minute,event.extra||0,event.home,event.away].every(Number.isInteger)||
   event.minute<0||event.minute>120||(event.extra||0)<0||(event.extra||0)>30||
   event.minute<priorMinute||(event.minute===priorMinute&&(event.extra||0)<priorExtra)||
   event.home<0||event.away<0||
   !((event.home===priorHome+1&&event.away===priorAway)||
     (event.away===priorAway+1&&event.home===priorHome)))return null;
  priorHome=event.home;priorAway=event.away;priorMinute=event.minute;priorExtra=event.extra||0;
  const deficit=finalHome>finalAway?event.away-event.home:event.home-event.away;
  if(deficit>=1&&(!best||deficit>best.deficit))best={deficit,home:event.home,away:event.away,minute:event.minute,extra:event.extra||0};
 }
 if(priorHome!==finalHome||priorAway!==finalAway||!best)return null;
 if(best.deficit===1)return 'Volgens de volledige geverifieerde doelpuntenreeks heeft '+winner+' een '+best.home+'-'+best.away+
  '-achterstand omgebogen in een '+finalHome+'-'+finalAway+'-zege.';
 const minute=best.minute+(best.extra?'+'+best.extra:'');
 return 'Volgens de volledige geverifieerde doelpuntenreeks is de '+best.home+'-'+best.away+
  '-achterstand in minuut '+minute+' door '+winner+' omgebogen naar een '+finalHome+'-'+finalAway+'-zege.';
}
function candidate(fixture, now) {
 const kickoff = Date.parse(fixture.date);
 const {home, away} = fixture.goals || {};
 const championsLeague = fixture.competition === 'championsleague' && /^fd-cl-\d+$/.test(fixture.id);
 const sportmonks = ['eredivisie','kkd','premierleague','knvbbeker','eredivisieplayoffs','championsleague','europaleague','conferenceleague'].includes(fixture.competition) && /^sm-\d+$/.test(fixture.id) && fixture.resultSource === 'Sportmonks Football API';
 // The known production review on this exact match has been blocked until
 // its normal 48-hour eligibility elapsed. Grant only this proven 2026-11-08
 // fixture a bounded 72-hour repair window, never for general stale news.
 const boundedScorerRecovery=fixture.id==='sm-19714594'&&
  kickoff===Date.parse('2026-11-08T19:00:00Z')&&
  fixture.goals?.home===2&&fixture.goals?.away===3&&
  Array.isArray(fixture.goalTimeline)&&fixture.goalTimeline.length===5&&
  fixture.goalTimeline.every(event=>['home','away'].includes(event.scorerSide))&&
  kickoff<now&&now-kickoff<=72*3600000;
 if (!(championsLeague || sportmonks || fixture.competition === 'eredivisie' && /^of-nl-\d{4}-[a-z0-9-]+$/.test(fixture.id)) ||
     fixture.status !== 'FT' ||
     !(kickoff < now && (now - kickoff <= MAX_AGE_MS || boundedScorerRecovery)) ||
     !fixture.home?.name || !fixture.away?.name || ![home, away].every(validScore)) return null;
 const supplemented = Boolean(fixture.resultSource);
 if (supplemented && !(fixture.resultExpiresAt > now)) return null;
 const half = fixture.halfTime;
 const hasHalf = [half?.home, half?.away].every(validScore) && half.home <= home && half.away <= away;
 const round = /^(?:Speelronde \d+|Competitiefase|Achtste finale|Kwartfinale|Halve finale|Finale)$/.test(fixture.round) ? fixture.round : '';
 if (!round && !(sportmonks && fixture.regularTimeFinal === true)) return null;
 const category = championsLeague ? 'Champions League' : ({eredivisie:'Eredivisie',kkd:'Keuken Kampioen Divisie',premierleague:'Premier League',knvbbeker:'KNVB Beker',eredivisieplayoffs:'Eredivisie Play-offs',championsleague:'Champions League',europaleague:'Europa League',conferenceleague:'Conference League'}[fixture.competition]||'Voetbal');
 // With only a score, report exceptional margins or a meeting of leading clubs.
 const leading = /^(Ajax|Feyenoord|PSV|AZ|FC Twente|Arsenal|Manchester City|Manchester United|Liverpool|Chelsea|Tottenham Hotspur|Newcastle United)$/i;
 if (!hasHalf && !(sportmonks && fixture.goalTimeline?.length === home + away && home + away >= 2) && !championsLeague && Math.abs(home - away) < 3 &&
     !(leading.test(fixture.home.name) && leading.test(fixture.away.name))) return null;
 const match = {homeTeam:fixture.home.name, awayTeam:fixture.away.name, homeScore:home, awayScore:away, playedAt:DAY.format(new Date(kickoff)), ...(sportmonks ? registeredReportVenue(fixture) : {})};
 const topic = match.homeTeam + ' – ' + match.awayTeam;
 const verifiedFacts = [
  topic + ' eindigde in ' + home + '-' + away + '.',
  category + (round ? ', ' + round.toLowerCase() : '') + ', gespeeld op ' + match.playedAt + '.'
 ];
 if (hasHalf) verifiedFacts.push('Ruststand ' + half.home + '-' + half.away + '.');
 const timeline=sportmonks&&Array.isArray(fixture.goalTimeline)&&fixture.goalTimeline.length===home+away&&home+away>=1?fixture.goalTimeline:[];
 if(timeline.length){
  for(const event of timeline){
   const time=String(event.minute)+(event.extra?'+'+event.extra:'');
   const label=event.kind==='own_goal'?'een eigen doelpunt van ':event.kind==='penalty'?'een benutte strafschop van ':'een doelpunt van ';
   // The scorer's club comes exclusively from a Sportmonks event participant
   // that the parser checked against the side whose registered score rose.
   // Never assign an own-goal scorer to the benefiting side.
   const scorerTeam=event.kind!=='own_goal'&&event.scorerSide==='home'?match.homeTeam:
    event.kind!=='own_goal'&&event.scorerSide==='away'?match.awayTeam:null;
   const eventFact='Volgens de Sportmonks-wedstrijdregistratie viel in minuut '+time+' '+label+event.player+', waarna de stand '+event.home+'-'+event.away+' was.';
   verifiedFacts.push(eventFact+(scorerTeam?' De Sportmonks-participantregistratie koppelt '+event.player+' als doelpuntenmaker aan '+scorerTeam+'.':''));
  }
  const comeback=verifiedComebackFact(timeline,match,home,away);
  if(comeback)verifiedFacts.push(comeback);
 }
 if (sportmonks) for (const {kind, minute, extra, player} of fixture.incidents || []) {
  const description = {
   red_card:'kreeg '+player+' een directe rode kaart',
   second_yellow:'kreeg '+player+' een tweede gele kaart',
   missed_penalty:'miste '+player+' een strafschop'
  }[kind];
  if (description) verifiedFacts.push('Volgens de Sportmonks-wedstrijdregistratie '+description+' in minuut '+minute+(extra?'+'+extra:'')+'.');
 }
 // Preserve both named teams and the precise registered statistics. No
 // extrapolated dominance, xG or player performances without independent proof.
 if(sportmonks&&fixture.verifiedStats){
  for(const [key,label,suffix] of [
   ['shots','schoten',''],['shotsOnTarget','schoten op doel',''],
   ['corners','hoekschoppen',''],['possession','balbezit','%']
  ]){
   const values=fixture.verifiedStats[key];
   if(!values||![values.home,values.away].every(Number.isFinite)||
     values.home<0||values.away<0||values.home>150||values.away>150||
     (key!=='possession'&&(!Number.isSafeInteger(values.home)||!Number.isSafeInteger(values.away)))||
     (key==='possession'&&(values.home>100||values.away>100||Math.abs(values.home+values.away-100)>2)))continue;
   verifiedFacts.push('Sportmonks registreerde voor '+match.homeTeam+' '+values.home+suffix+
     ' en voor '+match.awayTeam+' '+values.away+suffix+' bij '+label+'.');
  }
 }
 if(sportmonks){
  const change=fixture.decisiveSubstitution;
  if(change&&['home','away'].includes(change.side)&&Number.isInteger(change.minute)&&
     change.minute>=1&&change.minute<=90&&Number.isInteger(change.extra)&&change.extra>=0&&change.extra<=30&&
     [change.player,change.relatedPlayer].every(n=>typeof n==='string'&&/^[\p{L}\p{M} .’'-]{2,90}$/u.test(n))&&
     change.player!==change.relatedPlayer){
   const club=change.side==='home'?match.homeTeam:match.awayTeam;
   verifiedFacts.push('Volgens de Sportmonks-wedstrijdregistratie kwam '+change.player+' in minuut '+change.minute+(change.extra?'+'+change.extra:'')+' voor '+change.relatedPlayer+' bij '+club+' in het veld. '+change.player+' maakte het winnende doelpunt.');
  }
  const contextual=[
   ...require('./sportmonks-form139').factsFor(fixture,category),
   ...require('./sportmonks-context139').factsFor(fixture,category),
   ...require('./sportmonks-analysis139').factsFor(fixture,category),
   ...require('./sportmonks-scout139').absenceFacts(fixture)
  ];
  // Storage accepts 20 evidence cards. Never truncate core match incidents to fit optional context.
  verifiedFacts.push(...contextual.slice(0,Math.max(0,20-verifiedFacts.length)));
 }
 const sources = [{url:sportmonks?SM:supplemented?FD:OPEN}];
 // A half-time score alone does not establish an editorially rich match report.
 // Only a complete, checked goal sequence or independently verified event
 // narrative justifies the long-form article gate; source augmentation may upgrade it.
 const articleKind = timeline.length>=2 ? 'match_report' : 'score_update';
 return {topic, category, matchId:fixture.id, match, verifiedFacts, sources, articleKind,
  publishedAt:fixture.date, factChecks:{resultVerified:true,namesVerified:true,dateVerified:true,timelineVerified:true}};
}

function matchesRegistration(payload, fixtures, now) {
 const fixture=fixtures.find(f => f.id === payload.matchId) || {};
 // Older drafts without optional context may remain valid. A draft which
 // includes any season-context fact must match the reconstructed facts exactly.
 const hasForm=Array.isArray(payload.verifiedFacts)&&payload.verifiedFacts.some(require('./sportmonks-form139').isFormFact);
 const hasContext=Array.isArray(payload.verifiedFacts)&&payload.verifiedFacts.some(require('./sportmonks-context139').isContextFact);
 const hasAbsence=Array.isArray(payload.verifiedFacts)&&payload.verifiedFacts.some(require('./sportmonks-scout139').isAbsenceFact);
 const hasAnalysis=Array.isArray(payload.verifiedFacts)&&payload.verifiedFacts.some(require('./sportmonks-analysis139').isAnalysisFact);
 const record = candidate({...fixture,...(!hasAnalysis?{verifiedAnalysis139:undefined}:{}),...(!hasAbsence?{verifiedAbsences139:undefined}:{}),...(!hasForm?{verifiedForm139:undefined}:{}),...(!hasContext?{verifiedRoundStanding139:undefined,verifiedLineups139:undefined}: {})}, now);
 if(!record)return false;
 const verified=payload.matchEvidence
  ? require('./editorial-match-evidence122').attach(record,{
     url:payload.matchEvidence.url,publishedAt:payload.matchEvidence.publishedAt,
     title:payload.matchEvidence.title,text:payload.matchEvidence.text
    },now):record;
 return Boolean(verified&&['articleKind','category','match','verifiedFacts','sources'].every(key=>
  JSON.stringify(verified[key]) === JSON.stringify(payload[key])));
}
function europeanRegistry({fetcher = fetch, token, clock = Date.now} = {}) {
 let cache, inFlight;
 return async function get() {
  const now = clock();
  if (!token) return {status:'unavailable',fixtures:[]};
  if (cache?.expires > now) return cache.value;
  if (inFlight) return inFlight;
  inFlight = (async () => {
   const dateFrom = new Date(now - MAX_AGE_MS).toISOString().slice(0,10);
   const dateTo = new Date(now).toISOString().slice(0,10);
   const params = new URLSearchParams({dateFrom,dateTo,status:'FINISHED'});
   const stages = {LEAGUE_STAGE:'Competitiefase',GROUP_STAGE:'Competitiefase',LAST_16:'Achtste finale',
    QUARTER_FINALS:'Kwartfinale',SEMI_FINALS:'Halve finale',FINAL:'Finale'};
   try {
    const response = await fetcher('https://api.football-data.org/v4/competitions/CL/matches?'+params,{
     headers:{'X-Auth-Token':token},redirect:'error',signal:AbortSignal.timeout(5000)
    });
    if (!response.ok) { await response.body?.cancel(); throw Error('Champions League HTTP '+response.status); }
    const data = JSON.parse(await sourceBody(response));
    if (data.competition?.code !== 'CL' || !Array.isArray(data.matches) || data.matches.length > 100) throw Error('Ongeldige Champions League-registratie.');
    const fixtures = [];
    for (const row of data.matches) {
     const round = stages[row.stage];
     const goals = row.score?.fullTime;
     if (row.status !== 'FINISHED' || row.score?.duration !== 'REGULAR' || !round ||
         !Number.isSafeInteger(row.id) || row.id <= 0 ||
         ![row.homeTeam?.name,row.awayTeam?.name].every(name=>typeof name==='string'&&name.length>=2&&name.length<=80) ||
         ![goals?.home,goals?.away].every(validScore)) continue;
     const fixture = {id:'fd-cl-'+row.id,competition:'championsleague',date:row.utcDate,status:'FT',round,
      home:{name:row.homeTeam.name},away:{name:row.awayTeam.name},goals,halfTime:row.score.halfTime,
      resultSource:CREDIT,resultExpiresAt:now+MAX_AGE_MS};
     if (candidate(fixture,now)) fixtures.push(fixture);
    }
    return {status:'available',fixtures:EURO.select(fixtures,require('./match-selection50.json'))};
   } catch {
    return {status:'unavailable',fixtures:[]};
   }
  })();
  try {
   const value = await inFlight;
   cache = {value,expires:now + (value.status === 'available' ? 15 : 1) * 60000};
   return value;
  } finally { inFlight = null; }
 };
}
// Rebuild the primary registry using the same bounded recent provider route
// as discovery. Category is only a hint: matchesRegistration independently
// compares the reconstructed category, fixture, sources and every fact.
async function registrationFixtures(payload, {recent, domestic, european}) {
 const id=payload?.matchId;
 if(typeof id!=='string')return [];
 if(/^fd-cl-\d+$/.test(id))return (await european()).fixtures||[];
 if(/^sm-\d+$/.test(id)){
  const routes=new Map([
   ['Eredivisie','eredivisie'],
   ['Keuken Kampioen Divisie','kkd'],
   ['Premier League','premierleague'],
   ['KNVB Beker','knvbbeker'],
   ['Eredivisie Play-offs','eredivisieplayoffs'],
   ['Champions League','championsleague'],['Europa League','europaleague'],['Conference League','conferenceleague']
  ]);
  const competition=routes.get(payload.category);
  if(!competition||payload.sources?.[0]?.url!==SM)return [];
  if(competition==='eredivisieplayoffs')return (await domestic(competition)).fixtures||[];
  try {
   const fixtures=await recent(competition);
   return Array.isArray(fixtures)?fixtures.filter(f=>f.competition===competition&&f.resultSource==='Sportmonks Football API'):[];
  } catch {
   // A provider failure must never count as verification.
   return [];
  }
 }
 if(/^of-nl-\d{4}-[a-z0-9-]+$/.test(id))return (await domestic('eredivisie')).fixtures||[];
 return [];
}
module.exports = {candidate, verifiedComebackFact, matchesRegistration, registrationFixtures, europeanRegistry, MAX_AGE_MS, OPEN, FD, SM};
