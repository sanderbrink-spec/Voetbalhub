'use strict';

const rewriteBrief = 'Kies het belangrijkste aantoonbare nieuwsfeit als opening. Bouw de tekst opnieuw op uit afzonderlijke feiten. Geef elk detail één plek. Gebruik een andere volgorde en eigen formuleringen. Schrijf alleen oorzaken en gevolgen die de bronnen expliciet bevestigen.';

const lessons = [
 {id:'statistics', pattern:/statistiekenlijst|cijferzinnen|opsomming van statistieken/i, instruction:'Kies eerst het beslissende bewezen wedstrijdmoment. Gebruik hoogstens twee statistische categorieën en twee cijferzinnen in de hele tekst; schoten en schoten op doel zijn afzonderlijke categorieën. Laat alle niet-essentiële statistieken weg. Vervang cijferlijsten door concrete geverifieerde gebeurtenissen, niet door verzonnen spelbeelden.'},
 {id:'originality', pattern:/bronoverlap|woordelijk|letterlijke overname/i, instruction:'Bouw de tekst vanuit de afzonderlijke feiten opnieuw op. Kies een eigen ordening en laat overbodige brondetails weg.'},
 {id:'unsupported', pattern:/onbewezen|niet.geverifieerd|niet aangeleverd|onvoldoende bewijs|controleer namen|ontbreekt in het wedstrijdverslag/i, instruction:'Controleer iedere naam, kaart, tussenstand en gebeurtenis tegen de feiten. Schrap onbewezen overwicht, dominantie, comeback en tijdsverschillen. Een tijdsvolgorde bewijst geen oorzaak; een kaart is alleen vermeldbaar wanneer geverifieerd.'},
 {id:'structure', pattern:/journalistieke kwaliteit|verhaallijn|herhaling|opvulling|alinea|losse feiten/i, instruction:'Verdeel de bewezen feiten vooraf over intro en afzonderlijke alinea’s. Open met de nieuwswaarde, bouw een samenhangend verhaal met een ander feit per alinea en schrap herhaling. Vermijd een generiek slot.'},
 {id:'language', pattern:/onnatuurlijk|taalfout|zinsbouw|vertaald Nederlands/i, instruction:'Gebruik gewone Nederlandse voetbalwerkwoorden. Lees elke zin op natuurlijk taalgebruik en herschrijf letterlijke vertalingen.'}
];

function remember(job, kind, rejection) {
 const ids=lessons.filter(lesson=>lesson.pattern.test(rejection)).map(lesson=>lesson.id);
 // Preserve the actual finding even when it matches no training lesson.
 if (typeof rejection==='string' && rejection.trim()) job.lastEditorialFinding=rejection.trim().slice(0,600);
 if (!ids.length) return;
 job.editorLessons={kind, ids:[...new Set([...(job.editorLessons?.ids || []), ...ids])]};
}

function instructions(records, kind, job) {
 const relevant=records.filter(record=>record.editorLessons?.kind===kind);
 const recovery=Boolean(job.recoveryHistory?.length);
 const training=recovery ? (kind==='match_report' ?
  'Herstelredactie: streef naar journalistiek 90/100 en betrouwbaarheid 95/100. Maak intern een feitenplan: uitslag en nieuwswaarde in de intro, bewezen keerpunt en wedstrijdverloop in de body, afzonderlijke geverifieerde context indien beschikbaar. Gebruik hoogstens twee statistische categorieën en twee cijferzinnen. Vermijd een opsomming van doelpunten, onbewezen dominantie en verzonnen tactiek. Controleer verplichte geverifieerde kaarten en namen. Reken geen blessuretijd over de rust heen. Als een volwaardig verhaal niet verantwoord mogelijk is, geef skip.' :
  'Herstelredactie: streef naar journalistiek 90/100 en betrouwbaarheid 95/100. Maak intern een feitenplan met een concrete nieuwsaanleiding, afzonderlijke geverifieerde gevolgen of achtergrond en expliciete bronattributie. Herschrijf vanuit feiten in eigen woorden, niet vanuit de afgekeurde tekst. Geen herhaling, speculatie of opvulling. Geef skip bij onvoldoende bewijs.') : '';
 const score=id=>relevant.filter(record=>record.editorLessons.ids.includes(id)).length+
  (job.editorLessons?.ids.includes(id)?records.length+1:0);
 const selected=lessons.map(lesson=>({lesson,count:score(lesson.id)}))
  .filter(entry=>entry.count>0).sort((a,b)=>b.count-a.count).slice(0,recovery?4:2)
  .map(entry=>entry.lesson.instruction).join(' ');
 return [training,selected].filter(Boolean).join(' ');
}

