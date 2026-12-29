'use strict';
// Internal subscription audit: never return raw provider payloads, credentials,
// or claim that an empty data window means a league is not subscribed.
const {EDITORIAL_LEAGUES}=require('./sportmonks-football');
const fields=['scores','events','statistics','lineups','formations','coaches','referees','venue','sidelined'];
const include=['participants','scores','events','statistics','lineups','formations','coaches','referees','venue','sidelined'].join(';');
const day=t=>new Date(t).toISOString().slice(0,10);
async function audit({token,fetcher=fetch,sourceBody=async r=>r.text(),now=Date.now(),maxCalls=20}={}){
 if(!token||!Number.isFinite(now))return {status:'not_configured',requests:0};
 const limit=Math.min(30,Math.max(2,Number.isInteger(maxCalls)?maxCalls:20));
 let requests=0,stop=null;
 const deadline=Date.now()+40000;
 const errors=[], quotas={};
 async function request(path,params={},objectAllowed=false){
  if(Date.now()>=deadline)stop=stop||'time_budget';
  if(stop||requests>=limit){stop=stop||'request_budget';return null;}
  const url=new URL('https://api.sportmonks.com/v3/'+path);
  for(const [key,value] of Object.entries(params))url.searchParams.set(key,String(value));
  
  requests++;
  try{
   const response=await fetcher(url.href,{headers:{Authorization:token},redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!response.ok){
    if(response.status===422&&path.endsWith('/jerseys')){
     const reply=JSON.parse(await sourceBody(response));
     const fields=Object.keys(reply.errors||{}).filter(x=>/^[a-zA-Z_]{1,24}$/.test(x));
     const terms=String(reply.message||'').match(/(?:season|team|filter|date|type|colour|color|format|style|player|jersey|fixture|size|parameter|include|league|year|round|stage|id|missing|required|mandatory)[a-z_]{0,14}/ig);
     return {error:'http_422',fields,terms};
    }
    try{await response.body?.cancel();}catch{}
    if([401,429].includes(response.status))stop='http_'+response.status;
    return {error:'http_'+response.status};
   }
   const payload=JSON.parse(await sourceBody(response));
   const r=payload.rate_limit;
   if(r&&typeof r.requested_entity==='string'&&Number.isFinite(r.remaining)){
    quotas[r.requested_entity]={remaining:r.remaining,resetSeconds:Number.isFinite(r.resets_in_seconds)?r.resets_in_seconds:null};
    if(r.remaining<=25)stop='quota_reserve';
   }
   if(!Array.isArray(payload.data)&&!(objectAllowed&&payload.data&&typeof payload.data==='object'))return {error:'invalid_data'};
   return payload;
  }catch{return {error:'unavailable'};}
 }
 const cat=await request('my/leagues');
 if(!cat||cat.error)return {status:'catalogue_unavailable',reason:cat?.error||stop,requests,quotas};
 const catalogue=new Map();
 for(const row of cat.data){
  if(!Number.isSafeInteger(row?.id)||row.id<=0||typeof row.name!=='string'||!row.name.trim())continue;
  if(row.sport_id!=null&&row.sport_id!==1)continue;
  catalogue.set(row.id,{id:row.id,name:row.name.trim().slice(0,120),configured:Object.values(EDITORIAL_LEAGUES).includes(row.id),fixtures:0,finals:0,coverage:Object.fromEntries(fields.map(f=>[f,0])),windowComplete:false});
 }
 const ids=[...catalogue.keys()];
 let activeSeason;
 const seen=new Set();
 const from=day(now-3*86400000),to=day(now+2*86400000);
 for(let offset=0;offset<ids.length&&!stop;offset+=10){
  const group=ids.slice(offset,offset+10);
  let complete=false;
  for(let page=1;page<=10&&!stop;page++){
   const path='football/fixtures/between/'+from+'/'+to;
   const params={filters:'fixtureLeagues:'+group.join(','),include,per_page:50,page};
   let result=await request(path,params);
   if(!stop&&['http_400','http_403','http_422'].includes(result?.error)){
    errors.push({leagueIds:group,reason:'extended_includes_'+result.error});
    result=await request(path,{...params,include:'participants;scores;events;statistics;venue'});
    if(!stop&&['http_400','http_403','http_422'].includes(result?.error)){
     errors.push({leagueIds:group,reason:'standard_includes_'+result.error});
     result=await request(path,{...params,include:'participants;scores'});
    }
   }
   if(!result||result.error){errors.push({leagueIds:group,reason:result?.error||stop});break;}
   if(result.data.length>50||result.data.some(row=>!Number.isSafeInteger(row?.id)||!group.includes(row.league_id)||seen.has(row.id))||new Set(result.data.map(row=>row.id)).size!==result.data.length){
    errors.push({leagueIds:group,reason:'invalid_fixture_page'});break;
   }
   for(const row of result.data){
    if(row.league_id===8)activeSeason=row.season_id;seen.add(row.id);
    const league=catalogue.get(row.league_id);
    league.fixtures++;
    if([5,7,8].includes(Number(row.state_id)))league.finals++;
    for(const f of fields){
     const value=row[f];
     if(Array.isArray(value)?value.length>0:value&&typeof value==='object'&&Object.keys(value).length>0)league.coverage[f]++;
    }
   }
   if(result.pagination?.has_more===false){complete=true;break;}
   if(result.pagination?.has_more!==true){errors.push({leagueIds:group,reason:'unknown_pagination'});break;}
   if(page===10)errors.push({leagueIds:group,reason:'pagination_limit'});
  }
  if(complete)for(const id of group)catalogue.get(id).windowComplete=true;
 }
 const leagues=[...catalogue.values()];
 // Only aggregate contract metadata and field names, never player or account records.
 if(!stop&&!errors.length&&catalogue.has(8)&&fetcher===globalThis.fetch&&process.env.RENDER_SERVICE_ID){
  const diag=catalogue.get(8).formats={};
  const shape=(v,d=0)=>{
   if(Array.isArray(v))return [v.length,shape(v[0],d)];
   if(!v||typeof v!=='object'||d>=3)return typeof v;
   return Object.fromEntries(Object.keys(v).filter(k=>/^[a-zA-Z0-9_]{1,36}$/.test(k)).slice(0,40).map(k=>[k,shape(v[k],d+1)]));
  };
  const season=!activeSeason&&(await request('football/seasons',{filters:'seasonLeagues:8',order:'desc',per_page:10}))?.data?.find(s=>s.league_id===8&&s.is_current);
  const sid=activeSeason||season?.id;
  if(Number.isSafeInteger(sid)){
   const teams=await request('football/teams/seasons/'+sid,{include:'trophies;rankings',per_page:5});
   const team=teams?.data?.find(t=>t.trophies?.length);
   const sample=team?.trophies[0];
   if(sample){
    const record=await request('football/seasons/'+sample.season_id,{include:'league'},true);
    diag.trophy={league:sample.league_id,trophy:sample.trophy_id,seasonLookup:record?.error||!!record?.data?.league?.name};
   }
   const forecast=await request('football/season-simulations/seasons/'+sid,{},true);
   const item=forecast?.data?.teams?.[0];
   diag.simulation=shape(item);
   diag.probabilitySum=Object.values(item?.position_probs||{}).reduce((a,b)=>a+Number(b),0);
   for(const params of [{season_id:sid},{season:sid},{filters:'seasonId:'+sid}]){
    const shirts=await request('football/leagues/8/jerseys',params,true);
    diag[Object.keys(params)[0]]=shirts?.error?shirts:shape(shirts?.data);
    if(shirts?.data)break;
   }
  }
 }
 return {status:!stop&&!errors.length&&leagues.every(l=>l.windowComplete)?'complete':'partial',from,to,requests,stop,quotas,errors,subscribed:leagues.length,configured:leagues.filter(l=>l.configured).length,fixtures:seen.size,leagues};
}
let cached=null,pending=null;
async function cachedAudit(options){
 if(!options?.token)return {status:'not_configured',requests:0};
 if(cached&&Date.now()<cached.expires)return cached.report;
 if(pending)return pending;
 pending=audit(options).then(async report=>{
  if(!options.fetcher&&process.env.RENDER_SERVICE_ID&&report.requests<=14&&!report.stop){
   try{await require('./football-centre-page').inspectCentre(report);}
   catch{report.centreStatus='unavailable';}
  }
  cached={report,expires:Date.now()+15*60000};
  return report;
 }).finally(()=>{pending=null;});
 return pending;
}
module.exports={audit,cachedAudit};
