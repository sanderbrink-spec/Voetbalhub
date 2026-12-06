'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const matches=require('../editorial-match55');
const guidance=require('../editorial-match-guidance133');
const recovery=require('../editorial-recovery136');
const desk=require('../editorial-desk-model');
const production=require('../scripts/automatic-publication');
const now=Date.parse('2026-11-09T10:00:00Z');
const base=()=>({
 id:'sm-19714597',competition:'eredivisie',resultSource:'Sportmonks Football API',
 resultExpiresAt:now+3600000,status:'FT',date:'2026-11-08T15:00:00Z',
 home:{name:'FC Twente'},away:{name:'Ajax'},goals:{home:2,away:2},
 halfTime:{home:1,away:1},round:'Speelronde 12'
});
const timeline=[
 {minute:15,extra:0,kind:'goal',player:'Speler Een',home:1,away:0},
 {minute:22,extra:0,kind:'goal',player:'Speler Twee',home:1,away:1},
 {minute:70,extra:0,kind:'goal',player:'Speler Drie',home:2,away:1},
 {minute:86,extra:0,kind:'goal',player:'Speler Vier',home:2,away:2}
];
test('half-time alone produces only a compact score update, never fabricated match depth',()=>{
 const record=matches.candidate(base(),now);
 assert.equal(record.articleKind,'score_update');
 assert.equal(production.matchGenerationIsCompact(record),true);
 assert.equal(record.verifiedFacts.length,3);
 const plan=guidance.paragraphPlan(record);
 assert.equal(plan.format,'compact');
 assert.deepEqual(plan.lead,['F1']);
 assert.deepEqual(plan.body[0].factIds,['F2','F3']);
 assert.match(guidance.writingPrompt(record),/EXACT ÉÉN/);
 assert.equal(desk.draftIssues({
  headline:'FC Twente en Ajax spelen gelijk in Enschede',
  standfirst:'FC Twente en Ajax sloten hun competitieduel af met een gelijkspel van 2-2.',
  body:['Het duel vond plaats op 8 november in de Eredivisie, tijdens speelronde 12. Bij rust was de stand 1-1.']
 },true).some(s=>s.startsWith('Tekst: 3 tot 5')),false);
});
test('a verified four-goal sequence supports a three-section detailed plan',()=>{
 const record=matches.candidate({...base(),goalTimeline:timeline},now);
 assert.equal(record.articleKind,'match_report');
 assert.equal(production.matchGenerationIsCompact(record),false);
 assert.equal(record.verifiedFacts.length,7);
 const plan=guidance.paragraphPlan(record);
 assert.equal(plan.format,'rich');
 assert.equal(plan.body.length,3);
 assert.deepEqual(plan.body[0].factIds,['F4','F5']);
 assert.deepEqual(plan.body[1].factIds,['F6','F7']);
 assert.deepEqual(plan.body[2].factIds,['F2','F3']);
 assert.equal(new Set(plan.body.flatMap(x=>x.factIds)).size,6);
 assert.match(guidance.writingPrompt(record),/EXACT DRIE/);
 assert.deepEqual(guidance.allowedScores(record.verifiedFacts).sort(),['1-0','1-1','2-1','2-2']);
});
test('a prior v136 rejection receives one genuine new v137 review only while recent',()=>{
 const record=matches.candidate({...base(),goalTimeline:timeline},now);
 const job={status:'review',matchId:record.matchId,attempts:1,failureStage:'quality',
 failureCategory:'journalistic_rejection',writerRecoveryRevision:'match-writer-136',
 checkpoint:{draft:{headline:'rejected'}}};
 assert.equal(recovery.reopenVerifiedMatch(job,record,now),true);
 assert.equal(job.status,'pending');
 assert.equal(job.checkpoint,undefined);
 job.status='review';
 assert.equal(recovery.reopenVerifiedMatch(job,record,now),false);
 assert.equal(recovery.reopenVerifiedMatch({...job,writerRecoveryRevision:'match-writer-136'},
  {...record,publishedAt:'2026-10-30T12:00:00Z'},now),false);
});

test('non-match news retains its existing compact policy',()=>{
 assert.equal(production.matchGenerationIsCompact(null,true),true);
 assert.equal(production.matchGenerationIsCompact(null,false),false);
});

