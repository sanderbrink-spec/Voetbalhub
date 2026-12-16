'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-recovery-desk');
const matches=require('../editorial-match55');
const input={ageHours:1,maxAgeHours:48,evidence:'a',alternateWriter:true};
test('editor chooses a new strategy after rejection and enforces a durable budget',()=>{
 const job={status:'review',failureStage:'quality',failureCategory:'journalistic_rejection',checkpoint:'old'};
 for(const action of ['rewrite','alternate_writer']){
  assert.equal(desk.decide(job,input),action);
  desk.reopen(job,action,input.evidence,1);
  assert.equal(job.checkpoint,undefined);
  assert.equal(desk.decide(job,input),null);
  job.status='review';
 }
 assert.equal(desk.decide(job,{...input,evidence:'new'}),'exhausted');
});
test('research waits for changed evidence and preserves original passages',()=>{
 const job={status:'review',failureStage:'verification'};
 desk.reopen(job,desk.decide(job,input),'a',1);
 job.status='review';
 assert.equal(desk.decide(job,input),'await_new_evidence');
 assert.equal(desk.decide(job,{...input,evidence:'b'}),'research');
 assert.equal(desk.decide(job,{...input,ageHours:49}),'expired');
 const doc={text:Array.from({length:500},(_,i)=>'word'+i).join(' ')};
 const extra=desk.researchFragments(doc,[]);
 assert.equal(extra.length,3);
 assert.ok(extra.every(p=>doc.text.includes(p)));
});
test('verified score can be rechecked without a round, never infer progression',()=>{
 const now=Date.now();
 const row={competition:'knvbbeker',id:'sm-77',date:new Date(now-3600000).toISOString(),
  status:'FT',regularTimeFinal:true,round:'',home:{name:'A'},away:{name:'B'},goals:{home:2,away:1},
  halfTime:{home:1,away:0},resultSource:'Sportmonks Football API',resultExpiresAt:now+3600000};
 const record=matches.candidate(row,now);
 assert.ok(matches.matchesRegistration(record,[row],now));
 assert.doesNotMatch(record.verifiedFacts.join(' '),/ronde|finale|door naar/i);
 assert.equal(matches.candidate({...row,status:'NS'},now),null);
 assert.equal(matches.candidate({...row,regularTimeFinal:false},now),null);
 assert.equal(matches.candidate({...row,resultExpiresAt:now-1},now),null);
});
test('numeric and written statistics share the same journalistic limit',()=>{
 const {matchNarrativeIssues}=require('../editorial-desk-model');
 const draft={body:['City had 51% balbezit. City schoot drie keer op doel. Beide teams kregen vijf hoekschoppen.']};
 assert.ok(matchNarrativeIssues({articleKind:'match_report',draft}).some(issue=>issue.includes('Statistiekenlijst')));
});
test('editors learn categorical lessons across dossiers without sharing source text',()=>{
 const first={}, next={};
 desk.remember(first,'match_report','Statistiekenlijst: tekst van een externe bron.');
 assert.deepEqual(first.editorLessons,{kind:'match_report',ids:['statistics']});
 assert.match(desk.instructions([first,next],'match_report',next),/wedstrijdmoment/);
 assert.equal(desk.instructions([first,next],'announcement',next),'');
 assert.doesNotMatch(desk.instructions([first],'match_report',next),/externe bron/);
 const draft={body:['De thuisploeg had 27 schoten, waarvan zeven op doel. De ploeg had 69% balbezit.']};
 assert.ok(require('../editorial-desk-model').matchNarrativeIssues({articleKind:'match_report',draft}).some(x=>x.includes('Statistiekenlijst')));
});

test('phase 138 trains both recovery writers with a concrete evidence-bound match brief',()=>{
 for(const action of ['rewrite','alternate_writer']){
  const job={recoveryHistory:[{action,evidence:'a'}]};
  const brief=desk.instructions([],'match_report',job);
  assert.match(brief,/90\/100.*95\/100/);
  assert.match(brief,/twee statistische categorieën en twee cijferzinnen/);
  assert.match(brief,/kaarten en namen/);
  assert.match(brief,/geen blessuretijd over de rust/);
  assert.match(brief,/geef skip/);
 }
 assert.equal(desk.instructions([],'match_report',{}),'');
});
test('phase 138 learns multiple distinct failures without copying previous source text',()=>{
 const job={recoveryHistory:[{action:'alternate_writer'}]};
 desk.remember(job,'match_report','Statistiekenlijst; Controleer namen; journalistieke kwaliteit lager dan 85; woordelijke bronoverlap. Secret source wording.');
 const brief=desk.instructions([job],'match_report',job);
 assert.match(brief,/schoten op doel/);
 assert.match(brief,/tussenstand/);
 assert.match(brief,/generiek slot/);
 assert.match(brief,/eigen ordening/);
 assert.doesNotMatch(brief,/Secret source wording/);
 const news=desk.instructions([],'announcement',{recoveryHistory:[{action:'rewrite'}]});
 assert.match(news,/expliciete bronattributie/);
 assert.doesNotMatch(news,/statistische categorieën/);
});

