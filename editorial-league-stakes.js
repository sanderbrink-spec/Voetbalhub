'use strict';

// Scope deliberately limited to the Premier League: 20 teams, bottom three
// relegated, no split or playoff. Other competitions need their own rules.
const SOURCE='Sportmonks Football API';
const PREFIX='Gecontroleerde Premier League-context: ';
const isStakeFact=fact=>typeof fact==='string'&&fact.startsWith(PREFIX);
const score=value=>Number.isSafeInteger(value)&&value>=0&&value<=99;
const id=value=>/^sm-\d+$/.test(value||'');
const teamName=value=>typeof value==='string'&&/^[\p{L}\p{M}\p{N} .&’'-]{3,70}$/u.test(value);

function attachLeagueStakes(record,fixture,snapshot,now=Date.now()){
 if(record?.articleKind!=='match_report'||record.category!=='Premier League'||
    record.matchId!==fixture?.id||!id(fixture.id)||fixture.resultSource!==SOURCE||
    fixture.competition!=='premierleague'||snapshot?.source!==SOURCE||
    !['available','cached'].includes(snapshot.status)||snapshot.league?.id!==39||
    !Array.isArray(snapshot.fixtures)||snapshot.fixtures.length>400||
    !Array.isArray(snapshot.standings)||snapshot.standings.length!==20)return record;
 const updated=Date.parse(snapshot.updatedAt), kickoff=Date.parse(fixture.date);
 if(!Number.isFinite(updated)||!Number.isFinite(kickoff)||updated<=kickoff||
    updated>now+5*60000||now-updated>2*3600000)return record;
 const table=snapshot.standings.slice().sort((a,b)=>a?.rank-b?.rank);
 if(table.some((row,i)=>row?.rank!==i+1||!id(row?.team?.id)||!teamName(row?.team?.name)||
    !Number.isSafeInteger(row?.points)||!Number.isSafeInteger(row?.all?.played)||
    row.all.played<1||row.all.played>38||row.points>3*row.all.played)||
    new Set(table.map(row=>row.team.id)).size!==20)return record;
 const {home,away}=fixture.goals||{};
 if(!score(home)||!score(away)||home===away)return record;
 const loser=home<away?fixture.home:fixture.away;
 const row=table.find(entry=>entry.team.id===loser?.id);
 const safe=table[16];
 if(!row||row.rank<18||row.team.name!==loser.name||safe.points<row.points)return record;

 const finals=snapshot.fixtures.filter(f=>f?.competition==='premierleague'&&f.status==='FT'&&
    (f.home?.id===loser.id||f.away?.id===loser.id));
 if(finals.length!==row.all.played||new Set(finals.map(f=>f.id)).size!==finals.length||
    finals.some(f=>!id(f.id)||f.resultSource!==SOURCE||f.regularTimeFinal!==true||
     !score(f.goals?.home)||!score(f.goals?.away)||f.home?.id===f.away?.id||
     !table.some(row=>row.team.id===f.home?.id)||!table.some(row=>row.team.id===f.away?.id)||
     !Number.isFinite(Date.parse(f.date))||Date.parse(f.date)>kickoff))return record;
 finals.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 if(finals.some((f,i)=>i>0&&Date.parse(finals[i-1].date)>=Date.parse(f.date)))return record;
 const last=finals.at(-1);
 if(last?.id!==fixture.id||last.home.id!==fixture.home?.id||last.away.id!==fixture.away?.id||
    Date.parse(last.date)!==kickoff||last.goals.home!==home||last.goals.away!==away)return record;

 let winless=0;
 for(const f of finals.reverse()){
  if(f.home.id===loser.id?f.goals.home>f.goals.away:f.goals.away>f.goals.home)break;
  winless++;
 }
 if(winless<6)return record;
 const gap=safe.points-row.points;
 return {...record,verifiedFacts:[...record.verifiedFacts,
  PREFIX+loser.name+' heeft '+winless+' competitieduels op rij niet gewonnen.',
  PREFIX+loser.name+' staat '+row.rank+'e met '+row.points+' punten uit '+row.all.played+
   ' wedstrijden, in de degradatiezone. '+safe.team.name+' staat 17e met '+safe.points+' punten'+
   (gap?' en heeft '+gap+' punten meer.':' en heeft evenveel punten.') ]};
}

module.exports={attachLeagueStakes,isStakeFact};