test('v138 repairs the previously rejected v137 packet once and never bypasses freshness or verdict',()=>{
 const record=matches.candidate({...base(),goalTimeline:timeline},now);
 const job={status:'review',matchId:record.matchId,attempts:3,failureStage:'quality',failureCategory:'journalistic_rejection',writerRecoveryRevision:'match-evidence-plan-137',checkpoint:{draft:{headline:'rejected'}}};
 assert.equal(recovery.reopenVerifiedMatch(job,record,now),true);
 assert.equal(job.status,'pending');
 assert.equal(job.attempts,0);
 assert.equal(job.checkpoint,undefined);
 assert.equal(job.writerRecoveryRevision,recovery.REVISION);
 job.status='review';
 assert.equal(recovery.reopenVerifiedMatch(job,record,now),false);
 const rejected={...job,writerRecoveryRevision:'match-evidence-plan-137',failureCategory:'temporary_source_failure'};
 assert.equal(recovery.reopenVerifiedMatch(rejected,record,now),false);
 const stale={...job,writerRecoveryRevision:'match-evidence-plan-137'};
 assert.equal(recovery.reopenVerifiedMatch(stale,{...record,publishedAt:'2026-11-06T11:00:00Z'},now),false);
});

test('106C: one source-backed replay for only two current, exact name rejections',()=>{
 const crypto=require('node:crypto');
 const at=Date.parse('2026-11-22T16:36:00Z');
 for(const [matchId,proof,unknown] of [
  ['sm-19714585','Bruno Martins Indi','Indi van Sparta'],
  ['sm-19714590','Willem II','Willem II-speler']]){
  const reason='Kwaliteitscontrole na 2 herschrijvingen: Controleer namen die niet in de aangeleverde feiten staan: '+unknown+'.';
  const record={matchId,articleKind:'match_report',publishedAt:'2026-11-21T18:00:00Z',verifiedFacts:['Match verified: '+proof]};
  const base={matchId,status:'review',failureStage:'quality',failureCategory:'journalistic_rejection',attempts:2,errorHash:crypto.createHash('sha256').update(reason).digest('hex'),checkpoint:{draft:{headline:'rejected'}},writerRecoveryRevision:'match-structure-gate-138'};
  assert.equal(recovery.reopenVerifiedMatchNames106C({...base},{...record,verifiedFacts:['unrelated']},at),false);
  assert.equal(recovery.reopenVerifiedMatchNames106C({...base,errorHash:'mismatch'},record,at),false);
  assert.equal(recovery.reopenVerifiedMatchNames106C({...base},record,at+50*3600000),false);
  const job={...base};
  assert.equal(recovery.reopenVerifiedMatchNames106C(job,record,at),true);
  assert.equal(job.status,'pending');assert.equal(job.attempts,0);
  assert.equal(job.checkpoint,undefined);assert.equal(job.nameIdentityRecovery106C,true);
  job.status='review';assert.equal(recovery.reopenVerifiedMatchNames106C(job,record,at),false);
 }
 assert.equal(recovery.reopenVerifiedMatchNames106C({matchId:'sm-111',status:'review'},
  {matchId:'sm-111',articleKind:'match_report',publishedAt:'2026-11-21T18:00:00Z',verifiedFacts:['Bruno Martins Indi']},at),false);
});

test('136: a verified sole goal reaches compact body and permits one evidence-based new review',()=>{
 const fixture={...base(),goals:{home:1,away:0},halfTime:{home:0,away:0},goalTimeline:[{minute:67,extra:0,kind:'goal',player:'Speler Een',home:1,away:0,scorerSide:'home'}]};
 const record=matches.candidate(fixture,now);
 assert.equal(record.articleKind,'score_update');
 assert.match(record.verifiedFacts.at(-1),/minuut 67.*Speler Een/);
 const plan=guidance.paragraphPlan(record);
 assert.deepEqual(plan.body[0].factIds,['F2','F3','F4']);
 const job={matchId:record.matchId,status:'review',failureStage:'quality',failureCategory:'journalistic_rejection',writerRecoveryRevision:recovery.REVISION,checkpoint:{draft:{}}};
 assert.equal(recovery.reopenVerifiedMatch(job,record,now),true);
 assert.equal(job.checkpoint,undefined);
 job.status='review';
 assert.equal(recovery.reopenVerifiedMatch(job,record,now),false);
 const noGoal=matches.candidate({...fixture,goalTimeline:[]},now);
 assert.equal(recovery.reopenVerifiedMatch({...job,singleGoalEvidenceRecovery136:false},noGoal,now),false);
});

