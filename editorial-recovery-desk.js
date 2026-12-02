'use strict';

const rewriteBrief = 'Kies het belangrijkste aantoonbare nieuwsfeit als opening. Bouw de tekst opnieuw op uit afzonderlijke feiten. Geef elk detail één plek. Gebruik een andere volgorde en eigen formuleringen. Schrijf alleen oorzaken en gevolgen die de bronnen expliciet bevestigen.';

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

module.exports = {decide, reopen, rewriteBrief, researchFragments};
