'use strict';
// A completed scan can be blocked editorially. Keep the report and the
// separate quality alert intact. Never convert a failed write into success.
function explainedBlock(r,env){
 const c=r.counts;
 if(env.GITHUB_EVENT_NAME!=='schedule'||r.validationOnly||r.focusSourceUrl||
    r.outcome!=='editorial_blocked'||!Array.isArray(r.processingErrors)||r.processingErrors.length||
    !c||c.readable<=0||!Number.isInteger(c.readable)||c.approved!==0||c.stored!==0||
    c.publicationAttempts!==0||c.published!==0||!Array.isArray(r.skipped)||!Array.isArray(r.signals))return false;
 if(c.selected>0&&!r.skipped.length)return false;
 switch(r.status){
  case 'editorial_rejected': return c.generated>0&&r.skipped.some(x=>x.reason)&&r.assessments?.some(a=>a.approved===false)===true;
  case 'editorial_waiting_for_artwork': return r.queue?.awaitingApprovedArtwork>0&&r.signals.some(x=>x.outcome==='awaiting_approved_artwork');
  case 'editorial_stalled': return c.selected===0&&c.attempted===0&&r.signals.some(x=>x.outcome==='editor_recovery_decision'&&x.action==='exhausted')&&
    (r.queue?.awaitingApprovedArtwork>0||r.signals.some(x=>x.outcome==='queue_review'));
  default:return false;
 }
}
module.exports={explainedBlock};