test('136: compact writer and desk share a bounded two-paragraph contract; layout repair preserves every word',()=>{
 const record={articleKind:'score_update',verifiedFacts:['Resultaat 0-1.','Speelronde 13.','Ruststand 0-0.','Volgens de Sportmonks-wedstrijdregistratie viel in minuut 24 een benutte strafschop van Speler Een, waarna de stand 0-1 was.','Sportmonks registreerde voor Ajax 4 en voor FC Twente 6 bij schoten.']};
 assert.deepEqual(guidance.paragraphPlan(record).body.map(x=>x.factIds),[['F2','F3','F4'],['F5']]);
 const draft={headline:'Ajax verliest thuisduel tegen FC Twente',standfirst:'Ajax verloor het duel met FC Twente met 0-1.',body:['De ontmoeting maakte deel uit van de dertiende speelronde.','Bij rust stond het nog 0-0.','Speler Een benutte in minuut 24 een strafschop voor FC Twente.']};
 const fixed=guidance.repairCompactLayout(record,draft);
 assert.equal(fixed.body.length,1);
 assert.equal(fixed.body.join(' '),draft.body.join(' '));
 assert.equal(desk.draftIssues(fixed,true).some(s=>s.startsWith('Compacte tekst')),false);
 const excessive={...draft,body:[Array(140).fill('woord').join(' ')]};
 assert.equal(guidance.repairCompactLayout(record,excessive),excessive);
 assert.equal(guidance.repairCompactLayout({...record,articleKind:'match_report',matchEvidence:{}},draft),draft);
});
test('136: recorded compact layout rejection can be reopened once without carrying old approvals',()=>{
 const crypto=require('node:crypto');
 const record={matchId:'sm-123',articleKind:'score_update',verifiedFacts:['Resultaat.','Ruststand.'],publishedAt:'2026-11-09T09:00:00Z'};
 const job={matchId:record.matchId,status:'review',failureStage:'quality',failureCategory:'journalistic_rejection',writerRecoveryRevision:recovery.REVISION,errorHash:crypto.createHash('sha256').update('Kwaliteitscontrole na 2 herschrijvingen: Compacte tekst: één of twee korte inhoudelijke alinea’s.').digest('hex'),checkpoint:{draft:{}}};
 assert.equal(recovery.reopenVerifiedMatch(job,record,now),true);
 assert.equal(job.checkpoint,undefined);
 job.status='review';
 assert.equal(recovery.reopenVerifiedMatch(job,record,now),false);
});

test('136 evidence-first: select a proven result/shot contrast, not a list of numbers',()=>{
 const record={articleKind:'score_update',match:{homeTeam:'Club A',awayTeam:'Club B',homeScore:0,awayScore:1},verifiedFacts:['Club A – Club B eindigde in 0-1.','Premier League, speelronde 12, gespeeld op 2026-11-29.','Ruststand 0-1.','Volgens de Sportmonks-wedstrijdregistratie viel in minuut 8 een benutte strafschop van Speler Een, waarna de stand 0-1 was.','Sportmonks registreerde voor Club A 26 en voor Club B 6 bij schoten.','Sportmonks registreerde voor Club A 8 en voor Club B 2 bij schoten op doel.','Sportmonks registreerde voor Club A 65% en voor Club B 35% bij balbezit.']};
 const plan=guidance.compactNewsAssignment(record);
 assert.equal(plan.angle,'uitslag_tegen_schotverhouding');
 assert.deepEqual(plan.leadFactIds,['F1','F5']);
 assert.deepEqual(plan.bodySections[0].factIds,['F4','F2','F3']);
 assert.equal(plan.bodySections.length,1);
 assert.match(guidance.writingPrompt(record),/compactNewsAssignment/);
 assert.match(guidance.revisionPrompt(record),/niet door de tekst langer te maken/);
 assert.equal(guidance.compactNewsAssignment({...record,match:{...record.match,homeScore:1,awayScore:0}}).angle,'beslissend_doelpunt');
 assert.equal(guidance.compactNewsAssignment({...record,articleKind:'match_report'}),null);
});
test('136 evidence-first: a card is an incident, not evidence of a club relationship',()=>{
 const record={articleKind:'score_update',verifiedFacts:['Club A – Club B eindigde in 0-1.','Volgens de Sportmonks-wedstrijdregistratie viel in minuut 43 een doelpunt van Speler Een, waarna de stand 0-1 was.','Volgens de Sportmonks-wedstrijdregistratie kreeg Speler Twee een tweede gele kaart in minuut 90+1.']};
 const plan=guidance.compactNewsAssignment(record);
 assert.deepEqual(plan.mandatoryIncidentIds,['F3']);
 assert.deepEqual(plan.bodySections[0].factIds,['F2','F3']);
 assert.match(guidance.writingPrompt(record),/zonder zelf de club van de speler in te vullen/);
});

