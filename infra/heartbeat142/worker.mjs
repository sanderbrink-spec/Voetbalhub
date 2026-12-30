import watchdog from '../../scripts/editorial-watchdog113.js';

const API='https://api.github.com/repos/sanderbrink-spec/Voetbalhub/actions/workflows/';
const PRODUCTION='automatic-publication.yml';
const WATCHDOG='editorial-watchdog.yml';
const AGE_MS=5*60*1000;

async function request(fetcher,token,path,init={}){
 const response=await fetcher(API+path,{
  ...init,redirect:'error',
  headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'X-GitHub-Api-Version':'2022-11-28','User-Agent':'Veldio-external-heartbeat',...(init.headers||{})}
 });
 if(!response.ok)throw Error('GitHub API HTTP '+response.status);
 return response;
}
async function runs(fetcher,token,workflow){
 const data=await (await request(fetcher,token,workflow+'/runs?branch=main&per_page=20')).json();
 if(!Array.isArray(data?.workflow_runs)||data.workflow_runs.some(r=>!r||typeof r.status!=='string'))throw Error('Invalid workflow history');
 return data.workflow_runs;
}
export async function tick(env,{fetcher=fetch,now,scheduledTime,clock=now===undefined?Date.now:()=>now}={}){
 now=clock();
 const token=env.GITHUB_HEARTBEAT_TOKEN;
 if(typeof token!=='string'||!token.trim())return {status:'missing_secret'};
 const slot=scheduledTime===undefined?undefined:watchdog.externalSlot142D(scheduledTime,now);
 if(slot===null)return {status:'skipped',reason:'invalid_external_slot'};
 const production=await runs(fetcher,token,PRODUCTION);
 const decision=watchdog.publicationOpportunity117(production,now,slot);
 if(!decision.allowed)return {status:'skipped',reason:decision.reason};
 const monitors=await runs(fetcher,token,WATCHDOG);
 if(monitors.some(r=>r.status!=='completed'))return {status:'skipped',reason:'watchdog_active'};
 let retryFailedSchedule=false;
 if(monitors.some(r=>{
  // A filtered workflow_run never entered the monitor job. It could not
  // have requested a writer and must not consume the external quarter.
  if(r.status==='completed'&&r.conclusion==='skipped')return false;
  const created=Date.parse(r.created_at||'');
  const age=now-created;
  // A failed scheduled check may have dispatched before failing. Re-read
  // production first. Never retry a dispatch or an ambiguous event.
  if(slot!==undefined && r.event==='schedule' && r.conclusion==='failure' &&
     created<slot && age<AGE_MS){
   retryFailedSchedule=true;
   return false;
  }
  return Number.isFinite(age)&&age>=0&&age<AGE_MS;
 }))return {status:'skipped',reason:'watchdog_recent'};
 if(retryFailedSchedule){
  const fresh=await runs(fetcher,token,PRODUCTION);
  const retry=watchdog.publicationOpportunity117(fresh,clock(),slot);
  if(!retry.allowed)return {status:'skipped',reason:retry.reason};
 }
 if(slot!==undefined && watchdog.externalSlot142D(slot,clock())===null)
  return {status:'skipped',reason:'invalid_external_slot'};
 // Start only the existing guarded watchdog, never a writer or publisher.
 // Default is observation only. No public HTTP endpoint accepts dispatches.
 if(env.ENABLE_DISPATCH!=='true')return {status:'dry_run',reason:decision.reason};
 await request(fetcher,token,WATCHDOG+'/dispatches',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify(slot===undefined?{ref:'main'}:{ref:'main',inputs:{external_slot:String(slot)}})
 });
 return {status:'watchdog_requested'};
}
export default {
 async scheduled(event,env,_ctx){
  const result=await tick(env,{scheduledTime:event?.scheduledTime??null});
  console.log(JSON.stringify(result));
 }
};
