'use strict';

const rewriteBrief = 'Kies het belangrijkste aantoonbare nieuwsfeit als opening. Bouw de tekst opnieuw op uit afzonderlijke feiten. Geef elk detail één plek. Gebruik een andere volgorde en eigen formuleringen. Schrijf alleen oorzaken en gevolgen die de bronnen expliciet bevestigen.';

const lessons = [
 {id:'statistics', pattern:/statistiekenlijst|cijferzinnen|opsomming van statistieken/i, instruction:'Gebruik alleen de statistiek die het gekozen wedstrijdmoment verduidelijkt. Vervang een cijferlijst door een geverifieerde gebeurtenis.'},
 {id:'originality', pattern:/bronoverlap|woordelijk|letterlijke overname/i, instruction:'Bouw de tekst vanuit de afzonderlijke feiten opnieuw op. Kies een eigen ordening en laat overbodige brondetails weg.'},
 {id:'unsupported', pattern:/onbewezen|niet.geverifieerd|niet aangeleverd|onvoldoende bewijs/i, instruction:'Schrap iedere interpretatie zonder specifiek bronbewijs. Een tijdsvolgorde bewijst geen oorzaak.'},
 {id:'language', pattern:/onnatuurlijk|taalfout|zinsbouw|vertaald Nederlands/i, instruction:'Gebruik gewone Nederlandse voetbalwerkwoorden. Lees elke zin op natuurlijk taalgebruik en herschrijf letterlijke vertalingen.'}
];

function remember(job, kind, rejection) {
 const ids=lessons.filter(lesson=>lesson.pattern.test(rejection)).map(lesson=>lesson.id);
 if (!ids.length) return;
 job.editorLessons={kind, ids:[...new Set([...(job.editorLessons?.ids || []), ...ids])]};
}

function instructions(records, kind, job) {
 const relevant=records.filter(record=>record.editorLessons?.kind===kind);
 const score=id=>relevant.filter(record=>record.editorLessons.ids.includes(id)).length+
  (job.editorLessons?.ids.includes(id)?records.length+1:0);
 return lessons.map(lesson=>({lesson,count:score(lesson.id)}))
  .filter(entry=>entry.count>0).sort((a,b)=>b.count-a.count).slice(0,2)
  .map(entry=>entry.lesson.instruction).join(' ');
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
 job.recoveryHistory = [...(job.recoveryHistory || []), {action, evidence, at:now}];
 job.status = 'pending';
 job.attempts = 0;
 job.nextAttemptAt = now;
 delete job.checkpoint;
 return true;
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

module.exports = {decide, reopen, rewriteBrief, researchFragments, remember, instructions};