// Regression: owner-observed Klassieker article, dry data dump versus readable copy.
test('136: statistics dump is rejected by the shared publication gate',()=>{
 const rejected={"articleKind":"match_report","draft":{"headline":"Feyenoord en Ajax delen de punten","standfirst":"Feyenoord en Ajax eindigden hun competitieduel met een gelijkspel.","body":["De wedstrijd tussen Feyenoord en Ajax vond plaats op 29 november 2026 in de Eredivisie, speelronde 14. Bij rust stond het 1-1. Feyenoord had 59% balbezit tegenover 41% voor Ajax. Daarnaast registreerde Feyenoord 16 schoten waarvan 4 op doel, terwijl Ajax 10 schoten produceerde met 5 op doel. Ook waren er 8 hoekschoppen voor Feyenoord en 2 voor Ajax.","De openingstreffer kwam al vroeg in de wedstrijd toen Julian Brandt in de 4e minuut scoorde voor Ajax. Daarna maakte Luciano Valente namens Feyenoord gelijk.","In de tweede helft miste Nacho Ferri in de 67e minuut een strafschop voor Feyenoord. Dit was het enige noemenswaardige incident dat later in de wedstrijd plaatsvond."]}};
 const improved={"articleKind":"match_report","draft":{"headline":"Feyenoord laat kans op zege tegen Ajax liggen","standfirst":"Feyenoord en Ajax deelden de punten in De Klassieker. Nacho Ferri miste na rust een strafschop.","body":["Julian Brandt zette Ajax in de vierde minuut op voorsprong. Luciano Valente bracht Feyenoord nog voor rust langszij.","Ferri kreeg in de 67e minuut de kans om Feyenoord op voorsprong te zetten vanaf de strafschopstip, maar miste.","Feyenoord kwam tot zestien schoten en Ajax tot tien. De Amsterdammers schoten vijf keer op doel, tegenover vier voor Feyenoord."]}};
 assert.equal(desk.matchNarrativeIssues(rejected).length,4);
 assert.ok(desk.publicationIssues(rejected).some(s=>s.includes('Statistiekenlijst')));
 assert.deepEqual(desk.matchNarrativeIssues(improved),[]);
 assert.deepEqual(desk.matchNarrativeIssues({...rejected,articleKind:'preview'}),[]);
});

// Evidence-only decision training, not a model-weight change.
test('senior desk: choose a meaningful missed penalty angle over a statistic inventory',()=>{
 const record={"articleKind":"match_report","match":{"homeScore":1,"awayScore":1},"verifiedFacts":["Club A – Club B eindigde in 1-1.","Volgens de Sportmonks-wedstrijdregistratie viel in minuut 4 een doelpunt van Speler Een, waarna de stand 0-1 was.","Volgens de Sportmonks-wedstrijdregistratie miste Speler Twee een strafschop in minuut 67.","Sportmonks registreerde voor Club A 16 en voor Club B 10 bij schoten."]};
 const plan=guidance.editorialAngleTraining(record);
 assert.equal(plan.selected.angle,'gemiste_strafschop_bij_gelijkspel');
 assert.deepEqual(plan.selected.ids,['F1','F3']);
 assert.deepEqual(plan.mustCover,['F3']);
 assert.equal(guidance.editorialAngleTraining({verifiedFacts:[]}).selected,null);
 assert.equal(guidance.editorialAngleTraining({match:{homeScore:1,awayScore:0},verifiedFacts:['Uitslag 1-0.']}).selected.angle,'uitslag_zonder_extra_duiding');
 assert.match(guidance.writingPrompt(record),/Redactieopleiding/);
});

test('138B: fact allocation excludes surplus statistics but retains verified incidents',()=>{
 const record=matches.candidate({...base(),goalTimeline:timeline},now);
 const extra=['Sportmonks registreerde voor FC Twente 55 en voor Ajax 45 bij balbezit.','Sportmonks registreerde voor FC Twente 12 en voor Ajax 8 bij schoten.','Sportmonks registreerde voor FC Twente 5 en voor Ajax 3 bij schoten op doel.','Sportmonks registreerde voor FC Twente 7 en voor Ajax 2 bij hoekschoppen.'];
 const packet={...record,verifiedFacts:[...record.verifiedFacts,...extra]};
 const plan=guidance.paragraphPlan(packet);
 const assigned=plan.body.flatMap(p=>p.factIds).map(id=>packet.verifiedFacts[Number(id.slice(1))-1]);
 assert.deepEqual(assigned.filter(f=>f.startsWith('Sportmonks registreerde voor ')),[extra[1],extra[2]]);
 assert.ok(assigned.includes(record.verifiedFacts[3]));
 assert.equal(packet.verifiedFacts.length,record.verifiedFacts.length+4);
 const compact=guidance.paragraphPlan({...packet,articleKind:'score_update',matchEvidence:null});
 assert.equal(compact.body.flatMap(p=>p.factIds).map(id=>packet.verifiedFacts[Number(id.slice(1))-1]).filter(f=>f.startsWith('Sportmonks registreerde voor ')).length,2);
});

