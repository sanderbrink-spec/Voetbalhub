'use strict';
// A complete double round-robin season is needed to state a precise current
// league streak. No extra API calls, no fabricated official rank or deductions.
const SIZE={eredivisie:18,kkd:20,premierleague:20};
const PREFIX='Volgens de volledige Sportmonks-seizoensregistratie: ';
const isFormFact=f=>typeof f==='string'&&f.startsWith(PREFIX);
const idOK=id=>typeof id==='string'&&/^sm-\d+$/.test(id);
function completeSeason(snapshot,competition,now,revision){
 const n=SIZE[competition],rows=snapshot?.fixtures;
 if(!n||snapshot?.sourceDetails?.name!=='Sportmonks Football API'||snapshot.sourceDetails.eventParserRevision!==revision||
    snapshot.rightsExpiresAt<=now||!Number.isFinite(snapshot.rightsExpiresAt)||!Array.isArray(rows)||rows.length!==n*(n-1))return null;
 const pairs=new Set(),ids=new Set(),teams=new Set();
 for(const f of rows){
  if(f.competition!==competition||f.resultSource!=='Sportmonks Football API'||!idOK(f.id)||ids.has(f.id)||
     !idOK(f.home?.id)||!idOK(f.away?.id)||f.home.id===f.away.id||!Number.isFinite(Date.parse(f.date)))return null;
  const pair=f.home.id+':'+f.away.id;if(pairs.has(pair))return null;
  pairs.add(pair);ids.add(f.id);teams.add(f.home.id);teams.add(f.away.id);
 }
 return teams.size===n?rows:null;
}
function formFor(rows,target,side,now){
 const team=target[side],cutoff=Date.parse(target.date);
 const history=rows.filter(f=>(f.home.id===team.id||f.away.id===team.id)&&Date.parse(f.date)<=cutoff)
  .sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 if(history.at(-1)?.id!==target.id||history.length===0||new Set(history.map(f=>Date.parse(f.date))).size!==history.length)return null;
 const results=[];
 for(const f of history){
  if(f.status!=='FT'||f.regularTimeFinal!==true||!(f.resultExpiresAt>now)||
     ![f.goals?.home,f.goals?.away].every(g=>Number.isSafeInteger(g)&&g>=0&&g<=99))return null;
  const home=f.home.id===team.id,own=home?f.goals.home:f.goals.away,other=home?f.goals.away:f.goals.home;
  results.push(own>other?'W':own===other?'D':'L');
 }
 const streak=allowed=>{let n=0;for(let i=results.length-1;i>=0&&allowed.includes(results[i]);i--)n++;return n;};
 const winless=streak('DL'),winning=streak('W'),unbeaten=streak('WD');
 return winless>=3?{kind:'winless',count:winless}:winning>=3?{kind:'winning',count:winning}:unbeaten>=3?{kind:'unbeaten',count:unbeaten}:null;
}
function enrichRecent(fixtures,snapshot,now,revision){
 if(!Array.isArray(fixtures)||!fixtures.length)return fixtures;
 const rows=completeSeason(snapshot,fixtures[0].competition,now,revision);
 if(!rows)return fixtures;
 const byId=new Map(rows.map(f=>[f.id,f]));
 return fixtures.map(f=>{
  const canonical=byId.get(f.id);
  if(!canonical||f.status!=='FT'||f.regularTimeFinal!==true||!(f.resultExpiresAt>now)||
     canonical.status!=='FT'||canonical.date!==f.date||canonical.competition!==f.competition||
     canonical.home.id!==f.home?.id||canonical.away.id!==f.away?.id||
     canonical.goals?.home!==f.goals?.home||canonical.goals?.away!==f.goals?.away)return f;
  const home=formFor(rows,f,'home',now),away=formFor(rows,f,'away',now);
  return home||away?{...f,verifiedForm139:{...(home?{home}:{}),...(away?{away}:{})}}:f;
 });
}
function factsFor(fixture,category){
 const facts=[];
 if(!SIZE[fixture.competition])return facts;
 const labels={eredivisie:'Eredivisie',kkd:'Keuken Kampioen Divisie',premierleague:'Premier League'};
 if(category!==labels[fixture.competition])return facts;
 for(const side of ['home','away']){
  const form=fixture.verifiedForm139?.[side],team=fixture[side]?.name;
  if(!form||typeof team!=='string'||!Number.isInteger(form.count)||form.count<3||form.count>2*(SIZE[fixture.competition]-1))continue;
  const phrase={winless:'heeft '+form.count+' wedstrijden op rij niet gewonnen',winning:'heeft '+form.count+' wedstrijden op rij gewonnen',unbeaten:'is '+form.count+' wedstrijden op rij ongeslagen'}[form.kind];
  if(phrase)facts.push(PREFIX+team+' '+phrase+' in de '+category+' dit seizoen.');
 }
 return facts;
}
module.exports={enrichRecent,factsFor,isFormFact};
