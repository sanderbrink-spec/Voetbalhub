'use strict';
// Same daily ledger for proof runs and normal production. A proof run cannot
// spend the last 40% of the ordinary provider budget or the review extension.
function limitFor(limit,validation){
 return validation?{tokens:Math.floor(limit.tokens*0.6),requests:Math.floor(limit.requests*0.6)}:limit;
}
function estimate(messages,options,maximum){
 const requested=options?.max_completion_tokens;
 const budget=Number.isSafeInteger(requested)&&requested>0?Math.min(requested,maximum):maximum;
 const schema=options?.response_format?.type==='json_schema'?JSON.stringify(options.response_format).length:0;
 return {budget,tokens:Math.ceil((JSON.stringify(messages).length+schema)/3)+budget};
}
function snapshot(router){
 if(!router?.slot||!router?.limits||!router?.keys)return [];
 return Object.entries(router.keys).filter(([id,key])=>key&&(id!=='gemini'||router.geminiFreeTierConfirmed)).map(([id])=>{
  const slot=router.slot(id),limit=limitFor(router.limits[id],router.validationOnly);
  return {id,requestsLeft:Math.max(0,limit.requests-slot.requests-2),tokensLeft:Math.max(0,limit.tokens-slot.tokens-10000),
   blockedUntil:slot.blockedUntil>router.now()?slot.blockedUntil:0};
 });
}
const proofFormat={type:'json_schema',json_schema:{name:'veldio_press_note',strict:true,schema:{
 type:'object',additionalProperties:false,required:['skip','headline','standfirst','body','proof'],
 properties:{skip:{type:'boolean'},headline:{type:'string'},standfirst:{type:'string'},body:{type:'array',items:{type:'string'}},proof:{type:'array',items:{type:'string'}}}
}}};
const privateOptions={max_completion_tokens:560,response_format:proofFormat};
function fits(router,messages,options=privateOptions){
 const slots=snapshot(router),cost=estimate(messages,options,3600).tokens;
 return !slots.length||slots.some(s=>!s.blockedUntil&&s.requestsLeft>0&&s.tokensLeft>=cost);
}
module.exports={limitFor,estimate,snapshot,privateOptions,fits};
