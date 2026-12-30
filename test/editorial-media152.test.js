'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-media152');
const now=Date.parse('2026-12-30T08:00:00Z');
const story=(host,path='nieuws/voorbeeld',time=now)=>'<rss><channel><item><title>Jan Visser vertrekt bij Ajax</title><link>https://'+host+'/'+path+'?utm=abc</link><pubDate>'+new Date(time).toUTCString()+'</pubDate><description><![CDATA[<p>Jan Visser vertrekt bij Ajax en tekent bij de club waar hij zijn opleiding doorliep.</p>]]></description></item></channel></rss>';
test('public feeds only, no linked pages, no raw copy in telemetry',async()=>{
 const calls=[];
 const r=await desk.scan(async(url,o)=>{calls.push(url);assert.equal(o.redirect,'error');return new Response(story(new URL(url).hostname));},r=>r.text(),now);
 assert.equal(calls.length,3);assert.equal(r.items.length,3);assert.equal(r.items[2].name,'Voetbalzone');
 assert.ok(r.items.every(x=>!x.url.includes('?')&&!x.text.includes('<p>')));
 assert.ok(!JSON.stringify(r.stats).includes('Visser'));
});
test('ignore paywalls, stale or future stories and untrusted hosts',()=>{
 for(const xml of [story('vi.nl','pro/nieuws'),story('vi.nl.evil.example'),story('vi.nl','nieuws/a',now-86400000),story('vi.nl','nieuws/a',now+1000),story('vi.nl').replace('Jan Visser','Premium')])
  assert.deepEqual(desk.parse(xml,desk.feeds[0],now),[]);
});
const rows=desk.feeds.map((f,i)=>({...f,url:'https://www.'+f.host+'/nieuws/artikel',publishedAt:new Date(now-i*1000).toISOString(),
 title:'Trainer tekent een contract in de voetbalwereld',text:i===2?'Jan Visser wordt trainer bij de Amsterdamse club. Hij gaat daar met zijn vaste assistent werken. De club begint de voorbereiding in juli.':'Jan Visser tekent bij Ajax als hoofdtrainer. Zijn verbintenis loopt tot de zomer van 2029. Hij was tot voor kort werkzaam bij de jeugdafdeling.'}));
test('one publisher group never counts twice; reject stale, unrelated, syndicated or reused material',()=>{
 const [vi,vp,vz]=rows;
 assert.equal(desk.pairs([vi,vp],[],now).length,0);
 assert.equal(desk.pairs([vi,vz],[],now).length,1);
 for(const d of [{...vz,text:vz.text.replace('Jan','Piet')},{...vz,text:'Volgens VI '+vz.text},{...vz,publishedAt:'2026-01-01'},{...vz,text:' '},{...vz,text:vi.text}])
  assert.equal(desk.pairs([vi,d],[],now).length,0);
 assert.equal(desk.pairs([vi,vz],[],now,[{sources:[vi]}]).length,0);
 assert.equal(desk.pairs([vi],[{...vz,url:'https://www.ajax.nl/artikelen/voorbeeld'}],now).length,1);
});
const facts=[
 {source:0,detail:'Ajax kiest Jan Visser als trainer.',proof:'Jan Visser tekent bij Ajax als hoofdtrainer.'},
 {source:0,detail:'Het contract eindigt in 2029.',proof:'Zijn verbintenis loopt tot de zomer van 2029.'},
 {source:1,detail:'De assistent komt mee.',proof:'Hij gaat daar met zijn vaste assistent werken.'},
 {source:1,detail:'In juli start de voorbereiding.',proof:'De club begint de voorbereiding in juli.'}];
