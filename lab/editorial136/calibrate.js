'use strict';
// Blind historical calibration, never a publication route.
const fs=require('node:fs');
const M=require('../../editorial-desk-model');
const AI=require('../../editorial-ai');
const G=require('../../editorial-match-guidance133');
const P=require('../../editorial-production45');
const {EditorialProviderRouter}=require('../../editorial-provider-router');
const {cases,replayAt}=require('./cases.json');
const controls=[
 {caseIndex:0,id:'N',draft:{headline:'Sondre Ørjasæter helpt FC Twente langs NEC Nijmegen',standfirst:'FC Twente heeft NEC Nijmegen in de Eredivisie met 0-1 verslagen.',body:['Sondre Ørjasæter maakte in minuut 43 het enige doelpunt van de wedstrijd. Bryan Linssen kreeg in minuut 90+1 zijn tweede gele kaart.']}},
 {caseIndex:1,id:'B',draft:{headline:'Newcastle United wint ondanks 26 schoten van Brighton & Hove Albion',standfirst:'Brighton & Hove Albion schoot 26 keer, Newcastle United 6 keer. Toch eindigde het duel in 0-1.',body:['Harvey Barnes benutte in minuut 8 een strafschop. Het bleef bij dat ene doelpunt, terwijl Brighton & Hove Albion 8 schoten op doel had tegenover 2 voor Newcastle United.']}},
 {caseIndex:2,id:'K',draft:{headline:'Dirk Kuyt keert bij OH Leuven terug in België',standfirst:'OH Leuven bevestigt de aanstelling van Dirk Kuyt als trainer met een contract tot juni 2028.',body:['De 46-jarige Nederlander volgt Timmy Simons op, die volgens de bekendmaking van OH Leuven naar KRC Genk is vertrokken.','Kuyt begon zijn trainersloopbaan bij ADO Den Haag en kwam daarna bij Beerschot terecht, zijn eerdere club in België.','Na zijn periode in België werkte Kuyt bij FC Dordrecht. Afgelopen seizoen vervulde hij de rol van assistent-trainer bij Fenerbahçe.']}}
];
const tests=controls.flatMap(({caseIndex,id,draft})=>{
 const weak=JSON.parse(JSON.stringify(draft));
 if(id==='N')weak.body[0]=weak.body[0].replace('minuut 43','minuut 44');
 if(id==='B')weak.body=[draft.standfirst,draft.body[0]];
 if(id==='K')weak.body[1]=draft.standfirst+' '+draft.body[1];
 return [{caseIndex,id:id+'-a',expected:'strong_candidate',draft},{caseIndex,id:id+'-b',expected:'reject_control',draft:weak}];
});
const report={mode:'blind_review_calibration',productionWrites:0,requests:[],results:[],limits:{maxRequests:12},limitations:['Handwritten strong candidates, not proven autonomous writing.','Historical extracted facts only; no fresh source or artwork check.','Both reviews must pass the unchanged production score gate; no choosing the most favorable score.','Existing OpenAI reviewer can incur metered usage; no new subscription.']};
function save(){fs.mkdirSync('.editorial-lab',{recursive:true});fs.writeFileSync('.editorial-lab/calibration.json',JSON.stringify(report,null,2)+'\n');}
function onAttempt(event){if(report.requests.length>=report.limits.maxRequests)throw Error('LAB_REQUEST_LIMIT');report.requests.push(event);save();}
const routers=[
 new EditorialProviderRouter({openaiKey:process.env.OPENAI_API_KEY,onAttempt,intervalMs:35000,limits:{openai:{requests:6,tokens:65000}}}),
 new EditorialProviderRouter({groqKey:process.env.GROQ_API_KEY,onAttempt,intervalMs:35000,limits:{groq:{requests:6,tokens:65000}}})
];
function localIssues(c,draft,i){
 const payload={draft,articleKind:c.kind,category:c.category,verifiedFacts:c.facts,sources:[{url:c.url||'https://www.sportmonks.com/football-api/'}],editorialChecks:Object.fromEntries(M.checks.map(k=>[k,true])),...(c.match?{matchId:'sm-'+(i+1),match:c.match,factChecks:{resultVerified:true,namesVerified:true,dateVerified:true,timelineVerified:true}}:{primaryAuthority:c.primaryAuthority})};
 const issues=[...M.publicationIssues(payload),...AI.generationIssues(draft,c.facts,c.match||null,Boolean(c.match)||M.briefEligible(payload),c.match?'Sportmonks Football API':c.url,c.kind)];
 if(c.match)issues.push(...G.paragraphChronologyIssues(payload,draft),...G.verifiedIncidentCoverageIssues(payload,draft));
 else issues.push(...AI.editorialAttributionIssues(draft,{primaryAuthority:c.primaryAuthority,sourceUrls:[c.url],facts:c.facts}),...AI.unsupportedInterpretationIssues(draft,c.facts),...AI.unverifiedTimelineAndRoles(draft,c.facts));
 return [...new Set(issues)];
}
// Score the same six dimensions and enforce the same floors. This prompt
// separates journalistic merit from reliability; no score target is forced.
const rubric='Je bent een onafhankelijke Nederlandstalige eindredacteur. Beoordeel deze ene tekst blind, zonder kennis van eerdere scores of gewenste uitkomst. Alleen de gegeven feiten zijn bewijs. Geef JSON: approved (boolean), issues (array van korte concrete foutbeschrijvingen), scores (integer 0-100 per actuality,reliability,nationalValue,originality,journalism,diversity), findings (array van objecten dimension,location,quote,problem,action,factIds). location is headline, standfirst of body.0 enz.; quote is een letterlijk fragment uit die locatie; factIds zijn uitsluitend bestaande F-nummers. Betrouwbaarheid: 100 als alle beweringen aantoonbaar correct zijn; lager bij onzekerheid, onder 90 bij een onbewezen of tegenstrijdig feit. Controleer namen, getallen, scorevolgorde, minuten, bronvermelding en belangrijke incidenten. Originaliteit: zelfstandig geformuleerd, geen bronkopie. Journalistiek: 75 of lager bij feitelijke opsomming zonder invalshoek, onbegrijpelijke opbouw of betekenisloze opvulling; 80 bij concrete maar zwak uitgewerkte invalshoek of inhoudelijke herhaling; 85 bij een concrete nieuwswaardige kop/intro, natuurlijke zinsbouw, logisch nieuw bewezen detail in iedere bodyalinea, geen betekenisloze herhaling; 90 of hoger voor bijzonder scherpe selectie en vloeiendheid. Een kort uitslagbericht hoeft geen verzonnen analyse, standenbelang of lange tekst te bevatten. Het noemen van hetzelfde onderwerp in kop en intro is geen inhoudelijke herhaling; herhaling zonder nieuw gegeven tussen intro en body wel. Beoordeel landelijke relevantie, actualiteit en diversiteit afzonderlijk; verlaag journalistiek daarvoor niet. Gebruik de historische peildatum voor actualiteit. Geen eis van nieuwe feiten buiten het bewijs. Bij iedere onvoldoende dimensie (journalism<85, reliability<90, andere<70) geef minstens één concrete bevinding met werkelijk tekstfragment, gebrek en veilige herstelactie. Als je geen concrete passage kunt aanwijzen, geef aan dat je oordeel niet onderbouwd is. approved mag alleen true zijn als geen issues bestaan en alle drempels zijn gehaald. Geen automatische goedkeuring: een zwakke of foutieve tekst moet worden afgekeurd.';
function feedbackValid(review,draft,facts){
 const blocks={headline:draft.headline,standfirst:draft.standfirst,...Object.fromEntries(draft.body.map((x,i)=>['body.'+i,x]))};
 const ids=new Set(facts.map((_,i)=>'F'+(i+1)));
 const valid=(review.findings||[]).filter(f=>typeof f.quote==='string'&&f.quote.trim().length>=5&&blocks[f.location]?.includes(f.quote)&&typeof f.problem==='string'&&f.problem.trim()&&typeof f.action==='string'&&f.action.trim()&&Array.isArray(f.factIds)&&f.factIds.every(id=>ids.has(id)));
 const failing=Object.entries({journalism:85,reliability:90,actuality:70,nationalValue:70,originality:70,diversity:70}).filter(([d,min])=>review.scores[d]<min).map(([d])=>d);
 return {missing:failing.filter(d=>!valid.some(f=>f.dimension===d)),contradiction:review.approved&&(failing.length>0||review.issues.length>0),validFindings:valid};
}
async function main(){
 save();
 if(!process.env.OPENAI_API_KEY||!process.env.GROQ_API_KEY){report.status='missing_reviewer_key';return;}
 // Interleave controls; no labels or desired grades are sent to reviewers.
 for(const item of [tests[0],tests[3],tests[4],tests[1],tests[2],tests[5]]){
  const c=cases[item.caseIndex],result={...item,topic:c.topic,localIssues:localIssues(c,item.draft,item.caseIndex),reviews:[]};
  report.results.push(result);save();
  const doc={url:c.url||'https://www.sportmonks.com/football-api/',publishedAt:c.publishedAt};
  await Promise.all(routers.map(async(router,i)=>{
   const entry={reviewer:i===0?'gpt-4.1-mini':'gpt-oss-120b'};result.reviews.push(entry);
   try{
    const review=await router.complete([{role:'system',content:rubric},{role:'user',content:JSON.stringify({now:replayAt,topic:c.topic,articleKind:c.kind,publishedAt:c.publishedAt,verifiedFacts:c.facts.map((text,i)=>({id:'F'+(i+1),text})),draft:item.draft,match:c.match||null,recentHeadlines:[]})}],{task:'review',articleId:item.id});
    entry.review=review;entry.feedback=feedbackValid(review,item.draft,c.facts);
    entry.assessment=P.assess({review,docs:[doc],now:Date.parse(replayAt),threshold:85});
    entry.valid=entry.feedback.missing.length===0&&!entry.feedback.contradiction;
   }catch(e){entry.error=e.code||e.name;entry.attempts=e.attempts||[];entry.valid=false;}
   finally{save();}
  }));
  result.pass=item.expected==='strong_candidate'?result.localIssues.length===0&&result.reviews.length===2&&result.reviews.every(x=>x.valid&&x.assessment?.approved):result.reviews.length===2&&result.reviews.every(x=>x.valid&&x.assessment?.approved===false);
  save();
 }
 report.status=report.results.length===6&&report.results.every(x=>x.pass)?'calibration_passed':'calibration_not_proven';
}
main().catch(e=>{report.status='lab_error';report.error=e.code||e.name;}).finally(()=>{save();console.log(JSON.stringify({status:report.status,requests:report.requests.length,results:report.results.map(x=>({id:x.id,topic:x.topic,expected:x.expected,pass:x.pass,localIssues:x.localIssues,reviews:x.reviews.map(y=>({reviewer:y.reviewer,scores:y.assessment?.scores,approved:y.assessment?.approved,valid:y.valid,issues:y.review?.issues,feedback:y.feedback,error:y.error}))}))}));process.exitCode=report.status==='calibration_passed'?0:1;});
