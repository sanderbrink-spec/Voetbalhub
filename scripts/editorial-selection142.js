'use strict';

// Pure selection policy; no provider calls, queue writes or publication authority.
// A verified recent European final is time-sensitive; do not let a stale
// domestic checkpoint consume every writing slot on European evenings.
function europeanDeskPriority(group,now){
 const record=group?.matchRecord;
 const age=now-Date.parse(record?.publishedAt||'');
 if(!record||!['Champions League','Europa League','Conference League'].includes(record.category)||!Number.isFinite(age)||age<0||age>24*3600000)return 0;
 return [record.match?.homeTeam,record.match?.awayTeam].some(name=>/^(?:afc ajax|ajax(?: amsterdam)?|psv(?: eindhoven)?|feyenoord(?: rotterdam)?|az(?: alkmaar)?|fc twente(?: enschede)?|fc utrecht|go ahead eagles)$/i.test(name||''))?2:1;
}

function scheduleEditorialGroups(newsGroups,matchGroups,{sportmonksOnly=false}={}){
 const news=sportmonksOnly?[]:newsGroups;
 const matches=sportmonksOnly?matchGroups.filter(group=>
  /^sm-\d+$/.test(String(group?.matchRecord?.matchId||''))&&
  group.matchRecord?.sources?.[0]?.url==='https://www.sportmonks.com/football-api/'
 ):matchGroups;
 const scheduled=[];
 for(let index=0;index<Math.max(news.length,matches.length);index++){
  if(news[index])scheduled.push(news[index]);
  if(matches[index])scheduled.push(matches[index]);
 }
 return scheduled;
}

function selectionMix(scheduled){
 const counts={total:scheduled.length,news:0,match:0};
 for(const group of scheduled){
  if(group?.matchRecord)counts.match++;
  else counts.news++;
 }
 return counts;
}
module.exports={europeanDeskPriority,scheduleEditorialGroups,selectionMix};