function decide(job, {ageHours, maxAgeHours, evidence, alternateWriter}) {
 if (job.status !== 'review') return null;
 const history = job.recoveryHistory || [];
 if (!Number.isFinite(ageHours) || ageHours < 0 || ageHours > maxAgeHours) return 'expired';
 if (history.length >= 2) return 'exhausted';
 const attempted = action => history.some(entry => entry.action === action && entry.evidence === evidence);
 if (job.reason === 'software_error') return 'hold';
 if (job.failureStage === 'verification' || job.reason === 'insufficient_verified_facts') {
  return attempted('research') ? 'await_new_evidence' : 'research';
 }
 if (job.failureStage === 'quality' && job.failureCategory === 'journalistic_rejection' && !attempted('rewrite')) return 'rewrite';
 if (['quality','generation'].includes(job.failureStage) && alternateWriter && !attempted('alternate_writer')) return 'alternate_writer';
 return 'hold';
}

function reopen(job, action, evidence, now) {
 if (!['research','rewrite','alternate_writer'].includes(action)) return false;
 job.recoveryHistory = [...(job.recoveryHistory || []), {action, evidence, at:now, reason:job.reason||null, stage:job.failureStage||null, finding:job.lastEditorialFinding||null}];
 job.status = 'pending';
 job.attempts = 0;
 job.nextAttemptAt = now;
 delete job.checkpoint;
 return true;
}

// The single admission gate runs before any legacy review recovery. A precisely
// documented validator correction may have one additional trial; exhausted
// generic retries must not hide that correction or reset the retry history.
// Scope and freshness are independently checked by the registered repair.
// One new full assessment for the exact documented 141B1 score-writing
// failures. Do not spend a new generic retry budget or reuse the rejected draft.
const scoreWritingFailures141B2=Object.freeze({
 'fd-cl-575290':'77b31026cdb8d7b48c4a0b6f8dc76d640fc543b3fc4933fcf4bac902390cc156',
 'fd-cl-575280':'ac0e91652d76ead015364670d8541df6a23b2fd304ad4c68623cd1875ed0b3b4',
 'fd-cl-575286':'a0f1a509852c4dede2347a90886ac669ba51aa71f4381716fb993a3a617553d2'
});
const scoreWritingRepair141B2='verified_score_writing_141b1';
function scoreWritingRepairEligible(job,record,now){
 const at=Date.parse(record?.publishedAt||'');
 if(!job||!record||job.status!=='review'||job.matchId!==record.matchId||
    job.reason!=='editorial_review_required'||job.failureStage!=='quality'||
    job.failureCategory!=='journalistic_rejection'||record.articleKind!=='score_update'||
    !Object.hasOwn(scoreWritingFailures141B2,record.matchId)||
    job.errorHash!==scoreWritingFailures141B2[record.matchId]||
    !Number.isFinite(at)||at>now||now-at>48*3600000||
    !Array.isArray(job.recoveryHistory)||job.recoveryHistory.length<2||
    job.recoveryHistory.some(entry=>entry.repair===scoreWritingRepair141B2))return false;
 const score=require('./editorial-match-guidance133').verifiedScoreContext(record);
 return Boolean(score?.halfTime&&score.homeTeam!==score.awayTeam);
}

function recoverForRound(job,{record,ageHours,maxAgeHours,evidence,alternateWriter,remaining,now=Date.now()}){
 const previousReason=job?.reason;
 const result=(action,started=false)=>({action,started,previousReason});
 if(job?.status!=='review')return result(null);
 if(!Number.isFinite(ageHours)||ageHours<0||ageHours>maxAgeHours)return result('expired');
 if(!Number.isInteger(remaining)||remaining<=0)return result('round_budget');
 if(job.reason==='software_error')return result('hold');
 if(record&&job.matchId===record.matchId&&
    require('./editorial-recovery136').reopenEuropeanCompetitionName123(job,record,now)){
  job.recoveryHistory=[...(job.recoveryHistory||[]),{
   action:'rewrite',evidence,at:now,repair:'verified_competition_name_123_140'
  }];
  return result('verified_competition_name_repair',true);
 }
 // #570: a single new draft after the verified club-name and statistics
 // fixes. Bind to the original rejection, evidence and match clock.
 if(job.matchId==='sm-19714555'&&record?.matchId===job.matchId&&
    record.articleKind==='score_update'&&record.match?.homeTeam==='FC Utrecht'&&
    record.match.awayTeam==='SC Heerenveen'&&record.match.homeScore===0&&record.match.awayScore===0&&
    job.failureStage==='quality'&&job.failureCategory==='journalistic_rejection'&&
    job.reason==='editorial_review_required'&&job.errorHash==='f83b09bc16d074218ae191ba7d7f538af1e6b5cc7d1dc0aefae959fcc3086d58'&&
    Number.isFinite(now)&&Number.isFinite(job.eventPublishedAt)&&now>=job.eventPublishedAt&&
    now-job.eventPublishedAt<48*3600000&&
    Array.isArray(job.recoveryHistory)&&job.recoveryHistory.length===2&&
    evidence==='65539abfd73837cf789e83909a1c4b75241c04f18960737c42f347717381bf07'&&
    job.recoveryHistory.every(x=>x.evidence===evidence&&!x.repair)){
  reopen(job,'rewrite',evidence,now);
  job.recoveryHistory.at(-1).repair='club_statistics_142d';
  return result('club_statistics_142d',true);
 }
 if(scoreWritingRepairEligible(job,record,now)){
  if(reopen(job,'rewrite',evidence,now)){
   job.recoveryHistory[job.recoveryHistory.length-1].repair=scoreWritingRepair141B2;
   return result('verified_score_writing_repair',true);
  }
 }
 const action=decide(job,{ageHours,maxAgeHours,evidence,alternateWriter});
 return result(action,reopen(job,action,evidence,now));
}

