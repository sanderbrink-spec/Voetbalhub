'use strict';
// On-demand display only. Never return the provider envelope or use it for publication.
const {simulation,honours}=require('./sportmonks-season145');
const {transferTeams}=require('./sportmonks-scout139');
const {LEAGUES,verifiedTeamStatistics}=require('./sportmonks-football');
const {randomUUID}=require('node:crypto');
const positive=n=>Number.isSafeInteger(n)&&n>0;
const arr=v=>Array.isArray(v)?v.filter(x=>x&&typeof x==='object'):[];
const labels={eredivisie:'Eredivisie',kkd:'Keuken Kampioen Divisie',knvbbeker:'KNVB Beker',eredivisieplayoffs:'Play-offs',premierleague:'Premier League'};
function createReader({token,sourceBody,fetcher=fetch,now=Date.now}){
 const cache=new Map(),pending=new Map();
 let until=0,count=0,blocked=0,bytes=0;
 async function read(path,include='',seconds=900,params={}){
  const u=new URL('https://api.sportmonks.com/v3/football/'+path);
  if(include)u.searchParams.set('include',include);
  for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
  const key=u.href,hit=cache.get(key);
  if(hit?.expires>now())return hit.data;
  if(pending.has(key))return pending.get(key);
  if(now()>=until){until=now()+3600000;count=0;}
  if(!token||blocked>now()||count>=600||pending.size>=6)throw Error('unavailable');
  count++;
  const task=(async()=>{
   let data=null,size=0,ttl=seconds;
   try{
    const r=await fetcher(key,{headers:{Authorization:token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(7000)});
    if(!r.ok){
     await r.body?.cancel();
     if([401,429].includes(r.status))blocked=now()+3600000;
     if([400,403,404,422].includes(r.status))ttl=1800;
     else throw Error();
    }else{
     const raw=await sourceBody(r,4000000),body=JSON.parse(raw);
     if(body.rate_limit?.remaining<=100)blocked=now()+Math.max(60,Number(body.rate_limit.resets_in_seconds)||3600)*1000;
     if(!body.data||typeof body.data!=='object')throw Error();
     data=body.data;size=Buffer.byteLength(raw);
    }
   }catch{ttl=30;data=null;}
   bytes-=cache.get(key)?.size||0;
   cache.delete(key);
   cache.set(key,{data,size,expires:now()+ttl*1000});bytes+=size;
   while(bytes>12000000||cache.size>240){
    const first=cache.keys().next().value;
    bytes-=cache.get(first).size;cache.delete(first);
   }
   return data;
  })();
  pending.set(key,task);
  try{return await task;}finally{pending.delete(key);}
 }
 return read;
}
const fmt=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',dateStyle:'medium',timeStyle:'short'});
function date(v){
 const t=Date.parse(String(v).replace(' ','T')+'Z');
 return Number.isFinite(t)?fmt.format(t):'';
}
function score(f){
 const rows=arr(f.scores).filter(s=>s.description==='CURRENT'&&s.score&&(!s.fixture_id||s.fixture_id===f.id));
 const goals=['home','away'].map(side=>rows.find(s=>s.score.participant===side)?.score.goals);
 return rows.length===2&&goals.every(n=>Number.isInteger(n)&&n>=0)?goals.join(' – '):'';
}
const name=p=>p?.display_name||p?.name||p?.common_name;
const join=(...a)=>a.filter(x=>x===0||typeof x==='string'&&x||Number.isFinite(x)).join(' · ');
const value=v=>typeof v==='object'&&v?join(...Object.entries(v).filter(([,n])=>Number.isFinite(n)).map(([k,n])=>k+' '+n)):v;
function createCentre(options){
 const read=createReader(options),routes=new Map();
 // Only allow navigation to entities discovered through subscribed competitions.
 function route(ctx){
  const id=randomUUID();routes.set(id,{ctx,expires:Date.now()+3600000});
  if(routes.size>16000)routes.delete(routes.keys().next().value);
  return '?ref='+id;
 }
 async function page(query){
  const ref=query.get('ref'),entry=routes.get(ref);
  const expired=ref&&(!entry||entry.expires<Date.now());
  const ctx=(!expired&&entry?.ctx)||{key:query.get('league')||'eredivisie',view:'home'};
  const {key,view,season,team,player,fixture,home,away}=ctx;
  if(!Object.hasOwn(LEAGUES,key))throw Error();
  const id=LEAGUES[key],rows=[],links=[],tabs=[],coverage={};
  const row=(title,detail,stat,next)=>{
   if(title)rows.push({title,detail,stat,href:next?route({...ctx,...next,back:ref&&!expired?"?ref="+ref:"?league="+key}):null});
  };
  const tab=(label,next)=>tabs.push({label,href:route({...ctx,...next})});
  const league=await read('leagues/'+id,'seasons',3600);
  if(league?.id!==id)throw Error();
  const seasons=arr(league.seasons).filter(x=>x.league_id===id&&positive(x.id)&&(!x.starting_at||x.starting_at<=new Date().toISOString().slice(0,10)))
   .sort((a,b)=>String(b.starting_at).localeCompare(String(a.starting_at))||b.id-a.id).slice(0,3);
  const current=seasons.find(x=>x.id===season)||seasons.find(x=>x.is_current)||seasons[0];
  if(!current||season&&season!==current.id)throw Error();
  const sid=ctx.season=current.id;
  for(const s of seasons)links.push({label:s.name,active:s.id===sid,href:route({key,season:s.id,view:'home'})});
  const menu={home:'Programma',stand:'Stand',clubs:'Clubs',goals:'Topscorers',week:'Team van de week',forecast:'Seizoensprognose',cup:'Bekerschema',season:'Seizoen',officials:'Scheidsrechters',grounds:'Stadions'};
  const titles={...menu,live:'Nu live',game:'Wedstrijd',details:'Statistieken',lineup:'Opstellingen',people:'Staf en afwezigen',media:'TV en weer',play:'Minuut voor minuut',h2h:'Onderlinge duels',club:'Clubprofiel',squad:'Selectie',moves:'Transfers',profile:'Speler',rank:'Prijzen en ranglijst',facts:'Wedstrijdfeiten',expected:'Verwachte opstelling',ball:'Balposities',corrections:'Correcties',liveTable:'Livestand',rivals:'Rivalen en kanalen',playerMoves:'Loopbaan'};
  let title=titles[view],notice=expired?'De pagina is verlopen. Kies de wedstrijd opnieuw.':'';
  const scoped=f=>f.league_id===id&&f.season_id===sid;
  const club=t=>positive(t)?{team:t,view:'club'}:null;
  const profile=p=>positive(p)?{player:p,view:'profile'}:null;
  function match(f,stage=''){
   if(!positive(f.id)||!scoped(f))return;
   const side=k=>arr(f.participants).find(p=>p.meta?.location===k);
   const h=side('home'),a=side('away');
   row(h&&a?h.name+' – '+a.name:f.name,join(stage,date(f.starting_at),f.state?.name),score(f),{view:'game',fixture:f.id,home:h?.id,away:a?.id});
  }
  function stats(list){
   for(const s of arr(list).filter(s=>s.season_id===sid||s.id===sid)){
    for(const d of arr(s.details))row(d.type?.name||d.name,s.type?.name,value(d.value??d.data?.value));
   }
  }
  async function trophies(t){
   const records=await honours(t,read,[[id,{...league,name:labels[key]}]]);
   for(const item of records)row(item.title,item.detail,item.stat);
  }
  if(view==='forecast'){
   const data=await read('season-simulations/seasons/'+sid,'',3600);
   const clubs=await read('teams/seasons/'+sid,'venue',3600);
   const result=simulation(data,clubs,id,sid);
   if(result.length){
    const stamp=String(data.simulated_on||'').slice(0,10);
    const day=/^\d{4}-\d{2}-\d{2}$/.test(stamp)?' van '+stamp:'';
    notice='Sportmonks-prognose'+day+'. De gemiddelde eindpositie is berekend uit de kansen per plek. Dit is geen officiële stand.';
    for(const x of result)row(x.name,x.detail,x.stat,club(x.team));
   }else notice='Voor deze competitie is nog geen bruikbare seizoensprognose beschikbaar.';
  }else if(view==='live'){
   const games=await read('livescores/inplay','participants;scores;state',45);
   if(!games)throw Error();
   for(const f of arr(games))match(f);
   if(!rows.length)notice='Geen livewedstrijd gemeld in deze competitie.';
  }else if(view==='home'){
   const schedule=await read('schedules/seasons/'+sid,'',600);
   if(!schedule)notice='Het programma is tijdelijk niet beschikbaar. De andere onderdelen blijven bereikbaar.';
   const all=[];
   for(const stage of arr(schedule)){
    for(const r of [...arr(stage.rounds),stage])for(const f of arr(r.fixtures))
     if(scoped(f))all.push({f,label:join(stage.name,r!==stage&&r.name?'Ronde '+r.name:'')});
   }
   all.sort((a,b)=>String(a.f.starting_at).localeCompare(String(b.f.starting_at)));
   const first=all.findIndex(x=>Date.parse(String(x.f.starting_at).replace(' ','T')+'Z')>Date.now()-3*3600000);
   const start=ctx.start??Math.max(0,(first===-1?all.length:first)-10);
   if(start>0)tab('‹ Eerder',{start:Math.max(0,start-24)});
   if(start+24<all.length)tab('Later ›',{start:start+24});
   for(const {f,label} of all.slice(start,start+24))match(f,label);
  }else if(view==='grounds'||view==='officials'){
   const grounds=view==='grounds';
   const list=await read((grounds?'venues':'referees')+'/seasons/'+sid,'',3600,{per_page:50});
   for(const item of arr(list))row(name(item),grounds?join(item.city_name,item.surface):item.common_name,grounds?item.capacity:'');
  }else if(view==='corrections'){
   const data=await read('standings/corrections/seasons/'+sid,'participant',3600);
   for(const x of arr(data))if(x.season_id===sid)row(name(x.participant),x.reason,x.points);
  }else if(view==='stand'||view==='liveTable'){
   if(current.is_current)tab('Livestand',{view:'liveTable'});
   tab('Correcties',{view:'corrections'});
   const path=view==='stand'?'standings/seasons/'+sid:'standings/live/leagues/'+id;
   const data=await read(path,'participant;details.type;form;stage;rule;group',120)||await read(path,'participant',300);
   for(const s of arr(data).filter(scoped).sort((a,b)=>a.position-b.position)){
    if(s.participant?.id!==s.participant_id)continue;
    const details=arr(s.details).filter(x=>[129,130,131,132,133,134].includes(x.type_id)).map(x=>join(x.type?.name,x.value)).join(' · ');
    row(s.position+'. '+s.participant.name,join(s.stage?.name,s.group?.name,s.rule?.name,arr(s.form).map(x=>x.form).join(' '),details),Number.isFinite(s.points)?s.points+' pt':'',club(s.participant_id));
   }
  }else if(view==='clubs'){
   for(const t of arr(await read('teams/seasons/'+sid,'venue',3600)).sort((a,b)=>String(a.name).localeCompare(b.name)))row(t.name,t.venue?.name,t.founded,club(t.id));
  }else if(view==='goals'){
   const list=await read('topscorers/seasons/'+sid,'player;participant;season',900,{filters:'seasonTopscorerTypes:208',per_page:50});
   for(const s of arr(list))if(s.season_id===sid&&s.season?.league_id===id&&s.type_id===208&&s.player?.id===s.player_id)row(s.position+'. '+name(s.player),name(s.participant),s.total,profile(s.player_id));
  }else if(view==='week'){
   const list=await read('team-of-the-week/leagues/'+id+'/latest','player;team;round',3600);
   for(const p of arr(list))if((p.round?.season_id??p.season_id)===sid)row(name(p.player),join(name(p.team),p.formation),p.rating,profile(p.player_id));
  }else if(view==='cup'){
   const data=await read('seasons/'+sid+'/brackets','',1800);
   for(const stage of arr(data?.stages))for(const f of arr(stage.fixtures))match(f,stage.stage_name);
   coverage.bracket=rows.length;
   if(!rows.length){
    const stages=await read('schedules/seasons/'+sid,'',600);
    const seen=new Set();
    for(const stage of arr(stages))for(const r of [...arr(stage.rounds),stage]){
     for(const f of arr(r.fixtures)){
      if(!scoped(f)||seen.has(f.id))continue;
      seen.add(f.id);
      match(f,join(stage.name,r===stage?'':r.name));
     }
    }
    if(rows.length)notice='Programma per ronde. Er is nog geen volledig knock-outschema beschikbaar.';
   }
  }else if(view==='season'){
   row(current.name,join(current.starting_at,current.ending_at));
   const s=await read('seasons/'+sid,'statistics.type;stages;rounds',3600);
   if(s?.league_id===id&&s.id===sid){
    for(const x of arr(s.statistics))row(x.type?.name,'',value(x.value??x.data?.value));
    for(const x of arr(s.stages))row(x.name,join(x.starting_at,x.ending_at));
    for(const x of arr(s.rounds))row('Ronde '+x.name,join(x.starting_at,x.ending_at));
   }
  }else if(['club','rank','squad','moves','rivals'].includes(view)&&positive(team)){
   for(const v of ['club','squad','moves','rank','rivals'])tab(titles[v],{view:v});
   if(view==='rivals'){
    const t=await read('teams/'+team,'rivals;socials',3600);
    if(t?.id===team){
     for(const r of arr(t.rivals))row(name(r.rival)||name(r),'Rivaal');
     for(const x of arr(t.socials))row(x.name||x.url,'Clubkanaal');
    }
   }else if(view==='moves'){
    const list=await read('transfers/teams/'+team,'player;fromTeam;toTeam;type',1800,{order:'desc',per_page:50});
    coverage.received=arr(list).length;
    coverage.completed=arr(list).filter(x=>x.completed===true).length;
    for(const x of arr(list).map(transferTeams))if(x.completed===true&&x.from_team_id!==x.to_team_id&&positive(x.player_id)&&positive(x.from_team_id)&&positive(x.to_team_id)&&name(x.fromTeam)&&name(x.toTeam)&&[x.from_team_id,x.to_team_id].includes(team)&&x.player?.id===x.player_id&&x.fromTeam?.id===x.from_team_id&&x.toTeam?.id===x.to_team_id)
     row(name(x.player),join(x.fromTeam.name+' → '+x.toTeam.name,x.type?.name),x.date,profile(x.player_id));
   }else if(view==='squad'){
    const list=await read('squads/seasons/'+sid+'/teams/'+team,'player;position',3600);
    const squad=arr(list).filter(x=>x.team_id===team&&positive(x.player_id)&&x.player?.id===x.player_id);
    coverage.numbers=squad.filter(x=>positive(x.jersey_number)).length;
    for(const x of squad.sort((a,b)=>(a.jersey_number||999)-(b.jersey_number||999)))row(name(x.player),x.position?.name,x.jersey_number,profile(x.player_id));
   }else{
    const t=await read('teams/'+team,view==='rank'?'trophies.league;rankings':'venue;coaches;statistics.details.type',3600)||await read('teams/'+team,view==='rank'?'trophies;rankings':'venue;coaches',3600);
    if(t?.id===team){
     title=t.name;
     if(view==='rank'){
      coverage.trophies=arr(t.trophies).length;
      const standings=await read('standings/seasons/'+sid,'participant',900);
      const place=arr(standings).find(x=>scoped(x)&&x.participant_id===team);
      if(place&&positive(place.position))row(labels[key],join(current.name,place.points!=null?place.points+' punten':''),'Nr. '+place.position);
      const rankingData=arr(t.rankings).length?t.rankings:await read('team-rankings/teams/'+team,'',21600);
      const rankings=arr(rankingData).filter(r=>r.team_id===team&&positive(r.current_rank)&&/^\d{4}-\d{2}-\d{2}$/.test(r.date))
       .sort((a,b)=>b.date.localeCompare(a.date));
      coverage.rankings=rankings.length;
      const best=rankings[0];
      if(best)row('Sportmonks-clubranking',join(best.date,Number.isFinite(best.scaled_score)?'Score '+best.scaled_score+'/100':''),'Nr. '+best.current_rank);
      const before=rows.length;
      await trophies(t);
      coverage.named=rows.length-before;
      if(coverage.trophies){
       const unlabelled=arr(t.trophies).filter(x=>!x.participant_id||x.participant_id===team).length;
       if(unlabelled)row('Erelijst · totaal','Alle vermeldingen, inclusief ontbrekende seizoensnamen',unlabelled);
      }
     }else{
      row(t.name,t.founded?'Opgericht in '+t.founded:'',t.short_code);
      row(t.venue?.name,join(t.venue?.city_name,t.venue?.surface),t.venue?.capacity);
      for(const c of arr(t.coaches))if(!c.end)row(name(c.coach)||name(c),'Trainer');
      stats(t.statistics);
     }
    }
   }
  }else if(view==='playerMoves'&&positive(player)){
   const list=await read('transfers/players/'+player,'fromTeam;toTeam;type',3600,{order:'desc'});
   for(const x of arr(list).map(transferTeams))if(x.player_id===player&&x.completed===true&&x.fromTeam?.id===x.from_team_id&&x.toTeam?.id===x.to_team_id&&name(x.fromTeam)&&name(x.toTeam))
    row(x.fromTeam.name+' → '+x.toTeam.name,x.type?.name,x.date);
  }else if(view==='profile'&&positive(player)){
   tab('Loopbaan',{view:'playerMoves'});
   const p=await read('players/'+player,'nationality;position;statistics.details.type;trophies.league',3600)||await read('players/'+player,'nationality;position;statistics.details.type',3600);
   if(p?.id===player){
    title=name(p);
    row(p.name,join(p.position?.name,p.nationality?.name,p.date_of_birth),p.height?p.height+' cm':'');
    stats(p.statistics);await trophies(p);
   }
  }else if(positive(fixture)){
   const includes={game:'participants;scores;events.type;venue;state;round',lineup:'participants;lineups;formations',details:'participants;statistics.type;trends.type',people:'participants;coaches;referees.referee;sidelined.player;sidelined.sideline',media:'tvStations.tvstation;weatherReport;venue',play:'comments;periods',facts:'matchfacts.type;participants',expected:'predictedLineups;participants',ball:'ballCoordinates'};
   for(const v of Object.keys(includes))tab(titles[v],{view:v});
   if(positive(home)&&positive(away))tab(titles.h2h,{view:'h2h'});
   if(view==='h2h'&&positive(home)&&positive(away)){
    const list=await read('fixtures/head-to-head/'+home+'/'+away,'participants;scores',1800);
    for(const f of arr(list))if(f.league_id===id&&seasons.some(s=>s.id===f.season_id)&&[5,7,8].includes(f.state_id)&&[home,away].every(n=>arr(f.participants).some(t=>t.id===n)))row(f.name,date(f.starting_at),score(f));
   }else{
    const fallback={media:'weatherReport;venue',expected:'predictedLineups',facts:'matchfacts',details:'participants;statistics.type',people:'participants;coaches;referees.referee',game:'participants;scores;events;venue'};
    const f=await read('fixtures/'+fixture,includes[view],60)||(fallback[view]&&await read('fixtures/'+fixture,fallback[view],120));
    if(f?.id===fixture&&scoped(f)){
     title=f.name;
     const teams=arr(f.participants),side=n=>name(teams.find(t=>t.id===n));
     if(view==='game'){
      row(f.name,join(date(f.starting_at),f.state?.name,f.venue?.name),score(f));
      for(const t of teams)row(t.name,'Clubprofiel','›',club(t.id));
      for(const e of arr(f.events).sort((a,b)=>a.sort_order-b.sort_order))row(e.type?.name||e.info,join(side(e.participant_id),e.player_name,e.related_player_name),e.minute!=null?e.minute+(e.extra_minute?'+'+e.extra_minute:'')+'′':'');
     }else if(view==='facts'){
      const facts=arr(f.matchfacts||f.matchFacts||f.match_facts);
      coverage.facts=facts.length;
      for(const x of facts){
       if(x.fixture_id!==fixture)continue;
       const team=teams.find(t=>t.meta?.location===x.participant);
       const label=(typeof x.natural_language==='string'?x.natural_language:null)||x.type?.name||x.fact||x.text;
       if(typeof label!=='string')continue;
       const data=x.data?.all??x.data;
       row(label,join(name(team),x.basis==='h2h'?'Onderlinge duels':''),value(data));
      }
      if(!rows.length){
       const g=await read('fixtures/'+fixture,'participants;statistics',120);
       if(g?.id===fixture&&scoped(g)&&[5,7,8].includes(g.state_id)){
        const teamAt=loc=>arr(g.participants).find(t=>t.meta?.location===loc);
        const a=teamAt('home'),b=teamAt('away');
        if(a&&b&&positive(a.id)&&positive(b.id)&&a.id!==b.id){
         const stats=verifiedTeamStatistics(g,a.id,b.id);
         const names={shots:'Schoten',shotsOnTarget:'Op doel',possession:'Balbezit (%)',corners:'Hoekschoppen'};
         for(const [key,pair] of Object.entries(stats))row(names[key],a.name+' – '+b.name,pair.home+' – '+pair.away);
         if(rows.length)notice='Gecontroleerde eindstatistieken. Sportmonks levert voor deze wedstrijd geen afzonderlijke feiten.';
        }
       }
      }
     }else if(view==='expected'){
      notice='Prognose van Sportmonks. De officiële opstelling kan afwijken.';
      for(const p of arr(f.predictedlineups||f.predictedLineups||f.predicted_lineups))
       if(p.fixture_id===fixture)row(name(p.player)||p.player_name,side(p.team_id)||name(p.team)||p.position?.name,p.jersey_number,profile(p.player_id));
     }else if(view==='ball'){
      const bins=[0,0,0];
      for(const x of arr(f.ballcoordinates||f.ballCoordinates||f.ball_coordinates)){
       if(x.fixture_id===fixture&&x.x!=null&&Number(x.x)>=0&&Number(x.x)<=1)bins[Math.min(2,Math.floor(Number(x.x)*3))]++;
      }
      const n=bins.reduce((a,b)=>a+b,0);
      if(n)bins.forEach((v,i)=>row(['Links','Midden','Rechts'][i],v+' van '+n+' gemeten balposities',Math.round(100*v/n)+'%'));
     }else if(view==='lineup'){
      for(const t of teams){
       row(t.name,'Formatie',arr(f.formations).find(x=>x.participant_id===t.id)?.formation);
       for(const p of arr(f.lineups).filter(x=>x.team_id===t.id))row(p.player_name,p.type_id===11?'Basis':'Reserve',p.jersey_number,profile(p.player_id));
      }
     }else if(view==='details'){
      for(const x of arr(f.statistics))row(x.type?.name,side(x.participant_id),value(x.data?.value));
      const latest=new Map();
      for(const x of arr(f.trends)){
       const k=x.type_id+':'+x.participant_id;
       if(!latest.has(k)||Number(latest.get(k).minute)<Number(x.minute))latest.set(k,x);
      }
      for(const x of latest.values())row(x.type?.name,join(side(x.participant_id),x.minute!=null?x.minute+'′':''),value(x.value??x.data?.value));
     }else if(view==='people'){
      for(const c of arr(f.coaches))row(name(c.coach)||name(c),join('Trainer',side(c.meta?.participant_id)));
      for(const r of arr(f.referees))row(name(r.referee)||name(r),'Arbitrage');
      for(const x of arr(f.sidelined))row(name(x.player),join(side(x.participant_id),({injury:'Blessure',suspension:'Schorsing'})[x.sideline?.category]||'Afwezig'));
     }else if(view==='media'){
      row(f.venue?.name,f.venue?.city_name,f.venue?.capacity);
      const w=f.weatherreport||f.weatherReport;
      if(w)row('Weer',w.description,w.temperature?.day!=null?w.temperature.day+' °C':'');
      const stations=f.tvstations||f.tvStations||await read('tv-stations/fixtures/'+fixture,'',3600);
      const unique=new Set(arr(stations).map(x=>name(x.tvstation)||name(x.tvStation)||name(x)).filter(Boolean));
      for(const channel of [...unique].sort((a,b)=>Number(/ESPN|Viaplay|Ziggo|NOS/i.test(b))-Number(/ESPN|Viaplay|Ziggo|NOS/i.test(a))))row(channel,'TV · internationaal');
     }else{
      for(const x of arr(f.periods))if(x.minutes)row(x.description||'Periode','',x.minutes+' min');
      for(const c of arr(f.comments))row(c.comment,'',c.minute!=null?c.minute+'′':'');
     }
    }
   }
  }
  const nav=Object.keys(menu).filter(v=>(!['week','forecast'].includes(v)||current.is_current)&&(v!=='forecast'||![78,1353].includes(id))&&(v!=='cup'||['knvbbeker','eredivisieplayoffs'].includes(key))).map(v=>({label:menu[v],active:view===v,href:route({key,season:sid,view:v})}));
  if(current.is_current)nav.unshift({label:titles.live,href:route({key,season:sid,view:'live'}),active:view==='live'});
  return {key,title,view,links,tabs,nav,rows,notice,coverage,back:ctx.back};
 }
 return page;
}
module.exports={createReader,createCentre,labels};
