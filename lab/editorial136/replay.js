'use strict';
// Historical replay only. No production API, publish secret, storage or feed.
const fs=require('node:fs');
const M=require('../../editorial-desk-model');
const AI=require('../../editorial-ai');
const guidance=require('../../editorial-match-guidance133');
const production=require('../../editorial-production45');
const {verifyDraft}=require('../../scripts/automatic-publication');
const {EditorialProviderRouter}=require('../../editorial-provider-router');
const fixture=require('./cases.json');
const SM='https://www.sportmonks.com/football-api/';
const report={mode:'offline_historical_evidence_replay',sourceRun:fixture.sourceRun,sourceArtifact:fixture.sourceArtifact,replayAt:fixture.replayAt,productionWrites:0,limit:12,attempts:[],results:[],limitations:['Frozen previously extracted facts; not fresh independent source retrieval.','No production registration, duplication, artwork or feed verification.','Hand-authored evidence assignments are a lab intervention, not yet autonomous.','One trial per candidate per dossier is screening only. Repeat and expand before deployment. Existing OpenAI reviewer may incur metered usage; no new subscriptions.']};
function save(){fs.mkdirSync('.editorial-lab',{recursive:true});fs.writeFileSync('.editorial-lab/report.json',JSON.stringify(report,null,2)+'\n');}
function attempt(event){if(report.attempts.length>=report.limit)throw Error('LAB_REQUEST_LIMIT');report.attempts.push(event);save();}
// Fixed candidate identities, never substitute another model or a paid route.
// Gemini requires the existing explicit free-project confirmation.
const geminiEnabled=Boolean(process.env.GEMINI_API_KEY||process.env.GOOGLE_API_KEY)&&process.env.GEMINI_FREE_TIER_CONFIRMED==='true';
const candidates=[
 {id:'gemini-3.8-flash',provider:'gemini',enabled:geminiEnabled},
 {id:'gemini-3.5-flash-lite',provider:'gemini',enabled:geminiEnabled}
];
report.models=candidates;
function makeWriter(c){
 const options={onAttempt:event=>attempt({...event,model:c.id}),intervalMs:35000,limits:{groq:{requests:5,tokens:32000},gemini:{requests:6,tokens:42000}},
 fetcher:async(url,init)=>{
  const body=JSON.parse(init.body);
  if(c.provider==='groq'){
   if(url!=='https://api.groq.com/openai/v1/chat/completions')throw Error('LAB_ENDPOINT');
   body.model=c.id;body.reasoning_effort='none';body.reasoning_format='hidden';delete body.include_reasoning;
   // Keep the router's strict JSON schema. Log only transport metadata.
   const response=await fetch(url,{...init,body:JSON.stringify(body)});
   try{const data=await response.clone().json();const choice=data.choices?.[0];const content=choice?.message?.content;
    report.transport=report.transport||[];report.transport.push({model:c.id,http:response.status,errorCode:data.error?.code||null,finishReason:choice?.finish_reason||null,contentLength:typeof content==='string'?content.length:null,hasReasoning:Boolean(choice?.message?.reasoning)});save();
   }catch{}
   return response;
  }
  if(!String(url).startsWith('https://generativelanguage.googleapis.com/v1beta/models/'))throw Error('LAB_ENDPOINT');
  const endpoint='https://generativelanguage.googleapis.com/v1beta/models/'+c.id+':generateContent';
  body.generationConfig={...body.generationConfig,thinkingConfig:{thinkingLevel:'LOW'},responseJsonSchema:{type:'object',properties:{skip:{type:'boolean'},headline:{type:'string'},standfirst:{type:'string'},body:{type:'array',items:{type:'string'}}},required:['skip','headline','standfirst','body']}};
  const started=Date.now();
  let response;
  try {
   response=await fetch(endpoint,{...init,body:JSON.stringify(body)});
   const data=await response.clone().json().catch(()=>null);
   report.transport=report.transport||[];
   report.transport.push({model:c.id,http:response.status,rpcStatus:data?.error?.status||null,finishReason:data?.candidates?.[0]?.finishReason||null,elapsedMs:Date.now()-started,outputTokens:data?.usageMetadata?.candidatesTokenCount??null});
   save();
   return response;
  }catch(e){
   report.transport=report.transport||[];
   report.transport.push({model:c.id,networkError:e.name,elapsedMs:Date.now()-started});save();throw e;
  }
 }};
 const writer=new EditorialProviderRouter({...options,...(c.provider==='groq'?{groqKey:process.env.GROQ_API_KEY}:{geminiKey:process.env.GEMINI_API_KEY||process.env.GOOGLE_API_KEY,geminiFreeTierConfirmed:true})});
 writer.models[c.provider]=c.id;
 return writer;
}
const reviewer=new EditorialProviderRouter({openaiKey:process.env.OPENAI_API_KEY,onAttempt:attempt,intervalMs:35000,limits:{openai:{requests:6,tokens:60000}}});
function payloadFor(c,draft,index){
 return {draft,articleKind:c.kind,category:c.category,verifiedFacts:c.facts,sources:[{url:c.url||SM}],editorialChecks:Object.fromEntries(M.checks.map(k=>[k,true])),...(c.match?{matchId:'sm-'+(index+1),match:c.match,factChecks:{resultVerified:true,namesVerified:true,dateVerified:true,timelineVerified:true}}:{primaryAuthority:c.primaryAuthority})};
}
function localIssues(c,payload){
 const d=payload.draft;
 const issues=[...M.publicationIssues(payload),...AI.generationIssues(d,c.facts,c.match||null,Boolean(c.match)||M.briefEligible(payload),c.match?'Sportmonks Football API':c.url,c.kind)];
 if(c.match)issues.push(...guidance.paragraphChronologyIssues(payload,d));
 else {const args={primaryAuthority:c.primaryAuthority,sourceUrls:[c.url],facts:c.facts};issues.push(...AI.editorialAttributionIssues(d,args),...AI.officialCoachStructureIssues(d,{...args,topic:c.topic}),...AI.unsupportedInterpretationIssues(d,c.facts),...AI.unverifiedTimelineAndRoles(d,c.facts));}
 return [...new Set(issues)];
}
async function main(){
 save();
 if(!process.env.OPENAI_API_KEY){report.status='blocked_missing_reviewer';save();return;}
 const writers=new Map(candidates.filter(c=>c.enabled).map(c=>[c.id,makeWriter(c)]));
 for(const [index,c] of fixture.cases.entries()){
  for(const candidate of candidates){
   const trial=1;
   const result={topic:c.topic,model:candidate.id,trial,baselineJournalism:c.baseline,status:'unproven'};
   report.results.push(result);
   const writer=writers.get(candidate.id);
   if(!writer){result.status='blocked_missing_key_or_unconfirmed_free_tier';save();continue;}
   try{
    const brief=M.briefEligible(payloadFor(c,{},index));
    const format=c.match?'Een of twee inhoudelijke bodyalinea’s van elk 10-65 woorden.':brief?'Een of twee inhoudelijke bodyalinea’s van elk 10-65 woorden.':'Drie inhoudelijk verschillende bodyalinea’s van elk 18-120 woorden en minimaal 70 tekens.';
    const instruction='Schrijf een zelfstandig Nederlands voetbalnieuwsbericht uit uitsluitend de gegeven feiten. Volg het redactionele feitenplan. Kop 5-14 woorden, intro 8-35 woorden. '+format+' Herhaal geen kernfeit in intro en body. Schrijf geen kalenderzinnen, opvulling, statistieklijst, onbewezen gevolg of nieuwe naam. Schrijf exact bewezen minuten inclusief blessuretijd. Bronverantwoording blijft bij wedstrijden in metadata; bij clubbesluiten schrijf je de details in een inhoudelijke alinea expliciet toe aan de club. Controleer iedere zin. Geef JSON met skip, headline, standfirst en body. Als het bewijs niet volstaat, skip.';
    const messages=[{role:'system',content:instruction},{role:'user',content:JSON.stringify({topic:c.topic,verifiedFacts:c.facts,editorialAssignment:c.assignment,trial})}];
    const options={task:'writing',articleId:index+'-'+candidate.id};
    let draft;
    try{draft=await writer.complete(messages,options);}
    catch(e){
     // One retry only for a recorded HTTP 5xx, respecting the router's
     // existing cooldown. Never retry a quota, authentication or 4xx error.
     const last=report.transport?.at(-1);
     if(index!==0||last?.model!==candidate.id||last.http<500||last.http>599||!e.attempts?.some(a=>a.reason==='temporary')||!Number.isInteger(last.http))throw e;
     const wait=writer.slot(candidate.provider).blockedUntil-Date.now();
     if(wait>90000)throw e;
     if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait+100));
     draft=await writer.complete(messages,options);
    }
    result.writer=writer.trace.at(-1);
    if(result.writer?.model!==candidate.id)throw Error('LAB_MODEL_MISMATCH');
    if(draft.skip){result.status='writer_skip';continue;}
    result.draft=draft;
    const payload=payloadFor(c,draft,index);
    result.localIssues=localIssues(c,payload);
    if(result.localIssues.length){result.status='local_rejection';continue;}
    const docs=[{url:c.url||SM,title:c.topic,publishedAt:c.publishedAt,text:c.facts.join(' ')}];
    // The very same independent review prompt used in the live workflow,
    // but restricted to a separate provider and frozen historical evidence.
    const review=await verifyDraft(payload,{kind:c.kind,topic:c.topic,category:c.category,primaryAuthority:c.primaryAuthority},docs,{router:reviewer},[]);
    result.reviewer=reviewer.trace.at(-1);
    result.review=review;
    result.assessment=production.assess({review,docs,now:Date.parse(fixture.replayAt),threshold:85});
    const distinct=result.writer?.family&&result.reviewer?.family&&result.writer.family!==result.reviewer.family;
    result.status=distinct&&result.assessment.approved?'pass':'review_rejection';
   }catch(e){result.status='blocked_or_error';result.error=e.code||e.availabilityCategory||e.name;result.providerAttempts=e.attempts||[];}
   finally{save();}
  }
 }
 report.passed=report.results.filter(x=>x.status==='pass').length;
 report.comparison=candidates.map(c=>({model:c.id,passed:report.results.filter(x=>x.model===c.id&&x.status==='pass').length,total:fixture.cases.length,blocked:report.results.filter(x=>x.model===c.id&&x.status.startsWith('blocked')).length}));
 report.status=report.comparison.some(c=>c.passed===3)?'candidate_initial_screen_passed':'not_proven';
 save();
}
main().catch(e=>{report.status='lab_error';report.error=e.code||e.name;save();}).finally(()=>{console.log(JSON.stringify({status:report.status,comparison:report.comparison,transport:report.transport,passed:report.passed||0,total:report.results.length,requests:report.attempts.length,results:report.results.map(x=>({topic:x.topic,model:x.model,trial:x.trial,status:x.status,baseline:x.baselineJournalism,score:x.assessment?.scores,issues:x.localIssues?.length?x.localIssues:x.assessment?.reasons,error:x.error}))}));process.exitCode=report.status==='candidate_initial_screen_passed'?0:1;});