// Keep passage references exact. On research include middle paragraphs previously
// omitted by the normal excerpt selector, with a fixed input budget per source.
function researchFragments(doc, normal) {
 const text = String(doc.text || '');
 const extra = [];
 for (const fraction of [0.25, 0.5, 0.75]) {
  const offset = Math.floor(text.length * fraction);
  const start = text.indexOf(' ', offset);
  const end = text.lastIndexOf(' ', Math.min(text.length, start + 450));
  if (start >= 0 && end - start >= 80) extra.push(text.slice(start + 1, end));
 }
 return [...new Set([...normal, ...extra])];
}


// Bind the approved review scores to the exact public copy. Corrections cannot
// silently inherit the old version's scores. Brand normalization matches the feed.
function exampleReviewHash(article, journalismScore, reliabilityScore) {
 const text=require('./brand').text;
 return require('node:crypto').createHash('sha256').update(JSON.stringify([
  article.articleKind, text(article.headline), text(article.standfirst),
  Array.isArray(article.body)?article.body.map(text):[], text(article.why_it_matters),
  journalismScore,reliabilityScore
 ])).digest('hex');
}
function publicationExampleMetadata(article, reviewedPayload) {
 const j=reviewedPayload?.journalismScore, r=reviewedPayload?.reliabilityScore;
 if(!reviewedPayload?.editorialChecks?.claimsIndependentlyChecked||
  !Number.isInteger(j)||j<85||j>100||!Number.isInteger(r)||r<90||r>100)return {};
 return {journalismScore:j,reliabilityScore:r,exemplarReviewHash:exampleReviewHash(article,j,r)};
}

// Derive only structural guidance from published, independently scored examples.
 // No old article text, names, claims or scores are sent to the writer as facts.
function exemplarInstructions(articles, kind) {
 const examples=articles.filter(a=>a?.status==='published'&&a.articleKind===kind&&
  Number.isInteger(a.journalismScore)&&a.journalismScore>=90&&
  Number.isInteger(a.reliabilityScore)&&a.reliabilityScore>=95&&a.reliabilityScore<=100&&a.publishedAt&&
  a.journalismScore<=100&&a.exemplarReviewHash===exampleReviewHash(a,a.journalismScore,a.reliabilityScore))
  .sort((a,b)=>b.journalismScore-a.journalismScore||b.reliabilityScore-a.reliabilityScore)
  .map(a=>{const body=a.body??a.draft?.body;return Array.isArray(body)?body.filter(p=>typeof p==='string'&&p.trim()):
   typeof body==='string'?body.split(/\n\s*\n/).filter(p=>p.trim()):[];})
  .filter(body=>body.length).slice(0,3);
 if(!examples.length)return '';
 const counts=examples.map(body=>body.length).sort((a,b)=>a-b);
 const typical=counts[Math.floor(counts.length/2)];
 const lengths=examples.flatMap(body=>body.map(p=>p.trim().split(/\s+/).length)).sort((a,b)=>a-b);
 const words=lengths[Math.floor(lengths.length/2)];
 return 'Leer van '+examples.length+' gepubliceerde kwaliteitsvoorbeelden van dezelfde artikelsoort (journalistiek minimaal 90 en betrouwbaarheid minimaal 95). Hun gebruikelijke structuur: '+typical+' inhoudelijke bodyalinea’s, circa '+words+' woorden per alinea. Dit is een stijlreferentie, geen lengte-eis; de beschikbare feiten en verplichte artikelstructuur blijven leidend. Open met de bewezen nieuwswaarde, verdiep die per alinea met een nieuw feit en gebruik natuurlijk actief voetbal-Nederlands. Neem geen namen, feiten, formuleringen of conclusies uit oude artikelen over.';
}

module.exports = {publicationExampleMetadata, exemplarInstructions, decide, reopen, recoverForRound, rewriteBrief, researchFragments, remember, instructions};