test('positive examples use only structure from published high scoring same-kind articles',()=>{
 const article={status:'published',articleKind:'match_report',publishedAt:'2026-12-01',headline:'Oude kop',standfirst:'Oude intro',body:['Private old claim here.','More old words.']};
 const reviewed={journalismScore:91,reliabilityScore:98,editorialChecks:{claimsIndependentlyChecked:true}};
 const good={...article,...desk.publicationExampleMetadata(article,reviewed)};
 const brief=desk.exemplarInstructions([good,{...good,journalismScore:89},{...good,reliabilityScore:94},{...good,articleKind:'announcement'},{...good,publishedAt:null}],'match_report');
 assert.match(brief,/1 gepubliceerde kwaliteitsvoorbeelden/);
 assert.match(brief,/2 inhoudelijke bodyalinea/);
 assert.doesNotMatch(brief,/Private old claim|More old words/);
 assert.equal(desk.exemplarInstructions([{...good,journalismScore:89}],'match_report'),'');
 assert.equal(desk.exemplarInstructions([good],'announcement'),'');
});

test('publication retains only reviewed scores bound to the exact public copy',()=>{
 const article={status:'published',articleKind:'announcement',headline:'VoetbalHub',standfirst:'Intro',body:['Eerste alinea.','Tweede alinea.'],publishedAt:'2026-12-01'};
 const reviewed={journalismScore:94,reliabilityScore:99,editorialChecks:{claimsIndependentlyChecked:true}};
 assert.deepEqual(desk.publicationExampleMetadata(article,null),{});
 assert.deepEqual(desk.publicationExampleMetadata(article,{...reviewed,reliabilityScore:101}),{});
 assert.deepEqual(desk.publicationExampleMetadata(article,{...reviewed,editorialChecks:{}}),{});
 const stored={...article,...desk.publicationExampleMetadata(article,reviewed)};
 assert.equal(stored.journalismScore,94);
 assert.equal(stored.reliabilityScore,99);
 assert.match(desk.exemplarInstructions([{...stored,headline:'Veldio'}],'announcement'),/1 gepubliceerde kwaliteitsvoorbeelden/);
 assert.equal(desk.exemplarInstructions([{...stored,body:['Gewijzigde tekst.']}],'announcement'),'');
 assert.equal(desk.exemplarInstructions([{...stored,journalismScore:99}],'announcement'),'');
 assert.equal(desk.exemplarInstructions([{...article,journalismScore:94,reliabilityScore:99}],'announcement'),'');
});

test('141A1 exhausted generic recovery cannot hide a documented competition repair',()=>{
 const now=Date.parse('2026-12-09T22:00:00Z');
 const record={matchId:'fd-cl-575415',category:'Champions League',publishedAt:'2026-12-08T22:00:00Z',verifiedFacts:['Champions League, competitiefase.']};
 const job={matchId:record.matchId,status:'review',reason:'editorial_review_required',failureStage:'quality',
  failureCategory:'journalistic_rejection',errorHash:'8e9193d0fc788077d7b3122ceb870b9a6d7d49691d912816dd8ff70341cc7e1e',
  recoveryHistory:[{action:'rewrite',evidence:'a'},{action:'alternate_writer',evidence:'a'}],checkpoint:'old'};
 const input={record,ageHours:24,maxAgeHours:48,evidence:'a',remaining:2,alternateWriter:true,now};
 assert.equal(desk.decide(job,input),'exhausted');
 assert.equal(desk.recoverForRound({...job},{...input,remaining:0}).action,'round_budget');
 assert.equal(desk.recoverForRound({...job},{...input,ageHours:49}).action,'expired');
 assert.equal(desk.recoverForRound({...job,errorHash:'unrelated'},input).action,'exhausted');
 assert.equal(desk.recoverForRound({...job},{...input,record:{...record,verifiedFacts:['Europa League.']}}).started,false);
 assert.equal(desk.recoverForRound({...job},{...input,record:{...record,matchId:'fd-cl-1'}}).started,false);
 assert.equal(desk.recoverForRound({...job,status:'published'},input).started,false);
 assert.equal(desk.recoverForRound({...job,status:'duplicate'},input).started,false);
 assert.deepEqual(desk.recoverForRound(job,input),{action:'verified_competition_name_repair',started:true,previousReason:'editorial_review_required'});
 assert.equal(job.status,'pending');
 assert.equal(job.checkpoint,undefined);
 assert.equal(job.recoveryHistory.length,3);
 assert.equal(job.recoveryHistory[2].action,'rewrite');
 job.status='review';
 assert.equal(desk.recoverForRound(job,{...input,evidence:'b'}).action,'exhausted');
});
test('141A1 central gate preserves generic budget and verified repair routing',()=>{
 const input={ageHours:1,maxAgeHours:48,evidence:'a',alternateWriter:true,remaining:2,now:1};
 const job={status:'review',failureStage:'quality',failureCategory:'journalistic_rejection'};
 assert.equal(desk.recoverForRound(job,input).action,'rewrite');
 job.status='review';
 assert.equal(desk.recoverForRound(job,input).action,'alternate_writer');
 job.status='review';
 assert.equal(desk.recoverForRound(job,input).action,'exhausted');
 const source=require('node:fs').readFileSync(require.resolve('../scripts/automatic-publication'),'utf8');
 const gate=source.indexOf('recoveryDesk.recoverForRound(job,');
 assert.ok(gate>0&&gate<source.indexOf("if(!started){",gate));
 assert.ok(!source.includes('editorialRecovery136.reopenEuropeanCompetitionName123(job,'));
});

