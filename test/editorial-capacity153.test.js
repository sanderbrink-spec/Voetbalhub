'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-media152');
const cap=require('../editorial-capacity153');
const {EditorialProviderRouter}=require('../editorial-provider-router');
const now=()=>Date.parse('2026-12-30T17:00:00Z');
const fresh=()=>({openai:{day:'2026-12-30',requests:75,tokens:248517,nextAt:0,blockedUntil:0},groq:{day:'2026-12-30',requests:30,tokens:140069,nextAt:0,blockedUntil:0}});
const item={url:'https://www.vi.nl/nieuws/test',name:'Voetbal International',text:'Jan Visser tekent bij Ajax als hoofdtrainer. Zijn verbintenis loopt tot de zomer van 2029. Hij was tot voor kort werkzaam bij de jeugdafdeling. Hij volgt de vertrekkende trainer op bij de start van het nieuwe seizoen.'};
const note={skip:false,headline:'Visser gaat bij Ajax aan de slag',standfirst:'Voetbal International meldt dat Jan Visser de nieuwe trainer wordt van Ajax.',body:['De oud-jeugdtrainer verbindt zich tot de zomer van 2029 aan de Amsterdamse club en begint komend seizoen.'],proof:['Jan Visser tekent bij Ajax als hoofdtrainer.','Zijn verbintenis loopt tot de zomer van 2029.']};
const router=(state,call)=>new EditorialProviderRouter({openaiKey:'test',groqKey:'test',now,state,intervalMs:0,fetcher:async(url,o)=>{
 const request=JSON.parse(o.body);call(request);
 const properties=request.response_format.json_schema.schema.properties;
 const fields=Object.fromEntries(Object.entries(note).filter(([k])=>properties[k]));
 return Response.json({choices:[{message:{content:JSON.stringify(fields)}}],usage:{total_tokens:520}});
}});
test('full router path requests evidence, leaves the editorial reserve intact and returns only private copy',async()=>{
 const state=fresh(),requests=[],r=router(state,q=>requests.push(q));
 assert.equal(cap.fits(r,desk.privateMessages(item)),true);
 const draft=await desk.workingCopy(item,(messages,task,requestOptions)=>r.complete(messages,{task,requestOptions}));
 assert.equal(draft.status,'unverified_single_source');
 assert.ok(!JSON.stringify(draft).includes(note.proof[0]));
 assert.equal(requests.length,1);assert.equal(requests[0].max_completion_tokens,560);
 assert.ok(requests[0].response_format.json_schema.schema.required.includes('proof'));
 assert.equal(state.openai.tokens,248517+520);
 assert.equal(state.groq.requests,30);
 assert.ok(r.hasReviewCapacity());
});
test('proof runs cannot consume production headroom or the separate review reserve',async()=>{
 const state=fresh(),requests=[],r=router(state,q=>requests.push(q));r.validationOnly=true;
 assert.equal(cap.fits(r,desk.privateMessages(item)),false);assert.equal(r.hasReviewCapacity(),false);
 await assert.rejects(r.complete(desk.privateMessages(item),{task:'review'}),e=>e.availabilityCategory==='capacity');
 assert.equal(requests.length,0);assert.deepEqual(state,fresh());
});
test('invalid caps cannot evade accounting; full or blocked writers never fit',()=>{
 for(const bad of [0,-5,0.2,NaN,'123',5000])assert.equal(cap.estimate([],{max_completion_tokens:bad},3600).budget,3600);
 const state=fresh();state.openai.blockedUntil=now()+60000;
 assert.equal(cap.fits(router(state,()=>{}),desk.privateMessages(item)),false);
});
test('two post-match interviews do not become evidence of a coaching move',()=>{
 assert.equal(desk.shared({text:'Trainer Jan Visser uit kritiek op zijn aanvaller.'},{text:'Coach Jan Visser discusses the game after the draw.'}),false);
 assert.equal(desk.shared({text:'Jan Visser wordt trainer bij de club.'},{text:'Jan Visser appointed as head coach.'}),true);
});
test('a deferred zero-call item keeps its retry time without blocking other publishers',()=>{
 const time=now(),old={single152:true,press152:true,urls:['https://www.voetbalprimeur.nl/nieuws/wacht'],createdAt:time-1800000,attempts:0,status:'retry',reason:'provider_daily_limit',nextAttemptAt:time+3600000};
 const fresh={...item,publishedAt:new Date(time).toISOString(),publisher:'vi',title:'Nieuwe trainer'};
 assert.equal(desk.single([fresh],time,[],[old]),fresh);
 assert.equal(desk.single([{...fresh,url:old.urls[0]}],time,[],[old]),undefined);
 assert.equal(desk.single([fresh],time,[],[{...old,lastCall153:time-30000}]),undefined);
 assert.equal(old.nextAttemptAt,time+3600000);
});
