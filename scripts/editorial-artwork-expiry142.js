'use strict';

// A due time only schedules another check. It cannot date a football result.
// Use the event timestamp stored by EditorialQueue.enqueue for verified results.
function expireArtworkRetries(queue,now,maxAgeHours,observed){
 if(!Number.isSafeInteger(now)||!Number.isFinite(maxAgeHours)||maxAgeHours<=0||
    !(observed instanceof Set))return [];
 const cutoff=now-maxAgeHours*3600000;
 const closed=[];
 for(const job of queue.records){
  if(job.status!=='retry'||job.failureStage!=='artwork'||
     job.failureCategory!=='missing_approved_artwork'||job.reason!=='awaiting_approved_artwork'||
     job.clubPreviewId||job.previewKickoff!=null||job.checkpoint!=null||
     typeof job.matchId!=='string'||!/^sm-[1-9]\d*$/.test(job.matchId)||
     job.dossierIdentity!=='match:'+job.matchId||observed.has(job.matchId))continue;
  const event=job.eventPublishedAt;
  // Require millisecond timestamps in the expected order, never infer missing dates.
  if(![event,job.createdAt,job.updatedAt,job.nextAttemptAt].every(t=>Number.isSafeInteger(t)&&t>=1e12)||
     event>=cutoff||event>job.createdAt||job.createdAt>job.updatedAt||
     job.updatedAt>job.nextAttemptAt||job.nextAttemptAt>now)continue;
  job.artworkExpiry142={eventPublishedAt:event,previousUpdate:job.updatedAt,
   previousReason:job.reason,closedAt:now,maxAgeHours};
  queue.finish(job,'skipped',now,{stage:'selection',category:'expired_story',reason:'expired_story'});
  closed.push(job.matchId);
 }
 return closed;
}
module.exports={expireArtworkRetries};