test('138B proven sporting stakes take priority over ordinary goals, but never imply relegation',()=>{
 const record={articleKind:'match_report',match:{homeScore:2,awayScore:1},verifiedFacts:['Club A – Club B eindigde in 2-1.','Volgens de Sportmonks-wedstrijdregistratie viel in minuut 4 een doelpunt van Speler Een, waarna de stand 1-0 was.','Volgens de Sportmonks-wedstrijdregistratie viel in minuut 70 een doelpunt van Speler Twee, waarna de stand 2-1 was.','Volgens het officiële wedstrijdverslag heeft Club B 11 wedstrijden op rij niet gewonnen.','Volgens het officiële wedstrijdverslag staat Club B op de 17e plaats.']};
 const angle=guidance.editorialAngleTraining(record).selected;
 assert.equal(angle.angle,'geverifieerd_sportief_belang');assert.deepEqual(angle.ids,['F1','F4','F5']);
 assert.ok(guidance.paragraphPlan(record).lead.includes('F4'));
 assert.match(angle.question,/degradatiegevaar alleen wanneer dat afzonderlijk bewezen is/);
});

test('139: writing packet limits real inputs, reindexes fact IDs and preserves full independent evidence',()=>{
 const record=matches.candidate({...base(),goalTimeline:timeline},now);
 const stats=['Sportmonks registreerde voor FC Twente 55 en voor Ajax 45 bij balbezit.','Sportmonks registreerde voor FC Twente 12 en voor Ajax 8 bij schoten.','Sportmonks registreerde voor FC Twente 5 en voor Ajax 3 bij schoten op doel.','Sportmonks registreerde voor FC Twente 7 en voor Ajax 2 bij hoekschoppen.'];
 const incident='Volgens de Sportmonks-wedstrijdregistratie kreeg L. Echteld een directe rode kaart in minuut 80.';
 const full={...record,match:{...record.match,venueName:'Unverified venue'},verifiedFacts:[...record.verifiedFacts,stats[0],incident,...stats.slice(1)]};
 const original=JSON.stringify(full);
 const initial=guidance.writerPacket(full);
 assert.equal(initial.verifiedFacts.filter(f=>f.startsWith('Sportmonks registreerde voor ')).length,1);
 const revision=guidance.writerPacket(full,'Statistiekenlijst in plaats van voetbaljournalistiek');
 assert.equal(revision.verifiedFacts.some(f=>f.startsWith('Sportmonks registreerde voor ')),false);
 assert.equal(revision.allowedNumbers.includes('55'),false);
 assert.equal(revision.match.venueName,undefined);
 for(const packet of [initial,revision]){
  assert.ok(packet.verifiedFacts.includes(incident));
  assert.ok(packet.editorialAngleTraining.mustCover.map(id=>packet.verifiedFacts[Number(id.slice(1))-1]).includes(incident));
  assert.equal(packet.paragraphPlan.format,'rich');
  assert.ok(packet.paragraphPlan.body.flatMap(p=>p.factIds).every(id=>packet.verifiedFacts[Number(id.slice(1))-1]));
 }
 assert.equal(JSON.stringify(full),original);
});
test('139: an exact abbreviated name and card in the same clause is recognized, unrelated clauses are not',()=>{
 const record={articleKind:'match_report',verifiedFacts:['Volgens de Sportmonks-wedstrijdregistratie kreeg L. Echteld een directe rode kaart in minuut 80.']};
 assert.deepEqual(guidance.verifiedIncidentCoverageIssues(record,{body:['L. Echteld kreeg een rode kaart in minuut 80.']}),[]);
 assert.ok(guidance.verifiedIncidentCoverageIssues(record,{body:['L. Echteld was aanwezig. Speler Twee kreeg een rode kaart.']}).some(x=>x.includes('L. Echteld')));
 assert.ok(guidance.verifiedIncidentCoverageIssues(record,{body:['P. Echteld kreeg een rode kaart.']}).some(x=>x.includes('L. Echteld')));
});
