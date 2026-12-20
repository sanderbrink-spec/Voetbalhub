'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {explainedBlock}=require('./editorial-outcome142');
const {evidenceIssues}=require('../editorial-facts');
const {writerPacket,omitStatistics}=require('../editorial-match-guidance133');
const match={homeTeam:'FC Utrecht',awayTeam:'SC Heerenveen',homeScore:0,awayScore:0};
const facts=['FC Utrecht en SC Heerenveen speelden 0-0.'];
test('142D Hoewel SC requires the whole registered and evidenced club',()=>{
 const flags=(team,proof=facts,m=match)=>evidenceIssues({headline:'Hoewel '+team+' gelijkspeelde',body:[]},proof,m).some(x=>x.includes('Hoewel SC'));
 assert.equal(flags('SC Heerenveen'),false);
 for(const team of ['SC HeerenveenX','SC Zwolle','SC Heerenveen-Oost'])assert.ok(flags(team));
 assert.ok(flags('SC Heerenveen',[]));assert.ok(flags('SC Heerenveen',facts,null));
});
test('142D later quality feedback cannot restore discarded statistics',()=>{
 const record={articleKind:'score_update',match,verifiedFacts:[...facts,'Sportmonks registreerde voor FC Utrecht 12 en voor SC Heerenveen 8 bij schoten.']};
 assert.equal(writerPacket(record).verifiedFacts.length,2);
 const previous=omitStatistics(false,'Statistiekenlijst in plaats van voetbaljournalistiek');
 assert.deepEqual(writerPacket(record,'Journalistieke kwaliteit lager dan 85.',previous).verifiedFacts,facts);
 assert.equal(record.verifiedFacts.length,2);
});
test('142D classify explained scheduled blocks only, never failed writes or proof runs',()=>{
 const env={GITHUB_EVENT_NAME:'schedule'};
 const r={status:'editorial_rejected',outcome:'editorial_blocked',processingErrors:[],counts:{readable:86,selected:1,attempted:1,generated:1,approved:0,stored:0,publicationAttempts:0,published:0},signals:[],skipped:[{reason:'quality'}],assessments:[{approved:false}]};
 assert.ok(explainedBlock(r,env));
 for(const patch of [{focusSourceUrl:'proof'},{validationOnly:true},{processingErrors:[{}]},{skipped:[]},{counts:{...r.counts,publicationAttempts:1}},{outcome:'error'},{assessments:[]}])assert.equal(explainedBlock({...r,...patch},env),false);
 assert.equal(explainedBlock(r,{GITHUB_EVENT_NAME:'workflow_dispatch'}),false);
 const wait={...r,counts:{...r.counts,selected:0,attempted:0,generated:0},status:'editorial_waiting_for_artwork',queue:{awaitingApprovedArtwork:7},signals:[{outcome:'awaiting_approved_artwork'}]};
 assert.ok(explainedBlock(wait,env));
 assert.ok(explainedBlock({...wait,status:'editorial_stalled',signals:[{outcome:'editor_recovery_decision',action:'exhausted'}]},env));
});

test('142D exact corrected score update gets one fresh assessment within the existing budget',()=>{
 const {recoverForRound}=require('../editorial-recovery-desk');
 const evidence='65539abfd73837cf789e83909a1c4b75241c04f18960737c42f347717381bf07',now=1797735000000;
 const job={matchId:'sm-19714555',status:'review',reason:'editorial_review_required',failureStage:'quality',failureCategory:'journalistic_rejection',eventPublishedAt:1797710400000,errorHash:'f83b09bc16d074218ae191ba7d7f538af1e6b5cc7d1dc0aefae959fcc3086d58',recoveryHistory:[{action:'rewrite',evidence},{action:'alternate_writer',evidence}],checkpoint:{draft:'old'}};
 const args={now,evidence,ageHours:7,maxAgeHours:48,remaining:1,record:{matchId:job.matchId,articleKind:'score_update',match}};
 for(const patch of [{remaining:0},{evidence:'changed'},{now:now+48*3600000},{record:{...args.record,match:{...match,homeScore:1}}}])assert.equal(recoverForRound({...job},{...args,...patch}).started,false);
 for(const patch of [{status:'published'},{errorHash:'other'},{reason:'software_error'}])assert.equal(recoverForRound({...job,...patch},args).started,false);
 assert.equal(recoverForRound(job,args).started,true);
 assert.equal(job.checkpoint,undefined);assert.equal(job.recoveryHistory.length,3);
 assert.equal(recoverForRound({...job,status:'review'},args).started,false);
});
