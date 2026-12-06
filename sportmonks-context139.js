'use strict';
// Exact round tables, no reconstructed relegation rules or invented live ranking.
// See Sportmonks v3 standings/rounds/{ID}, formations and lineups documentation.
const LEAGUES={eredivisie:{id:72,size:18,label:'Eredivisie'},kkd:{id:74,size:20,label:'Keuken Kampioen Divisie'},premierleague:{id:8,size:20,label:'Premier League'}};
const PREFIX='Volgens de Sportmonks-contextregistratie: ';
const isContextFact=f=>typeof f==='string'&&f.startsWith(PREFIX);
const positive=n=>Number.isSafeInteger(n)&&n>0;
const validName=n=>typeof n==='string'&&/^[\p{L}\p{M} .’'-]{2,90}$/u.test(n.trim());
const validFormation=f=>typeof f==='string'&&/^[1-6](?:-[1-6]){1,4}$/.test(f)&&f.split('-').reduce((n,x)=>n+Number(x),0)===10;
function lineupContext(row,homeId,awayId){
 if(!Array.isArray(row.lineups)||row.lineups.length>80||!Array.isArray(row.formations)||row.formations.length!==2)return {};
 const result={};
 const allPlayers=new Set();
 for(const [side,id] of [['home',homeId],['away',awayId]]){
  const formations=row.formations.filter(f=>f.fixture_id===row.id&&f.participant_id===id&&f.location===side&&validFormation(f.formation));
  const starters=row.lineups.filter(p=>p.team_id===id&&p.type_id===11);
  if(formations.length!==1||starters.length!==11||starters.some(p=>p.fixture_id!==row.id||!positive(p.player_id)||!validName(p.player_name)))return {};
  for(const p of starters){if(allPlayers.has(p.player_id))return {};allPlayers.add(p.player_id);}
  result[side]={formation:formations[0].formation,starters:starters.map(p=>({id:p.player_id,name:p.player_name.trim()}))};
 }
 return {verifiedLineups139:result};
}
function parseStandings(body,identity,competition){
 const league=LEAGUES[competition],rows=body?.data;
 if(!league||!identity||![identity.seasonId,identity.stageId,identity.roundId].every(positive)||
    !Array.isArray(rows)||rows.length!==league.size||body.pagination?.has_more===true)return null;
 const ids=new Set(),positions=new Set(),result={};
 for(const r of rows){
  if(r.sport_id!==1||r.league_id!==league.id||r.season_id!==identity.seasonId||r.stage_id!==identity.stageId||
     r.round_id!==identity.roundId||r.group_id!=null||!positive(r.participant_id)||ids.has(r.participant_id)||
     !positive(r.position)||r.position>league.size||positions.has(r.position)||
     !Number.isSafeInteger(r.points)||r.points< -100||r.points>3*(league.size-1)*2)return null;
  ids.add(r.participant_id);positions.add(r.position);result['sm-'+r.participant_id]={position:r.position,points:r.points};
 }
 return result;
}
function createStandingReader({fetcher=fetch,token,sourceBody,clock=Date.now}={}){
 const cache=new Map(),pending=new Map();
 let stopUntil=0;
 async function read(competition,identity){
  const key=competition+':'+identity.seasonId+':'+identity.stageId+':'+identity.roundId;
  const now=clock(),hit=cache.get(key);
  if(hit?.expires>now)return hit.table;
  if(pending.has(key))return pending.get(key);
  if(!token||now<stopUntil)return null;
  const task=(async()=>{
   let table=null;
   try{
    const url='https://api.sportmonks.com/v3/football/standings/rounds/'+identity.roundId;
    const r=await fetcher(url,{headers:{Authorization:token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!r.ok){if([401,429].includes(r.status))stopUntil=clock()+3600000;await r.body?.cancel();}
    else{
     const body=JSON.parse(await sourceBody(r));table=parseStandings(body,identity,competition);
     if(Number.isFinite(body.rate_limit?.remaining)&&body.rate_limit.remaining<=25)stopUntil=clock()+3600000;
    }
   }catch{}
   if(cache.size>=100)cache.delete(cache.keys().next().value);
   cache.set(key,{table,expires:clock()+15*60000});
   return table;
  })();
  pending.set(key,task);
  try{return await task;}finally{pending.delete(key);}
 }
 async function enrich(fixtures,competition){
  if(!LEAGUES[competition]||!Array.isArray(fixtures))return fixtures;
  const now=clock(),selected=new Map();
  // At most two recent rounds per competition; never request a table per match.
  for(const f of [...fixtures].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))){
   const x=f.standingIdentity,age=now-Date.parse(f.date);
   if(f.competition!==competition||f.status!=='FT'||f.regularTimeFinal!==true||f.resultSource!=='Sportmonks Football API'||!(f.resultExpiresAt>now)||
      !(age>=0&&age<=48*3600000)||!/^Speelronde \d{1,2}$/.test(f.round||'')||!x||![x.seasonId,x.stageId,x.roundId].every(positive))continue;
   const key=JSON.stringify(x);if(!selected.has(key)&&selected.size<2)selected.set(key,x);
  }
  const tables=new Map();
  for(const [key,x] of selected)tables.set(key,await read(competition,x));
  return fixtures.map(f=>{
   if(f.competition!==competition||f.status!=='FT'||f.regularTimeFinal!==true||f.resultSource!=='Sportmonks Football API'||!(f.resultExpiresAt>now))return f;
   const table=tables.get(JSON.stringify(f.standingIdentity));
   const home=table?.[f.home?.id],away=table?.[f.away?.id];
   return home&&away&&f.home.id!==f.away.id?{...f,verifiedRoundStanding139:{home,away,round:f.round}}:f;
  });
 }
 return {enrich};
}
function factsFor(f,category){
 const facts=[],league=LEAGUES[f.competition],table=f.verifiedRoundStanding139;
 if(league?.label===category&&table?.round===f.round&&/^Speelronde \d{1,2}$/.test(f.round)){
  for(const side of ['home','away']){
   const x=table[side];
   if(x&&positive(x.position)&&x.position<=league.size&&Number.isSafeInteger(x.points)&&typeof f[side]?.name==='string')
    facts.push(PREFIX+f[side].name+' staat in de ranglijst van '+f.round.toLowerCase()+' van de '+category+' op plaats '+x.position+' met '+x.points+' punten.');
  }
 }
 const l=f.verifiedLineups139;
 if(l&&validFormation(l.home?.formation)&&validFormation(l.away?.formation)&&l.home.starters?.length===11&&l.away.starters?.length===11)
  facts.push(PREFIX+'De geregistreerde beginformaties waren '+l.home.formation+' voor '+f.home.name+' en '+l.away.formation+' voor '+f.away.name+'. Dit bewijst geen tactische oorzaak of wedstrijdverloop.');
 return facts;
}
module.exports={lineupContext,parseStandings,createStandingReader,factsFor,isContextFact};
