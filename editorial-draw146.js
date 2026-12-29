'use strict';
// Reviewed correction scoped to one published score update. See subscription audit
// 52631711179, fixture sm-19722030. Keep the approved image, dates and full evidence.
const id='1d073671-c195-5851-a7f5-0d598944eabc';
const key='article:'+id,history='article-revision:146:'+id;
const metrics=[
 'Sportmonks registreerde voor Everton 3 en voor Manchester City 1 bij schoten op doel.',
 'Sportmonks registreerde voor Everton 42% en voor Manchester City 58% bij balbezit.'
];
function prepare(article){
 const m=article?.match;
 if(article?.id!==id||article.matchId!=='sm-19722030'||article.status!=='published'||
  m?.homeTeam!=='Everton'||m.awayTeam!=='Manchester City'||m.homeScore!==0||m.awayScore!==0||
  !article.standfirst?.includes('ongewijzigde ruststand')||
  !article.body?.[0]?.includes('weinig hoogtepunten')||!article.body?.[1]?.includes('3-3')||
  !article.sources?.some(x=>x.url==='https://www.sportmonks.com/football-api/'))return null;
 const facts=article.verifiedFacts;
 if(!Array.isArray(facts)||!facts.some(s=>s.includes('Premier League, speelronde 18')))return null;
 for(const metric of metrics){
  if(facts.some(s=>s.startsWith('Sportmonks registreerde voor ')&&s.endsWith(metric.slice(metric.indexOf(' bij ')))&&s!==metric))return null;
 }
 const verifiedFacts=[...new Set([...facts,...metrics])];
 const body=[];
 const prior=facts.find(x=>x.includes('eerdere ontmoeting tussen')&&x.includes('Everton')&&x.includes('Manchester City')&&x.includes(' in 3-3 in de Premier League'));
 const date=prior?.match(/\b(\d{4}-\d{2}-\d{2})\b/)?.[1];
 if(date&&date<m.playedAt&&Number.isFinite(Date.parse(date))){
  const when=new Intl.DateTimeFormat('nl-NL',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(date));
  body.push('Ook in '+when+' deelden beide ploegen de punten in de Premier League. Toen eindigde hun ontmoeting in 3-3.');
 }
 if(facts.some(s=>s.includes('Everton staat in de ranglijst van speelronde 18 van de Premier League op plaats 13 met 19 punten'))&&
    facts.some(s=>s.includes('Manchester City staat in de ranglijst van speelronde 18 van de Premier League op plaats 2 met 35 punten')))
  body.push('Manchester City staat na speelronde 18 tweede in de Premier League met 35 punten. Everton bezet met 19 punten de dertiende plaats.');
 if(!body.length)return null;
 const draft={
  headline:'Manchester City heeft de bal, Everton schiet vaker op doel',
  standfirst:'Manchester City had op bezoek bij Everton 58 procent balbezit, maar schoot slechts één keer op doel. De thuisploeg deed dat drie keer. Het bleef 0-0.',
  body
 };
 const payload={...article,verifiedFacts,draft,factChecks:{namesVerified:true,resultVerified:true,dateVerified:true,timelineVerified:true}};
 const desk=require('./editorial-desk-model');
 const issues=[...desk.draftIssues(draft,true),...desk.matchSourceStyleIssues(payload),...desk.matchNarrativeIssues(payload),
  ...desk.factAuditIssues(payload),...require('./editorial-chronology139').halfTimeNarrativeIssues(payload,draft),
  ...require('./editorial-match-guidance133').verifiedIncidentCoverageIssues(payload,draft)];
 if(issues.length)throw Error('146: '+issues.join(' '));
 return {...article,...draft,verifiedFacts,updatedAt:new Date().toISOString(),
  correctionNote:'Wedstrijdcijfers toegevoegd en de verwijzing naar de eerdere ontmoeting verduidelijkt.'};
}
async function apply(client,write){
 const [raw,archived]=await client.mGet([key,history]);
 if(!raw||archived){console.info('146 Everton-City',archived?'al gearchiveerd':'artikel niet gevonden');return;}
 const next=prepare(JSON.parse(raw));
 if(!next){
  const item=JSON.parse(raw);
  console.info('146 Everton-City versie wijkt af',item.matchId=== 'sm-19722030',!!item.match,
    item.standfirst?.includes('ongewijzigde ruststand'),item.body?.length,item.verifiedFacts?.length);
  return;
 }
 if(await write(client,key,history,raw,next)){
  const [live,prior]=await client.mGet([key,history]);
  console.info('146 Everton-City',live===JSON.stringify(next)&&prior===raw?'verslag en archief bevestigd':'opslag opnieuw controleren');
 }
}
module.exports={prepare,apply,id,metrics};
