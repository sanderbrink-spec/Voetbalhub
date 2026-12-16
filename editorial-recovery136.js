'use strict';

// One bounded recovery after fixing the observed November 9 production preflight:
// rich verified matches were incorrectly checked as compact and stored in review. Never reuse a rejected article, reset standards or retry stale data.
// The December 1 analytical assignment is shared by the writer and repair editor.
// A current, fact-bound quality rejection may receive one new full assessment
// under that genuinely changed writing policy. Stale and technical failures stay closed.
const REVISION='match-analytical-writer-and-repair-136-dec01';
function reopenVerifiedMatch(job,record,now=Date.now()){
 if(!job||!record||!/^sm-\d+$/.test(record.matchId||'')||
  job.matchId!==record.matchId||
  !['score_update','match_report'].includes(record.articleKind)||
  !Array.isArray(record.verifiedFacts)||record.verifiedFacts.length<2||
  !(Date.parse(record.publishedAt)<=now && now-Date.parse(record.publishedAt)<=48*3600000)||
  job.status!=='review'||job.failureStage!=='quality'||
  job.failureCategory!=='journalistic_rejection' )return false;
 // New source evidence: previously omitted sole goal, assigned to the compact body.
 const singleGoal=record.articleKind==='score_update'&&record.match?.homeScore+record.match?.awayScore===1&&record.verifiedFacts.some(f=>/^Volgens de Sportmonks-wedstrijdregistratie viel in minuut \d+.*(?:doelpunt|benutte strafschop)/.test(f));
 const layoutRejection=record.articleKind==='score_update'&&job.errorHash===require('node:crypto').createHash('sha256').update('Kwaliteitscontrole na 2 herschrijvingen: Compacte tekst: één of twee korte inhoudelijke alinea’s.').digest('hex');
 const assigned=record.articleKind==='score_update'&&require('./editorial-match-guidance133').compactNewsAssignment(record);
 const evidenceFirst=Boolean(assigned&&(assigned.goalFactId||assigned.angle==='uitslag_tegen_schotverhouding')&&!job.evidenceFirstRecovery136);
 if(job.writerRecoveryRevision===REVISION&&(!singleGoal||job.singleGoalEvidenceRecovery136)&&(!layoutRejection||job.compactLayoutRecovery136)&&!evidenceFirst)return false;
 if(evidenceFirst)job.evidenceFirstRecovery136=true;
 if(layoutRejection)job.compactLayoutRecovery136=true;
 if(singleGoal)job.singleGoalEvidenceRecovery136=true;
 job.writerRecoveryRevision=REVISION;
 // This replaces, rather than stacks with, the older rich-match retry.
 if(record.articleKind==='match_report' &&
   (record.matchEvidence||record.verifiedFacts.length>=5))
  job.richSportmonksRecoveryV132=true;
 job.status='pending';job.attempts=0;job.nextAttemptAt=now;
 delete job.checkpoint;
 return true;
}
// 106C: repeat only two documented 22 November name-identity rejections.
// Preserve all fact, originality, score, image-rights and independent review gates.
const observedMatchNameRejections106C=Object.freeze({
 'sm-19714585':{
  reason:'Kwaliteitscontrole na 2 herschrijvingen: Controleer namen die niet in de aangeleverde feiten staan: Indi van Sparta.',
  evidence:'Bruno Martins Indi'
 },
 'sm-19714590':{
  reason:'Kwaliteitscontrole na 2 herschrijvingen: Controleer namen die niet in de aangeleverde feiten staan: Willem II-speler.',
  evidence:'Willem II'
 }
});
function reopenVerifiedMatchNames106C(job,record,now=Date.now()){
 const observed=observedMatchNameRejections106C[record?.matchId];
 const at=Date.parse(record?.publishedAt||'');
 if(!job||!observed||job.matchId!==record.matchId||
   record.articleKind!=='match_report'||!Array.isArray(record.verifiedFacts)||
   !record.verifiedFacts.some(f=>typeof f==='string'&&f.includes(observed.evidence))||
   !Number.isFinite(at)||at>now||now-at>48*3600000||
   job.status!=='review'||job.failureStage!=='quality'||
   job.failureCategory!=='journalistic_rejection'||job.nameIdentityRecovery106C||
   job.errorHash!==require('node:crypto').createHash('sha256').update(observed.reason).digest('hex'))
  return false;
 job.nameIdentityRecovery106C=true;
 job.status='pending';job.attempts=0;job.nextAttemptAt=now;
 delete job.checkpoint;
 return true;
}
// The live Utrecht-NEC reviewer rejected an unsupported 3-2, unproven
// comeback and minute 58 in the wrong paragraph (run 42649713550).
// PR #189 subsequently corrected the incident/goal chronology. Permit
// exactly one NEW review using that verified current record; never reuse
// the rejected manuscript or lower its factual/independent review gates.
function reopenUtrechtNecAfterChronologyV71(job,record,now=Date.now()){
 const observedHash='1c192ff599130a4d8a4d698c0efb797c02796c6a486b5f57021a32599c1b4460';
 const at=Date.parse(record?.publishedAt||'');
 if(!job||!record||record.matchId!=='sm-19714594'||
    job.matchId!==record.matchId||record.articleKind!=='match_report'||
    !Array.isArray(record.verifiedFacts)||record.verifiedFacts.length<5||
    !Number.isFinite(at)||at>now||now-at>72*3600000||
    job.status!=='review'||job.failureStage!=='quality'||
    job.failureCategory!=='journalistic_rejection'||
    job.errorHash!==observedHash||job.utrechtNecChronologyRecoveryV71)return false;
 job.utrechtNecChronologyRecoveryV71=true;
 job.status='pending';job.attempts=0;job.nextAttemptAt=now;job.updatedAt=now;
 delete job.checkpoint;
 return true;
}

