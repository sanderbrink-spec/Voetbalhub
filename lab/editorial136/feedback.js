'use strict';
// No scoring override. A diagnosis is feedback, never approval or evidence.
function diagnostic(review,draft,facts=[]){
 const blocks=[['headline',draft?.headline],['standfirst',draft?.standfirst],...(draft?.body||[]).map((p,i)=>['body.'+i,p])];
 const validIds=new Set(facts.map((_,i)=>'F'+(i+1)));
 const findings=Array.isArray(review?.editorialFindings)?review.editorialFindings:[];
 const accepted=findings.filter(f=>{
  if(!f||!['journalism','reliability','originality','nationalValue','actuality','diversity'].includes(f.dimension)||typeof f.quote!=='string'||f.quote.trim().length<5||typeof f.problem!=='string'||!f.problem.trim()||typeof f.action!=='string'||!f.action.trim())return false;
  const block=blocks.find(([id])=>id===f.location);
  return Boolean(block&&typeof block[1]==='string'&&block[1].includes(f.quote)&&Array.isArray(f.factIds)&&f.factIds.every(id=>validIds.has(id)));
 });
 const below=[['journalism',85],['reliability',90],['originality',70],['nationalValue',70],['actuality',70],['diversity',70]].filter(([key,min])=>!Number.isInteger(review?.scores?.[key])||review.scores[key]<min).map(([key])=>key);
 const missing=below.filter(key=>!accepted.some(f=>f.dimension===key));
 return {findings:accepted,missing,actionable:below.length>0&&missing.length===0,scoreUnchanged:true,approvalUnchanged:true};
}
function reviewRequest(draft,facts,previousReview){
 return [{role:'system',content:'Je bent een onafhankelijke journalistieke diagnoseur. Beoordeel geen artikel opnieuw en verander geen eerdere score of goedkeuring. Verklaar de concrete gebreken achter iedere onvoldoende dimensie in previousReview. Geef JSON met editorialFindings: array van objecten dimension, location (headline, standfirst, body.0, body.1 enz.), quote (exact kort fragment uit die locatie), problem (concreet gebrek), action (concrete correctie zonder nieuwe feiten), factIds (array van werkelijk beschikbare F-nummers; leeg indien geen bewijs). Geef geen herschreven artikel of verzonnen feiten. Als geen concrete diagnose mogelijk is, laat die bevinding weg.'},{role:'user',content:JSON.stringify({draft,facts:facts.map((text,i)=>({id:'F'+(i+1),text})),previousReview})}];
}
module.exports={diagnostic,reviewRequest};
