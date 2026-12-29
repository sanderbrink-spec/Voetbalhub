'use strict';
// Subscribed transfer endpoint, research-only. No fee, contract length, rumours,
// automatic news claims or extra provider. Fixture absences are narrowly attributed.
const positive=n=>Number.isSafeInteger(n)&&n>0;
const name=n=>typeof n==='string'&&n.trim().length>=2&&n.trim().length<=100&&/^[\p{L}\p{M}\p{N} .’'&()/-]+$/u.test(n.trim());
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const DAY=86400000;
const PREFIX='Volgens de Sportmonks-afwezigheidsregistratie: ';
const isAbsenceFact=s=>typeof s==='string'&&s.startsWith(PREFIX);
function absenceContext(row,homeId,awayId,kickoff){
 if(!Number.isFinite(kickoff)||!Array.isArray(row.sidelined)||row.sidelined.length>80||!Array.isArray(row.lineups)||!Array.isArray(row.events))return {};
 const played=new Set([...row.lineups.filter(p=>p.type_id===11).map(p=>p.player_id),...row.events.flatMap(e=>[e.player_id,e.related_player_id])]);
 const day=new Date(kickoff).toISOString().slice(0,10),records=[];
 for(const a of row.sidelined){
  const s=a?.sideline,p=a?.player;
  if(a?.fixture_id!==row.id||![homeId,awayId].includes(a.participant_id)||!positive(a.player_id)||!positive(a.sideline_id)||
     played.has(a.player_id)||p?.id!==a.player_id||p.sport_id!==1||!name(p.name)||
     s?.id!==a.sideline_id||s.player_id!==a.player_id||s.team_id!==a.participant_id||s.type_id!==a.type_id||
     !positive(a.type_id)||!['injury','suspension'].includes(s.category)||!date(s.start_date)||s.start_date>day||
     (s.end_date!=null&&(!date(s.end_date)||s.end_date<day))||
     (s.end_date==null&&s.completed!==false))continue;
  records.push({playerId:a.player_id,player:p.name.trim(),side:a.participant_id===homeId?'home':'away',kind:s.category});
 }
 const counts=new Map();
 for(const a of records)counts.set(a.playerId,(counts.get(a.playerId)||0)+1);
 const verified=records.filter(a=>counts.get(a.playerId)===1).sort((a,b)=>a.playerId-b.playerId).slice(0,4);
 return verified.length?{verifiedAbsences139:verified}:{};
}
function absenceFacts(f){
 return (Array.isArray(f.verifiedAbsences139)?f.verifiedAbsences139:[]).slice(0,4).flatMap(a=>{
  const club=f[a.side]?.name;
  if(!['home','away'].includes(a.side)||!name(club)||!name(a.player)||!['injury','suspension'].includes(a.kind))return [];
  return [PREFIX+a.player+' van '+club+' stond bij deze wedstrijd als afwezig geregistreerd wegens '+(a.kind==='injury'?'een blessure':'een schorsing')+'.'];
 });
}
function transferTeams(row){
 return {...row,fromTeam:row?.fromTeam??row?.fromteam??row?.from_team,toTeam:row?.toTeam??row?.toteam??row?.to_team};
}
function parseTransfer(row,now){
 row=transferTeams(row);
 if(row?.sport_id!==1||row.completed!==true||row.career_ended===true||
    ![row.id,row.player_id,row.from_team_id,row.to_team_id,row.type_id].every(positive)||row.from_team_id===row.to_team_id||
    !date(row.date)||Date.parse(row.date)<now-3*DAY||Date.parse(row.date)>now||
    row.player?.id!==row.player_id||row.fromTeam?.id!==row.from_team_id||row.toTeam?.id!==row.to_team_id||
    ![row.player.name,row.fromTeam.name,row.toTeam.name].every(name))return null;
 return {id:row.id,player:row.player.name.trim(),from:row.fromTeam.name.trim(),to:row.toTeam.name.trim(),date:row.date,verified:false,publicationAllowed:false};
}
function safeSignals(report,now){
 if(report?.status!=='available'||!Array.isArray(report.signals)||report.signals.length>50)return [];
 const seen=new Set(),out=[];
 for(const s of report.signals){
  if(!positive(s?.id)||seen.has(s.id)||s.verified!==false||s.publicationAllowed!==false||!date(s.date)||
     Date.parse(s.date)<now-3*DAY||Date.parse(s.date)>now||![s.player,s.from,s.to].every(name)||s.from===s.to)continue;
  seen.add(s.id);out.push({id:s.id,player:s.player,from:s.from,to:s.to,date:s.date,verified:false,publicationAllowed:false});
 }
 return out;
}
async function fetchTransfers({token,fetcher=fetch,sourceBody=r=>r.text(),now=Date.now()}={}){
 if(!token)return {status:'not_configured',signals:[],complete:false};
 try{
  const url=new URL('https://api.sportmonks.com/v3/football/transfers/latest');
  url.searchParams.set('include','player;fromTeam;toTeam');url.searchParams.set('order','desc');url.searchParams.set('per_page','50');
  const r=await fetcher(url.href,{headers:{Authorization:token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!r.ok){await r.body?.cancel();return {status:r.status===429?'rate_limited':'unavailable',signals:[],complete:false};}
  const body=JSON.parse(await sourceBody(r));if(!Array.isArray(body.data)||body.data.length>50)return {status:'invalid_response',signals:[],complete:false};
  const seen=new Set(),duplicate=new Set(),rows=[];
  for(const raw of body.data){const s=parseTransfer(raw,now);if(!s)continue;if(seen.has(s.id))duplicate.add(s.id);seen.add(s.id);rows.push(s);}
  return {status:'available',signals:rows.filter(s=>!duplicate.has(s.id)),complete:body.pagination?.has_more===false};
 }catch{return {status:'unavailable',signals:[],complete:false};}
}
let cache,pending;
async function cachedTransfers(options){
 if(!options?.token)return {status:'not_configured',signals:[],complete:false};
 if(cache?.expires>Date.now())return cache.value;
 if(pending)return pending;
 pending=fetchTransfers(options).then(value=>{cache={value,expires:Date.now()+60*60000};return value;}).finally(()=>pending=null);
 return pending;
}
module.exports={transferTeams,absenceContext,absenceFacts,isAbsenceFact,parseTransfer,safeSignals,fetchTransfers,cachedTransfers};