// The proof run 42873738802 found only two inverse home-away score strings
// in the twice-revised Utrecht-NEC draft, despite verified 2-3 and 0-2.
// A code-level orientation repair justifies one new *full* editorial review.
function reopenUtrechtNecScoreOrientationV71(job,record,now=Date.now()){
 const observedHash='77eda278e452862d5033b25e7fd1b05e39cc9b965864d446c340a25b7de4197a';
 const at=Date.parse(record?.publishedAt||'');
 if(!job||!record||record.matchId!=='sm-19714594'||
    job.matchId!==record.matchId||record.articleKind!=='match_report'||
    !Array.isArray(record.verifiedFacts)||record.verifiedFacts.length<5||
    !Number.isFinite(at)||at>now||now-at>72*3600000||
    job.status!=='review'||job.failureStage!=='quality'||
    job.failureCategory!=='journalistic_rejection'||
    job.errorHash!==observedHash||job.utrechtNecScoreOrientationRecoveryV71)return false;
 job.utrechtNecScoreOrientationRecoveryV71=true;
 job.status='pending';job.attempts=0;job.nextAttemptAt=now;job.updatedAt=now;
 delete job.checkpoint;
 return true;
}

// The new end-to-end run rejected only unsupported comeback wording and the
// artificial 3/2 scoring split. A genuine source-bound half-break repair
// justifies one more full 85/90 review, never silent acceptance.
function reopenUtrechtNecHalfTimeV71(job,record,now=Date.now()){
 const observed='38868ad260058cc8ed3623f523cb24308a0d668fee874e2e4b5a9e2ac73dd6b3';
 const at=Date.parse(record?.publishedAt||'');
 if(!job||!record||record.matchId!=='sm-19714594'||job.matchId!==record.matchId||
    record.articleKind!=='match_report'||!Array.isArray(record.verifiedFacts)||
    record.verifiedFacts.length<5||!Number.isFinite(at)||at>now||now-at>72*3600000||
    job.status!=='review'||job.failureStage!=='quality'||
    job.failureCategory!=='journalistic_rejection'||job.errorHash!==observed||
    job.utrechtNecHalfTimeRecoveryV71)return false;
 job.utrechtNecHalfTimeRecoveryV71=true;
 job.status='pending';job.attempts=0;job.nextAttemptAt=now;job.updatedAt=now;
 delete job.checkpoint;
 return true;
}

// The exact last production rejection after verified half-time repair is
// unsupported passive "achterstand" language, not a missing registered goal.
function reopenUtrechtNecPassiveLanguageV71(job,record,now=Date.now()){
 const observed='e6d65c46095e7da26e5ffa5f80463c05343faabe60d43ac2ca274f9289b88e03';
 const at=Date.parse(record?.publishedAt||'');
 if(!job||!record||record.matchId!=='sm-19714594'||job.matchId!==record.matchId||
    record.articleKind!=='match_report'||!Array.isArray(record.verifiedFacts)||
    record.verifiedFacts.length<5||!Number.isFinite(at)||at>now||now-at>72*3600000||
    job.status!=='review'||job.failureStage!=='quality'||
    job.failureCategory!=='journalistic_rejection'||job.errorHash!==observed||
    job.utrechtNecPassiveLanguageRecoveryV71)return false;
 job.utrechtNecPassiveLanguageRecoveryV71=true;
 job.status='pending';job.attempts=0;job.nextAttemptAt=now;job.updatedAt=now;
 delete job.checkpoint;
 return true;
}

