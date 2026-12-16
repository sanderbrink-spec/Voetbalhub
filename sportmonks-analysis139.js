'use strict';
// Historic fixtures and scorer lists are supplementary, attributed context.
// No inferred win probability, unofficial position or inferred player ability.
const LEAGUES={eredivisie:{id:72,label:'Eredivisie'},kkd:{id:74,label:'Keuken Kampioen Divisie'},premierleague:{id:8,label:'Premier League'}};
const PREFIX='Volgens de Sportmonks-analysegegevens: ';
const isAnalysisFact=f=>typeof f==='string'&&f.startsWith(PREFIX);
const positive=n=>Number.isSafeInteger(n)&&n>0;
const teamId=s=>typeof s==='string'&&/^sm-\d+$/.test(s)?Number(s.slice(3)):null;
const validName=s=>typeof s==='string'&&/^[\p{L}\p{M} .’'-]{2,90}$/u.test(s.trim());
const DAY=86400000;
function priorMeetings(body,fixture){
 const league=LEAGUES[fixture.competition],home=teamId(fixture.home?.id),away=teamId(fixture.away?.id),cutoff=Date.parse(fixture.date);
 if(!league||!positive(home)||!positive(away)||home===away||!Array.isArray(body?.data)||body.data.length>50||!Number.isFinite(cutoff))return [];
 const result=[],seen=new Set(),duplicates=new Set();
 for(const r of body.data){
  if(r?.sport_id!==1||r.league_id!==league.id||!positive(r.id)||r.state_id!==5||'sm-'+r.id===fixture.id||!Array.isArray(r.participants)||r.participants.length!==2)continue;
  const h=r.participants.find(p=>p.meta?.location==='home')?.id,a=r.participants.find(p=>p.meta?.location==='away')?.id;
  if(!((h===home&&a===away)||(h===away&&a===home)))continue;
  const time=positive(r.starting_at_timestamp)?r.starting_at_timestamp*1000:NaN;
  if(!Number.isFinite(time)||time>=cutoff||cutoff-time>730*DAY)continue;
  const scores=Array.isArray(r.scores)?r.scores.filter(s=>s.description==='CURRENT'):[];
  if(scores.length!==2)continue;
  const hs=scores.find(s=>s.score?.participant==='home'),as=scores.find(s=>s.score?.participant==='away');
  if(hs?.participant_id!==h||as?.participant_id!==a||hs.fixture_id!==r.id||as.fixture_id!==r.id||
     ![hs.score.goals,as.score.goals].every(g=>Number.isSafeInteger(g)&&g>=0&&g<=30))continue;
  if(seen.has(r.id))duplicates.add(r.id);
  seen.add(r.id);
  result.push({id:r.id,time,homeWasHome:h===home,homeGoals:hs.score.goals,awayGoals:as.score.goals});
 }
 return result.filter(x=>!duplicates.has(x.id)).sort((a,b)=>b.time-a.time).slice(0,1);
}
function parseScorers(body,identity,competition){
 const league=LEAGUES[competition];
 if(!league||!positive(identity?.seasonId)||!positive(identity?.stageId)||!Array.isArray(body?.data)||body.data.length>50)return [];
 const rows=[],seen=new Set(),duplicates=new Set();
 for(const r of body.data){
  if(r?.type_id!==208||r.season_id!==identity.seasonId||r.stage_id!==identity.stageId||
     r.season?.id!==identity.seasonId||r.season.league_id!==league.id||r.participant_type!=='team'||
     !positive(r.player_id)||!positive(r.participant_id)||r.player?.id!==r.player_id||r.participant?.id!==r.participant_id||
     !validName(r.player.name)||!Number.isSafeInteger(r.position)||r.position<1||r.position>25||
     !Number.isSafeInteger(r.total)||r.total<1||r.total>100)continue;
  if(seen.has(r.player_id))duplicates.add(r.player_id);
  seen.add(r.player_id);
  rows.push({playerId:r.player_id,teamId:r.participant_id,player:r.player.name.trim(),position:r.position,goals:r.total});
 }
 return rows.filter(x=>!duplicates.has(x.playerId));
}
function createReader({fetcher=fetch,token,sourceBody=r=>r.text(),clock=Date.now}={}){
 const cache=new Map(),pending=new Map();let blockedUntil=0;
 async function read(key,path,params,parse){
  const hit=cache.get(key),now=clock();
  if(hit?.expires>now)return hit.value;
  if(pending.has(key))return pending.get(key);
  if(!token||blockedUntil>now)return [];
  const task=(async()=>{
   let value=[];
   try{
    const url=new URL('https://api.sportmonks.com/v3/football/'+path);
    for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
    const res=await fetcher(url.href,{headers:{Authorization:token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!res.ok){if([401,429].includes(res.status))blockedUntil=clock()+3600000;await res.body?.cancel();}
    else{
     const body=JSON.parse(await sourceBody(res));
     value=parse(body);
     if(Number.isFinite(body.rate_limit?.remaining)&&body.rate_limit.remaining<=25)blockedUntil=clock()+3600000;
    }
   }catch{}
   if(cache.size>=150)cache.delete(cache.keys().next().value);
   cache.set(key,{value,expires:clock()+60*60000});return value;
  })();
  pending.set(key,task);try{return await task;}finally{pending.delete(key);}
 }
 async function enrich(fixtures,competition){
  if(!LEAGUES[competition]||!Array.isArray(fixtures))return fixtures;
  const now=clock();
  const target=[...fixtures].filter(f=>f.competition===competition&&f.status==='FT'&&f.regularTimeFinal===true&&
   f.resultSource==='Sportmonks Football API'&&f.resultExpiresAt>now&&now-Date.parse(f.date)>=0&&now-Date.parse(f.date)<=2*DAY&&
   positive(teamId(f.home?.id))&&positive(teamId(f.away?.id))&&f.home.id!==f.away.id).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)||a.id.localeCompare(b.id))[0];
  if(!target)return fixtures;
  // Bound requests to a single selected match per competition, cache by exact fixture.
  const h=teamId(target.home.id),a=teamId(target.away.id);
  const meetings=await read('h2h:'+target.id,'fixtures/head-to-head/'+h+'/'+a,{include:'participants;scores',per_page:'50'},body=>priorMeetings(body,target));
  const x=target.standingIdentity;
  const scorers=positive(x?.seasonId)&&positive(x?.stageId)?await read(
    'top:'+competition+':'+x.seasonId+':'+x.stageId,
    'topscorers/seasons/'+x.seasonId,{include:'season;player;participant',filters:'seasonTopscorerTypes:208',per_page:'50'},
    body=>parseScorers(body,x,competition)): [];
  return fixtures.map(f=>{
   if(f.id!==target.id)return f;
   const candidates=scorers.filter(s=>s.position<=5&&['home','away'].some(side=>teamId(f[side]?.id)===s.teamId&&
     f.verifiedLineups139?.[side]?.starters?.some(p=>p.id===s.playerId&&p.name===s.player)));
   const scorer=candidates.sort((a,b)=>a.position-b.position||a.playerId-b.playerId)[0];
   return meetings.length||scorer?{...f,verifiedAnalysis139:{meeting:meetings[0]||null,scorer:scorer||null,asOf:new Date(now).toISOString().slice(0,10)}}:f;
  });
 }
 return {enrich};
}
function factsFor(f,category){
 const x=f.verifiedAnalysis139,league=LEAGUES[f.competition],facts=[];
 if(!x||league?.label!==category)return facts;
 const m=x.meeting;
 if(m&&Number.isFinite(m.time)&&m.time<Date.parse(f.date)&&typeof m.homeWasHome==='boolean'&&
    [m.homeGoals,m.awayGoals].every(g=>Number.isSafeInteger(g)&&g>=0&&g<=30)){
  const [h,a]=m.homeWasHome?[f.home.name,f.away.name]:[f.away.name,f.home.name];
  facts.push(PREFIX+'Op '+new Date(m.time).toISOString().slice(0,10)+' eindigde een eerdere ontmoeting tussen '+h+' en '+a+' in '+m.homeGoals+'-'+m.awayGoals+' in de '+category+'.');
 }
 const s=x.scorer;
 if(s&&validName(s.player)&&Number.isSafeInteger(s.position)&&s.position>=1&&s.position<=5&&Number.isSafeInteger(s.goals)&&s.goals>=1&&s.goals<=100&&/^\d{4}-\d{2}-\d{2}$/.test(x.asOf||''))
  facts.push(PREFIX+s.player+' staat op '+x.asOf+' in de geraadpleegde topscorerslijst van de '+category+' met '+s.goals+' doelpunten op plaats '+s.position+'.');
 return facts;
}
module.exports={createReader,priorMeetings,parseScorers,factsFor,isAnalysisFact};