const draft={headline:'Voetbal International meldt komst Visser naar Ajax',standfirst:'Jan Visser wordt de nieuwe trainer van Ajax, meldt Voetbal International.',body:['De trainer tekent een contract tot de zomer van 2029 bij de Amsterdamse club en neemt een assistent mee.','Voetbalzone meldt dat de trainer bij zijn nieuwe club met de assistent gaat werken die hem al eerder bijstond.','In juli start de voorbereiding bij Ajax. De trainer werkte eerder op de jeugdafdeling voordat hij aan deze nieuwe baan begon.']};
const review={sourcesVerified:true,factsVerified:true,original:true,blocks:Array.from({length:5},(_,index)=>({index,supported:true,sources:[index>2?1:0]}))};
const run=(selection={},copy={},check={})=>desk.prepare([rows[0],rows[2]],async(messages,task)=>{
 if(task==='writing')assert.ok(!messages[1].content.includes(facts[0].proof));
 return {extraction:{facts,sameStory:true,rumour:false,...selection},writing:{...draft,...copy},review:{...review,...check}}[task];
});
test('writer only sees fact cards; proof remains private and a separate review must cover every block',async()=>{
 const prepared=await run();
 assert.ok(prepared.payload,prepared.reason);assert.ok(await prepared.review());
 assert.ok(!JSON.stringify(prepared.payload).includes(facts[0].proof));
 assert.equal(await (await run({},{},{blocks:review.blocks.slice(1)})).review(),null);
 assert.ok(!(await run({facts:[...facts.slice(0,3),{...facts[3],proof:'Een verzonnen citaat uit een publicatie.'}]})).payload);
});
test('rejects unattributed, copied, definitive or unqualified rumour copy',async()=>{
 for(const copy of [{headline:'De trainer vertrekt bij zijn club'},{headline:'Voetbal International bevestigt de nieuwe aanstelling'},{body:[rows[0].text,...draft.body.slice(1)]}])
  assert.ok(!(await run({},copy)).payload);
 assert.ok(!(await run({rumour:true})).payload);
});
test('the real publication gate accepts the attributed format only after review',async()=>{
 const M=require('../editorial-desk-model');
 const {payload}=await run();
 assert.ok(M.publicationIssues(payload).length);
 payload.editorialChecks=Object.fromEntries(M.checks.map(k=>[k,true]));
 assert.deepEqual(M.publicationIssues(payload),[]);
});
test('a replaced feed stays on the exact publisher origin and search tips cannot support writing',async()=>{
 const tag='<link rel="alternate" type="application/rss+xml" href="/rss/current.xml">';
 assert.equal(desk.advertised(tag),'https://www.voetbalzone.nl/rss/current.xml');
 assert.equal(desk.advertised(tag.replace('/rss/','https://other.example/rss/')),undefined);
 const rss=story('voetbalzone.nl').replace('<item>','<item><source url="https://www.voetbalzone.nl">Voetbalzone</source>');
 const tips=desk.vzTips(rss,now);
 assert.equal(tips.length,1);assert.equal(tips[0].text,'');assert.equal(desk.pairs(tips,[rows[0]],now).length,0);
 const result=await desk.scan(async url=>{
  if(url.endsWith('/rss/rss.xml'))return new Response('',{status:404});
  if(url.endsWith('robots.txt'))return new Response('User-agent: *\nDisallow: /');
  if(url.startsWith('https://news.google.com/'))return new Response(rss);
  return new Response('');
 },r=>r.text(),now);
 assert.equal(result.stats[2].status,'discovery_only');
});
test('a single-source lead stays private, retains uncertainty, and never blocks corroboration',async()=>{
 const item={...rows[0],text:rows[0].text+' Hij zou de functie deze zomer overnemen van de huidige trainer.'};
 const candidate=desk.single([item],now,[],[]);
 assert.equal(candidate,item);
 assert.equal(desk.single([item],now,[],[{single152:true,createdAt:now}]),undefined);
 const model={headline:'Visser zou overstap naar Ajax overwegen',standfirst:'Volgens Voetbal International zou Jan Visser komende zomer aan de slag gaan als trainer bij Ajax.',body:['Hij werkte eerder in de jeugd en de beoogde verbintenis eindigt in 2029.'],proof:[facts[0].proof,facts[1].proof]};
 const copy=await desk.workingCopy(item,async()=>model);
 assert.equal(copy.status,'unverified_single_source');
 assert.ok(!copy.payload&&!copy.approved&&!copy.verifiedFacts&&!copy.proof);
 assert.equal(await desk.workingCopy(item,async()=>({...model,headline:'Visser gaat naar Ajax'})),null);
 assert.equal(await desk.workingCopy(item,async()=>({...model,body:['Het salaris bedraagt volgend jaar 100000 euro.']})),null);
});
test('a provider cooldown defers the private brief without consuming an attempt or accepting stale material',()=>{
 const {EditorialQueue}=require('../editorial-production45');
 const q=new EditorialQueue(),item={...rows[0],text:rows[0].text+' Deze extra zin geeft meer controleerbare feiten over de trainer.'};
 const j=q.enqueue([item],now);Object.assign(j,{press152:true,single152:true});
 q.fail(j,{code:'EDITORIAL_AI_UNAVAILABLE',availabilityCategory:'capacity',retryAfterSeconds:90},now,{stage:'generation'});
 assert.equal(j.attempts,0);
 assert.equal(desk.single([item],now+89000,[],q.records),undefined);
 assert.equal(desk.single([item],now+91000,[],q.records),item);
 assert.equal(desk.single([item],now+91000,[{sources:[item]}],q.records),undefined);
 assert.equal(desk.single([item],now+86400000,[],q.records),undefined);
});