// The current Sportmonks scorer/team facts were not included in the previous
// independent review. A new reviewed manuscript is permitted for the exact
// rejected match only after the verified event IDs supply club attribution.
function reopenUtrechtNecScorerClubV71(job,record,now=Date.now()){
 const observed='45005172fee74f9622f64cd26f286956971683b3ba944a2e408cd4da979c5f5c';
 const at=Date.parse(record?.publishedAt||'');
 if(!job||!record||record.matchId!=='sm-19714594'||job.matchId!==record.matchId||
    record.articleKind!=='match_report'||!Array.isArray(record.verifiedFacts)||
    !record.verifiedFacts.some(f=>String(f).includes('Sportmonks-participantregistratie koppelt'))||
    !Number.isFinite(at)||at>now||now-at>72*3600000||
    job.status!=='review'||job.failureStage!=='quality'||
    job.failureCategory!=='journalistic_rejection'||job.errorHash!==observed||
    job.utrechtNecScorerClubRecoveryV71)return false;
 job.utrechtNecScorerClubRecoveryV71=true;
 job.status='pending';job.attempts=0;job.nextAttemptAt=now;job.updatedAt=now;
 delete job.checkpoint;
 return true;
}

// Exactly the recorded post-PR200 rejection. The prior retry flags remain
// one-shot; this newly corrected false chronology/comeback path gets one
// independent review without reusing drafts or bypassing 85/90.
function reopenUtrechtNecDualScorerV71(job,record,now=Date.now()){
 const observed='e6d65c46095e7da26e5ffa5f80463c05343faabe60d43ac2ca274f9289b88e03';
 const at=Date.parse(record?.publishedAt||'');
 if(!job||!record||record.matchId!=='sm-19714594'||job.matchId!==record.matchId||
    record.articleKind!=='match_report'||!Array.isArray(record.verifiedFacts)||
    !record.verifiedFacts.some(f=>String(f).includes('Dusan Tadic als doelpuntenmaker aan NEC Nijmegen'))||
    !Number.isFinite(at)||at>now||now-at>72*3600000||
    job.status!=='review'||job.failureStage!=='quality'||
    job.failureCategory!=='journalistic_rejection'||job.errorHash!==observed||
    job.utrechtNecDualScorerRecoveryV71)return false;
 job.utrechtNecDualScorerRecoveryV71=true;
 job.status='pending';job.attempts=0;job.nextAttemptAt=now;job.updatedAt=now;
 delete job.checkpoint;
 return true;
}

// Run 42884417265: the final revision added an unverified 'bleef aandringen
// en verkleinde de achterstand' clause to Dani de Wit's checked 64th-minute
// goal. Retry this exact recorded quality error only once with a NEW draft;
// all ordinary factual, independent reviewer and 85/90 gates remain intact.
function reopenUtrechtNecVerifiedGoalClauseV71(job,record,now=Date.now()){
 const observed='e6d65c46095e7da26e5ffa5f80463c05343faabe60d43ac2ca274f9289b88e03';
 const at=Date.parse(record?.publishedAt||'');
 if(!job||!record||record.matchId!=='sm-19714594'||job.matchId!==record.matchId||
    record.articleKind!=='match_report'||!Array.isArray(record.verifiedFacts)||
    !record.verifiedFacts.some(f=>String(f).includes('minuut 64 een doelpunt van Dani de Wit, waarna de stand 2-3 was.')&&
        String(f).includes('Dani de Wit als doelpuntenmaker aan FC Utrecht.'))||
    !Number.isFinite(at)||at>now||now-at>72*3600000||
    job.status!=='review'||job.failureStage!=='quality'||
    job.failureCategory!=='journalistic_rejection'||job.errorHash!==observed||
    job.utrechtNecVerifiedGoalClauseV71)return false;
 job.utrechtNecVerifiedGoalClauseV71=true;
 job.status='pending';job.attempts=0;job.nextAttemptAt=now;job.updatedAt=now;
 delete job.checkpoint;
 return true;
}