test('141B2 only reopens the three documented score writing failures with current verified score context',()=>{
 const now=Date.parse('2026-12-10T16:00:00Z');
 const record={matchId:'fd-cl-575290',publishedAt:'2026-12-09T22:00:00Z',articleKind:'score_update',
  match:{homeTeam:'Club A',awayTeam:'Club B',homeScore:1,awayScore:1},
  verifiedFacts:['Club A – Club B eindigde in 1-1.','Ruststand 0-1.']};
 const make=()=>({matchId:record.matchId,status:'review',reason:'editorial_review_required',
  failureStage:'quality',failureCategory:'journalistic_rejection',
  errorHash:'77b31026cdb8d7b48c4a0b6f8dc76d640fc543b3fc4933fcf4bac902390cc156',
  recoveryHistory:[{action:'rewrite',evidence:'a'},{action:'alternate_writer',evidence:'a'}],checkpoint:'old'});
 const input={record,ageHours:18,maxAgeHours:48,evidence:'a',remaining:2,alternateWriter:true,now};
 assert.equal(desk.recoverForRound(make(),{...input,remaining:0}).action,'round_budget');
 assert.equal(desk.recoverForRound(make(),{...input,ageHours:49}).action,'expired');
 assert.equal(desk.recoverForRound({...make(),status:'published'},input).started,false);
 assert.equal(desk.recoverForRound({...make(),status:'duplicate'},input).started,false);
 assert.equal(desk.recoverForRound({...make(),errorHash:'unrelated'},input).started,false);
 assert.equal(desk.recoverForRound({...make(),reason:'software_error'},input).started,false);
 assert.equal(desk.recoverForRound(make(),{...input,record:{...record,matchId:'other'}}).started,false);
 assert.equal(desk.recoverForRound(make(),{...input,record:{...record,publishedAt:'2026-12-07'}}).started,false);
 assert.equal(desk.recoverForRound(make(),{...input,record:{...record,verifiedFacts:record.verifiedFacts.slice(0,1)}}).started,false);
 assert.equal(desk.recoverForRound(make(),{...input,record:{...record,verifiedFacts:[record.verifiedFacts[0],'Ruststand 2-1.']}}).started,false);
 const job=make();
 assert.equal(desk.recoverForRound(job,input).action,'verified_score_writing_repair');
 assert.equal(job.status,'pending');
 assert.equal(job.checkpoint,undefined);
 assert.equal(job.recoveryHistory.length,3);
 assert.equal(job.recoveryHistory[2].repair,'verified_score_writing_141b1');
 job.status='review';
 assert.equal(desk.recoverForRound(job,{...input,evidence:'b'}).action,'exhausted');
});

test('141B2 other two observed match identities are individually bound to their own rejection hash',()=>{
 const now=Date.parse('2026-12-10T16:00:00Z');
 for(const [matchId,errorHash] of [
  ['fd-cl-575280','ac0e91652d76ead015364670d8541df6a23b2fd304ad4c68623cd1875ed0b3b4'],
  ['fd-cl-575286','a0f1a509852c4dede2347a90886ac669ba51aa71f4381716fb993a3a617553d2']
 ]){
  const job={matchId,errorHash,status:'review',reason:'editorial_review_required',failureStage:'quality',
   failureCategory:'journalistic_rejection',recoveryHistory:[{action:'rewrite'},{action:'alternate_writer'}]};
  const record={matchId,publishedAt:'2026-12-09T22:00:00Z',articleKind:'score_update',
   match:{homeTeam:'Club A',awayTeam:'Club B',homeScore:2,awayScore:1},
   verifiedFacts:['Club A – Club B eindigde in 2-1.','Ruststand 0-1.']};
  const input={record,ageHours:18,maxAgeHours:48,evidence:'a',remaining:2,alternateWriter:true,now};
  assert.equal(desk.recoverForRound({...job,errorHash:'wrong'},input).started,false);
  assert.equal(desk.recoverForRound(job,input).started,true);
 }
});
test('recovery records a concrete reviewer finding even without a matching lesson',()=>{
 const job={status:'review',reason:'editorial_review_required',failureStage:'quality',failureCategory:'journalistic_rejection'};
 desk.remember(job,'match_report','De keeper stond volgens de bron op de reservebank.');
 const result=desk.recoverForRound(job,{...input,remaining:1,now:1234});
 assert.equal(result.started,true);
 assert.equal(job.recoveryHistory[0].finding,job.lastEditorialFinding);
 assert.equal(job.recoveryHistory[0].action,'rewrite');
});