// Fase 105A: distinguish old queue records from failures in this run.
function summarizeQueue105A(records=[],now=Date.now(),focusSourceUrl){
 const review=records.filter(j=>j.status==='review');
 const retry=records.filter(j=>j.status==='retry');
 const technical=review.filter(j=>j.failureCategory&&j.failureCategory!=='journalistic_rejection'&&
  (!focusSourceUrl||j.urls?.[0]===focusSourceUrl));
 const artwork=retry.filter(j=>j.failureCategory==='missing_approved_artwork'&&
  j.reason==='awaiting_approved_artwork');
 // A queue retry is not necessarily one new artwork. The displayed list is
 // capped at twenty items, so never use it as a total unique-dossier count.
 const artworkIdentity=j=>typeof j.matchId==='string'&&j.matchId.trim()?
  'match:'+j.matchId.trim():
  typeof j.clubPreviewId==='string'&&j.clubPreviewId.trim()?
  'clubPreview:'+j.clubPreviewId.trim():null;
 const namedArtwork=artwork.map(artworkIdentity).filter(Boolean);
 const uniqueArtwork=new Set(namedArtwork);
 return {
  review:review.length,retry:retry.length,technicalReview:technical.length,
  awaitingApprovedArtwork:artwork.length,
  uniqueArtworkDossiers:uniqueArtwork.size,
  duplicateArtworkRetries:namedArtwork.length-uniqueArtwork.size,
  unidentifiedArtworkRetries:artwork.length-namedArtwork.length,
  artworkDossiersTruncated:artwork.length>20,
  artworkDossiers:artwork.slice(0,20).map(j=>({
   matchId:j.matchId||null,clubPreviewId:j.clubPreviewId||null,
   nextAttemptAt:Number.isFinite(j.nextAttemptAt)?new Date(j.nextAttemptAt).toISOString():null,
   due:Number.isFinite(j.nextAttemptAt)&&j.nextAttemptAt<=now
  }))
 };
}
function classifyFinalStatus105A(report,{editorialBlocker,sourcesUnavailable=false}={}){
 // Backlog failures remain visible as queue.technicalReview but never pretend
 // to be an error thrown during a fresh run with no processing attempts.
 if(report.processingErrors?.length)return 'processing_errors';
 if(report.published?.length)return 'completed';
 return editorialBlocker||(sourcesUnavailable?'sources_unavailable':'no_new_verified_articles');
}
function publicationBlocker(report){
 const c=report?.counts||{};
 if(c.published>0)return null;
 // queued counts jobs that were due before preflight, not actual writing
 // attempts. All image-blocked jobs are still queued for their later retry.
 const blockedByImageThisRun=(report.skipped||[]).some(item=>item.stage==='artwork');
 if(c.uniqueGroups>0&&c.attempted===0&&blockedByImageThisRun&&report.queue?.awaitingApprovedArtwork>0)
  return 'editorial_waiting_for_artwork';
 if(c.uniqueGroups>0&&c.queued===0&&c.attempted===0&&report.queue?.review>0)
  return 'editorial_stalled';
 if(c.generated>0&&c.approved===0&&c.published===0)
  return 'editorial_rejected';
 return null;
}

// Retry exactly the proven false positive recorded for two European results.
// No old approvals, text, unknown errors or stale fixtures are carried over.
function reopenEuropeanCompetitionName123(job,record,now=Date.now()){
 const at=Date.parse(record?.publishedAt||'');
 const compoundRejection=job?.errorHash==='8e9193d0fc788077d7b3122ceb870b9a6d7d49691d912816dd8ff70341cc7e1e';
 const retryFlag=compoundRejection?'europeanCompetitionCompoundRecovery140':'europeanCompetitionNameRecovery123';
 if(!job||!record||!/^fd-cl-\d+$/.test(record.matchId||'')||job.matchId!==record.matchId||
  record.category!=='Champions League'||!Array.isArray(record.verifiedFacts)||
  !record.verifiedFacts.some(f=>typeof f==='string'&&/\bChampions League\b/.test(f))||
  !Number.isFinite(at)||at>now||now-at>48*3600000||
  job.status!=='review'||job.failureStage!=='quality'||job.failureCategory!=='journalistic_rejection'||
  (!compoundRejection&&job.errorHash!=='b61cdb9bed18626ae3b76de631a3fafe8ff1ba01a1c47cea64394f4a5172d172')||
  job[retryFlag])return false;
 job[retryFlag]=true;job.status='pending';job.attempts=0;job.nextAttemptAt=now;
 delete job.checkpoint;
 return true;
}

module.exports={reopenEuropeanCompetitionName123,summarizeQueue105A,classifyFinalStatus105A,REVISION,reopenVerifiedMatch,reopenVerifiedMatchNames106C,reopenUtrechtNecAfterChronologyV71,reopenUtrechtNecScoreOrientationV71,reopenUtrechtNecHalfTimeV71,reopenUtrechtNecPassiveLanguageV71,reopenUtrechtNecScorerClubV71,reopenUtrechtNecDualScorerV71,reopenUtrechtNecVerifiedGoalClauseV71,publicationBlocker};
