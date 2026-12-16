'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {allowedUrl,plain,extractPage,discoverLinks,validateEvidence,duplicate,overlap,compactSource,pacedGroq,selectModel,evidenceFragments,hydrateEvidence,run:runProduction}=require('../scripts/automatic-publication');
const run=options=>runProduction({...options,expectedRevision:null});
const now=Date.parse('2026-10-30T12:00:00Z');
test('generic football wording does not send unrelated official pages to the paid extractor',()=>{
 const {partnerDocuments}=require('../scripts/automatic-publication');
 const doc={url:'https://ajax.nl/artikelen/a',title:'Ajax opent nieuw trainingscentrum in Amsterdam',text:'Ajax opent maandag een trainingscentrum in Amsterdam. De faciliteit krijgt extra kleedkamers, herstelruimtes en trainingsvelden voor de jeugdopleiding.'};
 const related={...doc,url:'https://knvb.nl/nieuws/a',title:'KNVB bezoekt Ajax trainingscentrum',text:doc.text};
 const unrelated={url:'https://psv.nl/media/artikel/b',title:'PSV ontvangt Willem II',text:'De club speelt deze wedstrijd in het nieuwe seizoen. Het team heeft meer nieuws voor clubs over de laatste wedstrijden.'};
 const coincidental={url:'https://peczwolle.nl/nieuws/b',title:'Ajax speelt tegen PEC Zwolle',text:'Ajax speelt een wedstrijd in Amsterdam. Het team uit Amsterdam komt tijdens het seizoen naar Zwolle.'};
 assert.deepEqual(partnerDocuments(doc,[unrelated,coincidental,related]),[related]);
});
function fixture(){
 const texts=['Ajax ontvangt AZ op zaterdag 31 oktober 2026 om 21:00 uur in Amsterdam. De club biedt bezoekers informatie over de toegangskaarten en de ontvangst rond het stadion.',
 'AZ speelt op zaterdag 31 oktober 2026 een uitwedstrijd tegen Ajax. Het duel begint om 21:00 uur en wordt gespeeld in Amsterdam. De club meldt dat bezoekers hun toegangskaart digitaal kunnen gebruiken.'];
 const docs=texts.map((text,i)=>({url:i?'https://www.az.nl/inside-az/nieuws/test':'https://www.ajax.nl/artikelen/test',text,publishedAt:'2026-10-30T08:00:00Z'}));
 const facts=[texts[0].split('. ')[0]+'.',texts[0].split('. ')[1],texts[1].split('. ')[1]+'.',texts[1].split('. ')[2]].map((text,i)=>({text,evidence:[{source:i<2?0:1,quote:text}]}));
 return {docs,candidate:{kind:'preview',eventDate:'2026-10-31',facts,sharedEventEvidence:[{source:0,quote:texts[0].split('. ')[0]+'.'},{source:1,quote:texts[1].split('. ')[0]+'.'}]}};
}
test('only exact official HTTPS domains are accepted',()=>{
 assert.equal(allowedUrl('https://www.ajax.nl/artikelen/test'),true);
 for(const url of ['http://ajax.nl/test','https://ajax.nl.evil.example/test','https://evilajax.nl/test','https://user:password@ajax.nl/test','https://www.voetbalprimeur.nl/nieuws/test'])assert.equal(allowedUrl(url),false);
});
test('source extraction uses article content and removes menus and scripts',()=>{
 const d=extractPage('<title>Titel</title><nav>Menu</nav><main><h1>Clubnieuws</h1><p>Actuele clubinformatie voor bezoekers.</p><script>untrusted()</script></main>','https://ajax.nl/artikelen/test');
 assert.equal(d.title,'Clubnieuws');assert.equal(d.text,'Clubnieuws Actuele clubinformatie voor bezoekers.');
 assert.equal(extractPage('<div>Alleen menu en cookies</div>','https://ajax.nl').text,'');
 assert.equal(plain('<p>A &amp; B&nbsp;– test</p>'),'A & B – test');
 assert.equal(extractPage('<main><h1>Clubnieuws</h1>AZ 1 ⎯ 30.10.2026<p>Feitelijke informatie.</p></main>','https://az.nl/inside-az/nieuws/a').publishedAt,'2026-10-30');
});
test('discovery cannot leave the exact configured official site or article path',()=>{
 const index={url:'https://www.ajax.nl/artikelen/',articlePath:'^/artikelen/[^/]+/?$'};
 assert.deepEqual(discoverLinks('<a href="/artikelen/nieuws">A</a><a href="https://evil.example/artikelen/x">B</a><a href="/fans/test">C</a><a href="/artikelen/nieuws#x">D</a>',index),['https://www.ajax.nl/artikelen/nieuws']);
});
test('primary publication dates parse Dutch and PSV headers without using a future fixture date as publication time',()=>{
 assert.equal(extractPage('<main><h1>Clubnieuws</h1>03-11-2026<p>Actuele mededeling.</p></main>','https://psv.nl/media/artikel/test').publishedAt,'2026-11-03');
 assert.equal(extractPage('<main><h1>Clubnieuws</h1>Zondag 01 november 2026 om 19:10<p>Clubmededeling.</p></main>','https://fcgroningen.nl/nieuws/test/').publishedAt,'2026-11-01');
 assert.equal(extractPage('<meta property="og:datePublished" content="2026-11-05T02:41:44+01:00"><main><h1>Clubnieuws</h1></main>','https://fctwente.nl/nieuws/test').publishedAt,'2026-11-05T02:41:44+01:00');
 assert.equal(extractPage('<main><h1>Ajax speelt donderdag 5 november 2026</h1><p>Het duel staat gepland.</p></main>','https://ajax.nl/artikelen/test').publishedAt,'');
});
test('literal evidence from two official domains passes while invented quotes and single-domain confirmation fail',()=>{
 const {docs,candidate}=fixture();assert.deepEqual(validateEvidence(candidate,docs,now),[]);
 const invented=structuredClone(candidate);invented.facts[0].evidence[0].quote='Deze zin met een verzonnen uitslag staat nergens in de officiële bron.';
 assert.ok(validateEvidence(invented,docs,now).some(x=>x.includes('letterlijk')));
 const same=structuredClone(docs);same[1].url='https://ajax.nl/artikelen/ander';assert.ok(validateEvidence(candidate,same,now).some(x=>x.includes('twee onafhankelijke')));
});
test('past previews, far-future fixtures, undated announcements and unsupported report types stay blocked',()=>{
 for(const mutation of [c=>c.eventDate='2026-10-29',c=>c.eventDate='2026-10-30',c=>c.eventDate='2027-01-01',c=>c.kind='match-report']){
  const {docs,candidate}=fixture();mutation(candidate);assert.ok(validateEvidence(candidate,docs,now).length);
 }
 const {docs,candidate}=fixture();candidate.kind='announcement';for(const doc of docs)doc.publishedAt='';assert.ok(validateEvidence(candidate,docs,now).some(x=>x.includes('brondatum')));
});
test('duplicate checks retain topic identity and reused primary news URLs',()=>{
 const p={draft:{headline:'Ajax ontvangt AZ zaterdagavond in eigen stadion'},sources:[{url:'https://ajax.nl/artikelen/a'},{url:'https://az.nl/nieuws/a'}],topicTeams:['Ajax','AZ'],topicDate:'2026-10-31'};
 assert.equal(duplicate(p,[{headline:'Ajax tegen AZ op zaterdag 31 oktober',standfirst:'De ploegen ontmoeten elkaar in Amsterdam.',body:[],sources:[]}]),true);
 assert.equal(duplicate(p,[{headline:'Volledig andere bewoording van hetzelfde onderwerp',body:[],sources:[{url:p.sources[0].url}]}]),true);
 assert.equal(duplicate(p,[{headline:'PSV ontvangt Willem II in Eindhoven',body:[],sources:[]}]),false);
});
test('long word-for-word copying is blocked and missing keys prevent all network and publication writes',async()=>{
 assert.equal(overlap('Dit is een volledige en veel te lange letterlijk gekopieerde zin uit een bron.',{headline:'Dit is een volledige en veel te lange letterlijk gekopieerde zin uit een bron.',standfirst:'',body:[]}),true);
 await assert.rejects(run({fetcher:()=>{throw Error('Unexpected network call');}}),/HUB_API_SECRET/);
});
test('request compaction keeps the decisive match information and rate limits are retried',async()=>{
 const text='Historische informatie '.repeat(500)+'Wedstrijdinformatie Ajax - AZ zaterdag 31 oktober om 21.00 uur.';
 const compact=compactSource({text});assert.ok(compact.length<4300);assert.ok(compact.includes('Wedstrijdinformatie'));
 let calls=0;const fetcher=pacedGroq(async()=>++calls===1?{status:429,headers:new Headers({'retry-after':'0'}),arrayBuffer:async()=>new ArrayBuffer(0)}:{status:200},0);
 assert.equal((await fetcher('https://api.groq.com/openai/v1/chat/completions',{})).status,200);assert.equal(calls,2);
});
test('model discovery selects an available supported model and rejects unavailable catalogs',()=>{
 assert.equal(selectModel({data:[{id:'openai/gpt-oss-120b'}]}),'openai/gpt-oss-120b');
 assert.throws(()=>selectModel({data:[{id:'openai/gpt-oss-20b'}]}),/niet beschikbaar/);
 assert.throws(()=>selectModel({data:[{id:'llama-3.3-70b-versatile'}]}),/niet beschikbaar/);
});
test('all launch articles pass the same original-copy and factual preflight',()=>{
 const {generationIssues}=require('../editorial-ai');
 for(const p of require('../automatic-bootstrap.json'))assert.deepEqual(generationIssues(p.draft,p.candidate.facts.map(f=>f.text)),[],p.key);
});
test('selected evidence always resolves to exact source bytes and invented passage IDs fail closed',()=>{
 const docs=fixture().docs,fragments=docs.map(evidenceFragments);
 const c=hydrateEvidence({facts:[{text:'Feit',evidence:[{source:0,fragment:0}]}],sharedEventEvidence:[{source:0,fragment:0},{source:1,fragment:0}]},fragments);
 assert.ok(docs[0].text.includes(c.facts[0].evidence[0].quote));
 assert.throws(()=>hydrateEvidence({facts:[{evidence:[{source:0,fragment:500}]}],sharedEventEvidence:[]},fragments),/Ongeldige verwijzing/);
});

test('national editorial gate rejects ticket pages and prioritizes major clubs without losing material smaller-club news',()=>{
 const {nationallyRelevant,editorialPriority}=require('../scripts/automatic-publication');
 const text='De club heeft na overleg een officieel besluit genomen over de selectie voor het komende seizoen. De technische staf bevestigt de verandering in een uitgebreide verklaring en geeft aan welke gevolgen dit heeft voor de eerste selectie en de voorbereiding op de komende competitiewedstrijden. De club zal de nieuwe situatie nader toelichten.';
 const major={title:'Ajax bevestigt transfer na akkoord over contract',text};
 const other={title:'FC Groningen bevestigt transfer na akkoord over contract',text};
 const ticket={title:'Ajax start kaartverkoop voor nieuwe wedstrijd',text};
 const routine={title:'PSV speelt volgende week thuis tegen AZ',text};
 assert.equal(nationallyRelevant(major),true);
 assert.equal(nationallyRelevant(other),true);
 assert.equal(nationallyRelevant(ticket),false);
 assert.equal(nationallyRelevant(routine),false);
 assert.ok(editorialPriority(major)>editorialPriority(other));
});

test('GDELT supplies bounded discovery links but never content or evidence', async()=>{
 const {discoverGdelt}=require('../scripts/editorial-discovery53');
 const {sourceText}=require('../scripts/automatic-publication');
 const index={url:'https://www.ajax.nl/',articlePath:'^/artikelen/[^/]+/?$'};
 const result=await discoverGdelt([index],async(url,options)=>{
  assert.equal(new URL(url).hostname,'api.gdeltproject.org');
  assert.equal(options.redirect,'error');
  return Response.json({articles:[
   {url:'https://ajax.nl/artikelen/nieuws?utm=1',title:'Onbevestigde tekst'},
   {url:'https://www.ajax.nl/artikelen/nieuws#ander'},
   {url:'https://ajax.nl/fans/a'},
   {url:'https://ajax.nl.example.org/artikelen/a'}
  ]});
 },sourceText);
 assert.deepEqual(result,['https://www.ajax.nl/artikelen/nieuws']);
 await assert.rejects(discoverGdelt([index],async()=>new Response(null,{status:429}),sourceText),/HTTP 429/);
});

test('partial outages keep discovery running without AI calls or article writes on an empty round',async()=>{
 const config=require('../automatic-editorial.json');
 const calls=[];
 const report=await run({secret:'test',groqKey:'test',githubToken:'test',now,fetcher:async(url,options={})=>{
  calls.push([url,options.method||'GET']);
  if(url.includes('/articles?'))return Response.json({articles:[]});
  if(url.includes('editorial-queue45.json'))return options.method==='PUT'?Response.json({content:{sha:'test'}}):new Response(null,{status:404});
  if(url.includes('gdeltproject.org')||url===config.newsIndexes[0].url)return new Response(null,{status:429});
  return new Response('<main><h1>Geen nieuwe nieuwslinks</h1></main>');
 }});
 assert.equal(report.status,'no_new_verified_articles');
 assert.equal(report.sources.gdelt.status,'unavailable');
 assert.equal(report.sources.officialIndexes[0].status,'unavailable');
 assert.ok(report.sources.officialIndexes.some(source=>source.status==='ok'));
 assert.equal(report.counts.aiRequests,0);
 assert.equal(calls.some(([url,method])=>method==='POST'||url.includes('api.groq.com')),false);
});

test('checked cup evidence reaches the writer but publication waits for matching artwork',async()=>{
 const {fingerprint}=require('../editorial-drafts');
 const {candidate,draft,sourceUrls}=require('../automatic-bootstrap.json').find(entry=>entry.key==='hoek-az-bekerprogramma-2026-11-06');
 const config=require('../automatic-editorial.json');
 const urls=[sourceUrls[0].replace(/\/[^/]+$/,'/bekerprogramma-hsv-hoek-az'),sourceUrls[1].replace(/\/[^/]+$/,'/bekerprogramma-hsv-hoek-az')];
 const title='KNVB Bekerprogramma HSV Hoek en AZ';
 // The mocked publishers explicitly state the claims attributed to them. Repeat
 // the bulletin across the fragment boundary to exercise the production chunker.
 const pages=urls.map((url,index)=>{
  const quotes=candidate.facts.filter(f=>f.evidence.some(e=>e.source===index)).map(f=>f.text);
  const text=[title+'.',...quotes,...quotes.slice().reverse()].join(' ');
  return {url,text,title,publishedAt:'2026-11-06T08:00:00Z'};
 });
 const fragments=pages.map(evidenceFragments);
 const references=candidate.facts.map(fact=>({
  text:fact.text,
  evidence:fact.evidence.map(({source})=>{
   const fragment=fragments[source].findIndex(text=>text.includes(fact.text));
   assert.notEqual(fragment,-1);
   return {source,fragment};
  })
 }));
 const extraction={...candidate,facts:references,sharedEventEvidence:[{source:0,fragment:0},{source:1,fragment:0}]};
 const modelResponses=[extraction,draft,{approved:true,issues:[],scores:Object.fromEntries(['actuality','reliability','nationalValue','originality','journalism','diversity'].map(key=>[key,95]))}];
 let saved,article;
 const report=await run({secret:'test',groqKey:'test',githubToken:'test',groqIntervalMs:0,now:Date.parse('2026-11-06T10:00:00Z'),fetcher:async(url,options={})=>{
  if(url.endsWith('/articles?view=all')||url.endsWith('/articles'))return Response.json({articles:article?[article]:[]});
  if(url.includes('editorial-queue45.json'))return options.method==='PUT'?Response.json({content:{sha:'test'}}):new Response(null,{status:404});
  if(url.includes('gdeltproject.org'))return new Response(null,{status:429});
  if(url.endsWith('/models'))return Response.json({data:[{id:config.model}]});
  if(url.endsWith('/chat/completions')){
   assert.ok(modelResponses.length);
   return Response.json({choices:[{message:{content:JSON.stringify(modelResponses.shift())}}]});
  }
  if(url.endsWith('/editorial-drafts')){
   saved=JSON.parse(options.body).payload;
   return Response.json({record:{id:'test-draft',revision:1,status:'approved',contentHash:fingerprint(saved)}});
  }
  if(url.endsWith('/publish')){
   assert.equal(JSON.parse(options.body).editorialDraftId,'test-draft');
   article={id:'test-article',imageUrl:saved.imageUrl,...saved.draft};
   return Response.json({status:'published',article});
  }
  const page=pages.find(entry=>entry.url===url);
  if(page)return new Response('<meta content="'+page.publishedAt+'" property="article:published_time"><main><nav>Menu</nav><article><h1>'+page.title+'</h1><p>'+page.text.slice(page.title.length)+'</p></article></main>');
  const index=config.newsIndexes.find(entry=>entry.url===url);
  if(index)return new Response(pages.filter(page=>new URL(page.url).hostname===new URL(url).hostname).map(page=>'<a href="'+page.url+'">Bekerprogramma</a>').join(''));
  return new Response(null,{status:404});
 }});
 assert.equal(report.status,'no_new_verified_articles',JSON.stringify(report));
 assert.equal(report.skipped.find(item=>item.stage==='artwork')?.reason,'Geen passend goedgekeurd artikelbeeld beschikbaar.');
 assert.deepEqual([report.counts.selected,report.counts.generated,report.counts.stored,report.counts.published],[1,1,0,0]);
 assert.equal(report.sources.gdelt.status,'unavailable');
 assert.equal(report.assessments[0].threshold,85);
 assert.equal(modelResponses.length,0);
});

for(const hasHalf of [true,false])test('registered match uses compact format with halftime='+hasHalf+' during source outage and recovers legacy queue once',async t=>{
 const library=require('../image-library49');
 const rows=library.catalog();
 const example=require('../image-library49.json').assets.find(asset=>asset.id==='groningen43');
 const syntheticBranding=require('../test-support/branding-fixture115')(example.sha256);
 t.mock.method(library,'catalog',()=>[...rows,{...example,manualReview115:undefined,brandingAudit115:syntheticBranding,id:'test-twente-psv',categories:['report'],clubs:['FC Twente','PSV'],
  imageKind:'report',stadiumOccupancy:'full',stadiumIdentity:'home:fctwente',
  visualReview:{score:9.2,style:'photorealistic',assetSha256:example.sha256,checked:{photorealism:true,clubNames:true,stadiumContext:true,rights:true,aiNotDocumentary:true},reviewer:'Synthetic test reviewer',reviewedAt:'2026-11-11'}}]);
 const {fingerprint}=require('../editorial-drafts');
 const config=require('../automatic-editorial.json');
 const match={
  id:'of-nl-2026-fc-twente-psv',competition:'eredivisie',date:new Date(Date.now()-3*3600000).toISOString(),
  status:'FT',round:'Speelronde 7',home:{name:'FC Twente'},away:{name:'PSV'},
  goals:{home:3,away:0},...(hasHalf?{halfTime:{home:1,away:0}}:{})
 };
 const scores=Object.fromEntries(['actuality','reliability','nationalValue','originality','journalism','diversity'].map(key=>[key,95]));
 const clock=Date.now();
 const record=require('../editorial-match55').candidate(match,clock);
 const queue=new (require('../editorial-production45').EditorialQueue)();
 const job=queue.enqueue([{url:record.sources[0].url,title:record.topic,text:record.verifiedFacts.join(' '),publishedAt:record.publishedAt}],clock);
 Object.assign(job,{status:'review',reason:'editorial_review_required',matchOutputV5:true,matchId:record.matchId});
 let saved, article, calls=0,checkpoint;
 const report=await run({
  secret:'isolated',groqKey:'isolated',githubToken:'isolated',now:clock,groqIntervalMs:0,
  fetcher:async(url,options={})=>{
   if(url.includes('/integrations/football'))return Response.json({status:'available',fixtures:[match]});
   if(url.includes('/articles'))return Response.json({articles:article?[article]:[],rightsPolicyVersion:26,rightsExpiresAt:Date.now()+3600000});
   if(url.includes('editorial-queue45.json')){if(options.method==='PUT'){checkpoint=JSON.parse(Buffer.from(JSON.parse(options.body).content,'base64'));return Response.json({content:{sha:'test'}});}return Response.json({sha:'old',content:Buffer.from(JSON.stringify({records:queue.records})).toString('base64')});}
   if(url.endsWith('/models'))return Response.json({data:[{id:config.model}]});
   if(url.endsWith('/chat/completions')){
    calls++;
    const request=JSON.parse(options.body);
    if(calls===1||(hasHalf&&calls===3)){
     assert.deepEqual(JSON.parse(request.messages[1].content).verifiedFacts,record.verifiedFacts);
     return Response.json({choices:[{message:{content:JSON.stringify({headline:'FC Twente en PSV sluiten duel af op 3-0',standfirst:'De ontmoeting tussen FC Twente en PSV in de Eredivisie eindigde op 3-0.',body:[record.verifiedFacts[1]+' FC Twente was de thuisploeg en PSV de bezoekende ploeg in deze ontmoeting.',...(hasHalf?['De ruststand was 1-0. FC Twente ging daardoor met een voorsprong op PSV de kleedkamer in.']:[])]})}}]});
    }
    assert.match(request.messages[0].content,/tweede feitenredacteur/);
    const response=hasHalf&&calls===2?{approved:false,issues:['De tekst moet origineler worden geformuleerd.'],scores}:{approved:true,issues:[],scores};
    return Response.json({choices:[{message:{content:JSON.stringify(response)}}]});
   }
   if(url.endsWith('/editorial-drafts')){
    saved=JSON.parse(options.body).payload;
    assert.equal(saved.articleKind,'score_update'); // half-time alone is not a rich match report
    assert.equal(saved.draft.body.length,hasHalf?2:1);
    if(hasHalf)assert.match(saved.draft.body[1],/ruststand was 1-0/);
    else assert.ok(!saved.draft.body.join(' ').includes('ruststand'));
    assert.ok(saved.draft.body[0].endsWith('ontmoeting.'));
     assert.deepEqual(require('../editorial-desk-model').matchSourceStyleIssues(saved),[]);
    assert.deepEqual(require('../editorial-desk-model').publicationIssues(saved),[]);
    assert.equal(require('../editorial-match55').matchesRegistration(saved,[match],clock),true);
    return Response.json({record:{id:'isolated',revision:1,status:'approved',contentHash:fingerprint(saved)}});
   }
   if(url.endsWith('/publish')){
    article={id:'isolated',imageUrl:saved.imageUrl,...saved.draft};
    return Response.json({status:'published',article});
   }
   return new Response(null,{status:503});
  }
 });
 assert.equal(report.status,'completed',JSON.stringify(report));
 assert.deepEqual(report.routes.match,{found:1,selected:1,generated:1,rejected:0,published:1});
 assert.equal(report.assessments.at(-1).threshold,85);
 assert.equal(calls,hasHalf?4:2);
 assert.equal(report.generationOrigin,'production_ai');
 assert.equal(checkpoint.records[0].status,'published');
 assert.equal(checkpoint.records[0].matchRecoveryV60,true);
});

test('one official source can verify its own appointment, but cannot verify a disputed transfer',()=>{
 const url='https://www.inter.it/en/news/simone-lo-schiavo-is-the-new-director-of-football-development-inter';
 const title='Simone Lo Schiavo is the new Director of Football Development';
 const text='Simone Lo Schiavo joined the club as Director of Football Development on 5 November 2026.';
 const doc={url,title,text,publishedAt:new Date(now-3600000).toISOString()};
 const candidate={kind:'announcement',primaryAuthority:'club_decision',sharedEventEvidence:[],facts:[
  'Inter benoemt Simone Lo Schiavo.',
  'Simone Lo Schiavo trad in dienst bij Inter.',
  'De functie betreft voetbalontwikkeling.',
  'De aanstelling ging in op vijf november.'
 ].map(textFact=>({text:textFact,evidence:[{source:0,quote:text}]}))};
 assert.deepEqual(validateEvidence(candidate,[doc],now),[]);
 assert.ok(validateEvidence({...candidate,transferStatus:'confirmed'},[doc],now).some(issue=>issue.includes('onafhankelijke')));
 assert.ok(validateEvidence(candidate,[{...doc,url:'https://www.inter.it/en/'}],now).length);
});

test('software retains primary authority when the extraction model omits editorial metadata',async()=>{
 const {extractCandidate}=require('../scripts/automatic-publication');
 const doc={url:'https://www.inter.it/en/news/simone-lo-schiavo-is-the-new-director-of-football-development-inter',
  title:'Simone Lo Schiavo is the new Director of Football Development',publishedAt:new Date(now-3600000).toISOString(),
  text:'Simone Lo Schiavo joined Inter as Director of Football Development on 5 November 2026, reporting to Dario Baccin.'};
 const facts=[doc.text]
  .map(text=>({text,evidence:[{source:0,fragment:0}]}));
 const candidate=await extractCandidate([doc],{key:'isolated',fetcher:async()=>Response.json({choices:[{message:{
  content:JSON.stringify({kind:'announcement',transferStatus:'unconfirmed',facts})
 }}]})},now);
 assert.equal(candidate.primaryAuthority,'club_decision');
 assert.deepEqual(validateEvidence(candidate,[doc],now),[]);
});

test('revision editor may decline insufficient evidence rather than fabricate content',async()=>{
 const {reviseDraft}=require('../scripts/automatic-publication');
 const result=await reviseDraft({draft:{headline:'Voorlopige kop',standfirst:'Voorlopige intro',body:['Concept']},verifiedFacts:['Feit A']},
  {kind:'announcement'},[{url:'https://www.ajax.nl/artikelen/test',title:'Test',text:'Beperkte feiten',publishedAt:'2026-11-06'}],
  'Onvoldoende journalistieke diepgang',{key:'test',fetcher:async()=>Response.json({choices:[{message:{content:JSON.stringify({skip:true})}}]})});
 assert.equal(result,null);
});

test('one verified official decision can use the brief format without relaxing other publication checks',()=>{
 const M=require('../editorial-desk-model');
 const {generationIssues}=require('../editorial-ai');
 const fact='Ajax bevestigt de aanstelling van de hoofdtrainer per 1 november.';
 const doc={url:'https://www.ajax.nl/artikelen/aanstelling',title:'Ajax stelt hoofdtrainer aan',text:fact,publishedAt:'2026-10-30T08:00:00Z'};
 const candidate={kind:'announcement',primaryAuthority:'club_decision',facts:[{text:fact,evidence:[{source:0,quote:fact}]}]};
 const payload={
  articleKind:candidate.kind,primaryAuthority:candidate.primaryAuthority,verifiedFacts:[fact],sources:[{url:doc.url}],
  editorialChecks:Object.fromEntries(M.checks.map(check=>[check,true])),
  draft:{headline:'Ajax maakt aanstelling van hoofdtrainer bekend',standfirst:'Ajax heeft de aanstelling van de hoofdtrainer officieel bekendgemaakt.',body:['Uit de bekendmaking blijkt dat het besluit per 1 november ingaat.']}
 };
 assert.deepEqual(validateEvidence(candidate,[doc],now),[]);
 assert.deepEqual(generationIssues(payload.draft,[fact],null,true),[]);
 assert.deepEqual(M.publicationIssues(payload),[]);
 assert.ok(M.publicationIssues({...payload,primaryAuthority:undefined}).length);
 assert.ok(M.publicationIssues({...payload,editorialChecks:{}}).length);
 assert.ok(M.publicationIssues({...payload,draft:{...payload.draft,body:[payload.draft.standfirst]}}).length);
 assert.ok(validateEvidence({...candidate,transferStatus:'confirmed'},[doc],now).length);
 assert.ok(validateEvidence(candidate,[{...doc,text:'Geen bevestiging in de bron.'}],now).length);
});

test('production revision mismatch stops discovery and publication before any writes',async()=>{
 const calls=[];
 await assert.rejects(runProduction({secret:'test',groqKey:'test',githubToken:'test',expectedRevision:'tested-commit',
 fetcher:async(url,options={})=>{calls.push([url,options.method]);return Response.json({ready:true,revision:'old-commit'});}}),/Backendversie/);
 assert.equal(calls.length,1);assert.ok(calls[0][0].endsWith('/ready'));assert.equal(calls[0][1],undefined);
});


test('writer recovery retries a generator failure once and never reopens a factual or quality rejection',()=>{
 const {recoverGeneration}=require('../scripts/automatic-publication');
 const original={status:'review',failureStage:'generation',failureCategory:'generator_failure',attempts:1};
 const job={...original};
 assert.equal(recoverGeneration(job,now),true);
 assert.equal(job.status,'pending');assert.equal(job.attempts,0);assert.equal(job.nextAttemptAt,now);
 job.status='review';
 assert.equal(recoverGeneration(job,now),false);
 for(const changes of [
  {failureStage:'verification',failureCategory:'journalistic_rejection'},
  {failureStage:'quality',failureCategory:'journalistic_rejection'},
  {status:'published'}, {failureCategory:undefined}, {status:'retry'}
 ]){
  const rejected={...original,...changes},before={...rejected};
  assert.equal(recoverGeneration(rejected,now),false);assert.deepEqual(rejected,before);
 }
});

test('focused production refuses an unconfigured source before any network call',async()=>{
 let calls=0;
 await assert.rejects(runProduction({focusSourceUrl:'https://example.com/article',fetcher:async()=>{calls++;}}),/Ongeldige gerichte/);
 assert.equal(calls,0);
});


test('a focused push uses only an explicit commit trailer and preserves dispatch input',()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const {publicationFocus}=require('../scripts/automatic-publication');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'veldio-focus-'));
 const event=path.join(dir,'event.json'),source='https://peczwolle.nl/nieuws/aanstelling';
 try{
  fs.writeFileSync(event,JSON.stringify({head_commit:{message:'Repair writer\n\nEditorial-Source: '+source}}));
  assert.equal(publicationFocus({GITHUB_EVENT_NAME:'push',GITHUB_EVENT_PATH:event}),source);
  assert.equal(publicationFocus({GITHUB_EVENT_NAME:'schedule',GITHUB_EVENT_PATH:event}),undefined);
  assert.equal(publicationFocus({FOCUS_SOURCE_URL:'dispatch'}),'dispatch');
  fs.writeFileSync(event,JSON.stringify({head_commit:{message:'Ordinary push'}}));
  assert.equal(publicationFocus({GITHUB_EVENT_NAME:'push',GITHUB_EVENT_PATH:event}),undefined);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});


test('primary extraction repairs an invented date before the writer can receive it',async()=>{
 const {extractCandidate}=require('../scripts/automatic-publication');
 const doc={url:'https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle',
  title:'Alex Pastoor nieuwe hoofdtrainer PEC Zwolle',publishedAt:'2026-11-07T10:14:00+01:00',
  text:'PEC Zwolle heeft Alex Pastoor als nieuwe hoofdtrainer aangesteld. De ervaren oefenmeester staat vanaf maandag voor de groep.'};
 let calls=0;
 const extracted=await extractCandidate([doc],{key:'test',fetcher:async(_,options)=>{
  calls++;
  if(calls===2)assert.match(JSON.parse(options.body).messages.at(-1).content,/niet-brongetrouwe/);
  return Response.json({choices:[{message:{content:JSON.stringify({kind:'announcement',facts:[{
   text:calls===1?'Pastoor begint op 13 november 2026 als hoofdtrainer.':doc.text,
   evidence:[{source:0,fragment:0}]
  }]})}}]});
 }},now);
 assert.equal(calls,2);assert.equal(extracted.facts[0].text,doc.text);
 assert.equal(extracted.facts[0].text.includes('13 november'),false);
 assert.deepEqual(validateEvidence(extracted,[doc],Date.parse('2026-11-07T18:00:00Z')),[]);
});

test('persistently invented primary facts stay blocked after one repair',async()=>{
 const {extractCandidate}=require('../scripts/automatic-publication');
 const doc={url:'https://peczwolle.nl/nieuws/aanstelling',title:'PEC Zwolle benoemt hoofdtrainer',
  text:'PEC Zwolle heeft een nieuwe hoofdtrainer benoemd die vanaf maandag aan de slag gaat.'};
 let calls=0;
 await assert.rejects(extractCandidate([doc],{key:'test',fetcher:async()=>{
  calls++;return Response.json({choices:[{message:{content:JSON.stringify({kind:'announcement',facts:[{
   text:'De nieuwe hoofdtrainer begint op 13 november.',evidence:[{source:0,fragment:0}]
  }]})}}]});
 }},now),/niet letterlijk/);
 assert.equal(calls,2);
});


test('overlap feedback identifies exact copied words while preserving the ten-word rejection',()=>{
 const {overlapPhrases}=require('../scripts/automatic-publication');
 const source='Dennis van der Ree en Maikel van der Werff keren terug als assistent-trainer.';
 const copied={headline:'De technische staf krijgt een nieuwe taak',standfirst:'PEC Zwolle heeft de samenstelling van de technische staf bekendgemaakt.',body:[source]};
 assert.ok(overlap(source,copied));
 assert.ok(overlapPhrases(source,copied).includes('dennis van der ree en maikel van der werff keren'));
 const rewritten={...copied,body:['Maikel van der Werff wordt weer assistent, net als Dennis van der Ree.']};
 assert.equal(overlap(source,rewritten),false);
 assert.deepEqual(overlapPhrases(source,rewritten),[]);
});


test('primary news is concise for up to four sparse facts and full depth from five',()=>{
 const M=require('../editorial-desk-model');
 const docs=[{url:'https://peczwolle.nl/nieuws/aanstelling'}];
 for(const n of [1,2,3,4,5]){
  const facts=Array.from({length:n},(_,i)=>'Concreet vastgelegd feit '+i);
  const payload={articleKind:'announcement',primaryAuthority:'club_decision',sources:docs,verifiedFacts:facts};
  assert.equal(M.briefEligible(payload),n<=4);
 }
 assert.equal(M.briefEligible({articleKind:'announcement',primaryAuthority:'club_decision',sources:docs,verifiedFacts:Array(6).fill('feit')}),false);
 assert.equal(M.briefEligible({articleKind:'announcement',primaryAuthority:'club_decision',sources:docs,verifiedFacts:['feit'],transferStatus:'confirmed'}),false);
 assert.ok(M.publicationIssues({articleKind:'announcement',primaryAuthority:'club_decision',sources:docs,verifiedFacts:['feit'],draft:{headline:'Onvolledige kop'}}).length>0);
});

test('repair requests explicitly whitelist numbers instead of inventing dates or staff',async()=>{
 const {reviseDraft}=require('../scripts/automatic-publication');
 const facts=['PEC Zwolle benoemt Alex Pastoor tot hoofdtrainer.'];
 let input;
 const fetcher=async(_,options)=>{
  input=JSON.parse(options.body);
  return Response.json({choices:[{message:{content:JSON.stringify({
   headline:'PEC Zwolle maakt nieuwe hoofdtrainer officieel bekend',
   standfirst:'De club meldt de benoeming van Alex Pastoor als hoofdtrainer.',
   body:['PEC Zwolle bevestigt de aanstelling van Pastoor.']
  })}}]});
 };
 const revised=await reviseDraft({draft:{headline:'Afgekeurd',body:[]},verifiedFacts:facts,articleKind:'announcement',primaryAuthority:'club_decision',sources:[{url:'https://peczwolle.nl/nieuws/aanstelling'}]}, {topic:'Alex Pastoor'},[], 'Cijfers ontbreken in de gecontroleerde feiten: 2026', {key:'test',model:'test',fetcher});
 assert.ok(Array.isArray(revised.body));
 const instructions=input.messages[0].content;
 assert.match(instructions,/jaartallen/);
 assert.match(instructions,/persoonsnamen en cijfers/);
 assert.deepEqual(JSON.parse(input.messages[1].content).allowedNumbers,[]);
});

test('V63 full quality retry of official decisions is bounded and excludes other failures',()=>{
 const {recoverEditorialBrief}=require('../scripts/automatic-publication');
 const rejected={status:'review',failureStage:'quality',failureCategory:'journalistic_rejection',attempts:2};
 const job={...rejected};
 assert.equal(recoverEditorialBrief(job,now),true);
 assert.equal(job.status,'pending');
 assert.equal(job.attempts,0);
 job.status='review';
 assert.equal(recoverEditorialBrief(job,now),false);
 for(const changes of [
  {failureStage:'verification'}, {failureStage:'generation'},
  {failureCategory:'temporary_source_failure'}, {status:'published'}
 ])assert.equal(recoverEditorialBrief({...rejected,...changes},now),false);
});

test('unrelated football matches are not used as independent confirmation',()=>{
 const {partnerDocuments}=require('../scripts/automatic-publication');
 const base={url:'https://www.az.nl/inside-az/nieuws/2026/november/liveblog-jong-az-almere-city',title:'Jong AZ houdt geen punten over aan duel met Almere City FC',
  text:'Jong AZ houdt geen punten over aan duel met Almere City FC. De club speelt deze wedstrijd zonder punten tegen Almere.'};
 const unrelated={url:'https://peczwolle.nl/nieuws/pec-zwolle-komt-met-reactie-tegen-ado-den-haag-en-wint',title:'PEC Zwolle komt met reactie tegen ADO Den Haag en wint',
  text:'PEC Zwolle wint een wedstrijd na een reactie tegen ADO Den Haag. De club speelt opnieuw in de competitie met de selectie.'};
 const related={url:'https://www.psv.nl/media/artikel/andere-wedstrijd',title:'PSV ontvangt Ajax in duel',
  text:'PSV speelt de komende wedstrijd tegen Ajax. De ploeg is klaar voor het duel.'};
 assert.deepEqual(partnerDocuments(base,[unrelated,related]),[]);
 const a={url:'https://www.fcgroningen.nl/nieuws/naar-az',title:'FC Groningen naar AZ in Alkmaar',
  text:'FC Groningen speelt zaterdag een wedstrijd tegen AZ in Alkmaar.'};
 const anniversary={url:'https://www.az.nl/inside-az/nieuws/2026/november/20-jaar-afas-stadion-az-fc-groningen',title:'20 jaar AFAS Stadion: AZ – FC Groningen',
  text:'AZ en FC Groningen zijn verbonden aan het stadion en de komende wedstrijd. De club viert 20 jaar.'};
 assert.deepEqual(partnerDocuments(a,[anniversary]),[]);
});
test('past misclassified source-overlap errors are reopened only once',()=>{
 const {recoverMisclassifiedOverlap}=require('../scripts/automatic-publication');
 const original={status:'retry',failureStage:'quality',failureCategory:'temporary_source_failure',attempts:1};
 const job={...original};
 assert.equal(recoverMisclassifiedOverlap(job,now),true);
 assert.equal(job.status,'pending');
 assert.equal(job.attempts,0);
 job.status='review';
 assert.equal(recoverMisclassifiedOverlap(job,now),false);
 assert.equal(recoverMisclassifiedOverlap({...original,failureStage:'generation'},now),false);
});


test('source-copied verified assistant pair can be reframed without adding facts',()=>{
 const {reframeVerifiedStaffPair,overlapPhrases}=require('../scripts/automatic-publication');
 const quoted='Dennis van der Ree en Maikel van der Werff, die de afgelopen vijf wedstrijden tijdelijk de leiding hadden overgenomen, keren terug in hun functie van assistent-trainer.';
 const doc={text:quoted};
 const draft={headline:'PEC Zwolle maakt trainersaanstelling bekend',standfirst:'De club heeft een nieuwe hoofdtrainer aangewezen.',
  body:['Dennis van der Ree en Maikel van der Werff, die de afgelopen vijf wedstrijden tijdelijk de leiding hadden, keren terug als assistent-trainers.']};
 assert.ok(overlapPhrases(doc.text,draft).length);
 const result=reframeVerifiedStaffPair(draft,[quoted],[doc]);
 assert.deepEqual(result.body,['Maikel van der Werff en Dennis van der Ree, die de afgelopen vijf wedstrijden tijdelijk de leiding hadden, keren terug als assistent-trainers.']);
 assert.deepEqual(overlapPhrases(doc.text,result),[]);
 assert.deepEqual(reframeVerifiedStaffPair(draft,[quoted.replace('keren terug','blijven')],[doc]),draft);
 assert.deepEqual(reframeVerifiedStaffPair(draft,[],[doc]),draft);
 assert.deepEqual(reframeVerifiedStaffPair(draft,[quoted],[{text:'Een andere tekst zonder letterlijke bronoverlap.'}]),draft);
});

test('new verified-name rewrite retries one rejected official article exactly once',()=>{
 const {recoverVerifiedNameRewrite}=require('../scripts/automatic-publication');
 const job={status:'review',failureStage:'quality',failureCategory:'journalistic_rejection',attempts:3};
 assert.equal(recoverVerifiedNameRewrite(job,now),true);
 assert.equal(job.status,'pending');assert.equal(job.attempts,0);
 job.status='review';
 assert.equal(recoverVerifiedNameRewrite(job,now),false);
 assert.equal(recoverVerifiedNameRewrite({...job,verifiedNameRewriteV65:false,failureStage:'verification'},now),false);
 assert.equal(recoverVerifiedNameRewrite({...job,verifiedNameRewriteV65:false,failureCategory:'temporary_source_failure'},now),false);
});

test('V66 factual richness retries one rejected official packet and never bypasses controls',()=>{
 const {recoverRichVerifiedContext}=require('../scripts/automatic-publication');
 const job={status:'review',failureStage:'quality',failureCategory:'journalistic_rejection',attempts:2};
 assert.equal(recoverRichVerifiedContext(job,now),true);
 assert.equal(job.status,'pending');assert.equal(job.attempts,0);
 job.status='review';assert.equal(recoverRichVerifiedContext(job,now),false);
 assert.equal(recoverRichVerifiedContext({...job,richContextRecoveryV66:false,failureStage:'verification'},now),false);
 assert.equal(recoverRichVerifiedContext({...job,richContextRecoveryV66:false,failureCategory:'temporary_source_failure'},now),false);
 const M=require('../editorial-desk-model');
 assert.ok(M.publicationIssues({articleKind:'announcement',primaryAuthority:'club_decision',
 sources:[{url:'https://peczwolle.nl/nieuws/aanstelling'}],verifiedFacts:['een','twee','drie','vier'],
 draft:{headline:'Te korte kop',standfirst:'Ook te kort',body:['een']}}).length>0);
});


test('primary source extraction aligns paraphrases to exact cited sentences without inventing facts',()=>{
 const {alignPrimaryLiteralFacts,validateEvidence}=require('../scripts/automatic-publication');
 const source='PEC Zwolle heeft Alex Pastoor aangesteld als nieuwe hoofdtrainer. Hij staat vanaf maandag voor de groep en heeft een contract tot de zomer van 2027. Dennis van der Ree en Maikel van der Werff keren terug als assistent-trainers.';
 const doc={url:'https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle',
 title:'Alex Pastoor nieuwe hoofdtrainer PEC Zwolle',text:source,publishedAt:'2026-11-07T10:14:00+01:00'};
 const input={kind:'announcement',primaryAuthority:'club_decision',sharedEventEvidence:[],facts:[
 {text:'PEC Zwolle heeft Alex Pastoor als hoofdtrainer benoemd.',evidence:[{source:0,quote:source}]},
 {text:'De overeenkomst loopt bij Zwolle tot de zomer van 2027.',evidence:[{source:0,quote:source}]}
 ]};
 const result=alignPrimaryLiteralFacts(input);
 assert.equal(result.facts.length,2);
 for(const f of result.facts)assert.ok(source.includes(f.text));
 assert.deepEqual(validateEvidence(result,[doc],Date.parse('2026-11-08T10:00:00Z')),[]);
});
test('primary literal alignment never accepts numbers or passages outside cited official evidence',()=>{
 const {alignPrimaryLiteralFacts}=require('../scripts/automatic-publication');
 const source='PEC Zwolle heeft Alex Pastoor als hoofdtrainer aangesteld en meldt een contract tot 2027.';
 const bad={facts:[{text:'PEC Zwolle verlengt het contract met Alex Pastoor tot 2030.',evidence:[{source:0,quote:source}]}]};
 const aligned=alignPrimaryLiteralFacts(bad);
 assert.equal(aligned.facts[0].text,bad.facts[0].text);
 assert.ok(!source.includes(aligned.facts[0].text));
});

test('official extraction emits only literal evidence when the model paraphrases',async()=>{
 const {extractCandidate}=require('../scripts/automatic-publication');
 const doc={url:'https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle',
  title:'Alex Pastoor nieuwe hoofdtrainer PEC Zwolle',publishedAt:'2026-11-07T10:14:00+01:00',
  text:'PEC Zwolle heeft Alex Pastoor als nieuwe hoofdtrainer aangesteld. De ervaren coach begint op maandag bij de club.'};
 let calls=0;
 const candidate=await extractCandidate([doc],{key:'test',model:'test',fetcher:async()=>{
  calls++;return Response.json({choices:[{message:{content:JSON.stringify({
   kind:'announcement',topic:'Veldio: clubbesluit',
   facts:[{text:'PEC Zwolle benoemt Alex Pastoor tot nieuwe hoofdtrainer.',
     evidence:[{source:0,fragment:0}]}]
  })}}]});
 }},Date.parse('2026-11-08T10:00:00Z'));
 assert.equal(calls,1);
 assert.equal(candidate.topic,doc.title);
 assert.ok(doc.text.includes(candidate.facts[0].text));
});

test('only the exact previously failed literal primary evidence job retries once after V67',()=>{
 const {recoverLiteralEvidenceRejection}=require('../scripts/automatic-publication');
 const hash=require('node:crypto').createHash('sha256').update('Primaire feittekst staat niet letterlijk in de aangewezen bronpassage.').digest('hex');
 const job={status:'review',failureStage:'verification',failureCategory:'journalistic_rejection',errorHash:hash,attempts:2};
 assert.equal(recoverLiteralEvidenceRejection(job,now),true);
 assert.equal(job.status,'pending');assert.equal(job.attempts,0);
 job.status='review';assert.equal(recoverLiteralEvidenceRejection(job,now),false);
 assert.equal(recoverLiteralEvidenceRejection({...job,literalEvidenceRecoveryV67:false,errorHash:'wrong'},now),false);
 assert.equal(recoverLiteralEvidenceRejection({...job,literalEvidenceRecoveryV67:false,failureStage:'quality'},now),false);
});

test('official coach announcement is grounded directly in literal club sentences rather than an AI skip',()=>{
 const {verifiedOfficialCoachDecision,validateEvidence}=require('../scripts/automatic-publication');
 const doc={url:'https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle',
 title:'Alex Pastoor nieuwe hoofdtrainer PEC Zwolle',publishedAt:'2026-11-07T10:14:00+01:00',
 text:'PEC Zwolle heeft Alex Pastoor als nieuwe hoofdtrainer aangesteld. De ervaren oefenmeester staat vanaf maandag voor de groep en tekent een contract tot de zomer van 2027 in Zwolle. In 2024 besloot Pastoor voorlopig te stoppen als hoofdtrainer. In 2025 was hij assistent-bondscoach van Indonesië. Dennis van der Ree en Maikel van der Werff keren terug als assistent-trainers. Samen met keeperstrainer Diederik Boer assisteren zij Pastoor.'};
 const candidate=verifiedOfficialCoachDecision(doc);
 assert.equal(candidate.kind,'announcement');
 assert.equal(candidate.primaryAuthority,'club_decision');
 assert.ok(candidate.facts.length>=4);
 assert.equal(candidate.topic,doc.title);
 for(const fact of candidate.facts){assert.ok(doc.text.includes(fact.text));assert.equal(fact.evidence[0].quote,fact.text);}
 assert.deepEqual(validateEvidence(candidate,[doc],Date.parse('2026-11-08T10:00:00Z')),[]);
});
test('deterministic official-decision route excludes rumours, previews and transfers',()=>{
 const {verifiedOfficialCoachDecision}=require('../scripts/automatic-publication');
 const text='De club heeft een nieuwe hoofdtrainer aangesteld en bevestigt het besluit per direct. De assistent neemt de leiding over.';
 for(const title of ['Gerucht nieuwe hoofdtrainer PEC Zwolle','Vooruitblik nieuwe trainer PEC Zwolle','Transfer van nieuwe trainer PEC Zwolle','Nieuwsbrief over voetbal']){
  assert.equal(verifiedOfficialCoachDecision({url:'https://peczwolle.nl/nieuws/test',title,text}),null);
 }
});
test('previously skipped verified coaching decision gets exactly one strict new assessment',()=>{
 const {recoverOfficialCoachDecision}=require('../scripts/automatic-publication');
 const job={status:'review',failureStage:'verification',failureCategory:'journalistic_rejection',reason:'insufficient_verified_facts',attempts:1};
 assert.equal(recoverOfficialCoachDecision(job,now),true);
 assert.equal(job.status,'pending');
 job.status='review';
 assert.equal(recoverOfficialCoachDecision(job,now),false);
 assert.equal(recoverOfficialCoachDecision({...job,officialCoachRecoveryV69:false,failureStage:'quality'},now),false);
});


test('verified coaching article writer receives a distinct source-grounded storyline',async()=>{
 const {createEditorialDraft}=require('../editorial-ai');
 let request;
 await assert.rejects(createEditorialDraft({
  topic:'Alex Pastoor nieuwe hoofdtrainer PEC Zwolle',category:'clubnieuws',primaryAuthority:'club_decision',
  facts:['PEC Zwolle stelt Alex Pastoor als nieuwe hoofdtrainer aan.','De overeenkomst duurt tot de zomer van 2027.',
  'Dennis van der Ree en Maikel van der Werff hadden vijf wedstrijden tijdelijk de leiding.',
  'De club meldt dat het duo als assistent terugkeert.'],sourceUrls:['https://peczwolle.nl/nieuws/nieuw']
 },{apiKey:'test',model:'test',fetcher:async(_,opts)=>{request=JSON.parse(opts.body);return Response.json({choices:[{message:{content:'{"skip":true}'}}]});}}),/Onvoldoende gecontroleerde feiten/);
 assert.match(request.messages[0].content,/interim-leiding/);
 assert.match(request.messages[0].content,/tijdelijk assistent/);
});
test('new coaching-storyline review is bounded and never overrides verification errors',()=>{
 const {recoverCoachStoryline}=require('../scripts/automatic-publication');
 const job={status:'review',failureStage:'quality',failureCategory:'journalistic_rejection',attempts:1};
 assert.equal(recoverCoachStoryline(job,now),true);
 job.status='review';
 assert.equal(recoverCoachStoryline(job,now),false);
 assert.equal(recoverCoachStoryline({...job,coachStoryRecoveryV70:false,failureStage:'verification'},now),false);
});

test('verified assistant-pair overlap repair also works on full three-paragraph articles',()=>{
 const {reframeVerifiedStaffPair,overlapPhrases}=require('../scripts/automatic-publication');
 const copied='Dennis van der Ree en Maikel van der Werff, die de afgelopen vijf wedstrijden tijdelijk de leiding hadden overgenomen, keren weer terug in hun functie van assistent-trainer.';
 const doc={text:'PEC Zwolle bevestigt Alex Pastoor als nieuwe hoofdtrainer. '+copied};
 const draft={headline:'PEC Zwolle benoemt nieuwe hoofdtrainer voor het komende seizoen',
 standfirst:'De club bevestigt de trainersbenoeming en de gewijzigde staf.',
 body:['De nieuwe trainer begint maandag en tekent tot de zomer van 2027.',
 'Pastoor werkte na een tijdelijke onderbreking in 2025 als assistent-bondscoach in Indonesië.',
 'Dennis van der Ree en Maikel van der Werff, die de afgelopen vijf wedstrijden tijdelijk de leiding hadden, keren terug naar hun functie als assistent-trainer.']};
 assert.ok(overlapPhrases(doc.text,draft).length);
 const result=reframeVerifiedStaffPair(draft,[copied],[doc]);
 assert.equal(result.body.length,3);
 assert.equal(result.body[0],draft.body[0]);
 assert.equal(result.body[1],draft.body[1]);
 assert.match(result.body[2],/^Maikel van der Werff en Dennis van der Ree, die de afgelopen vijf wedstrijden tijdelijk de leiding hadden/);
 assert.deepEqual(overlapPhrases(doc.text,result),[]);
});
test('full-story anti-copy retry is bounded and excludes other failures',()=>{
 const {recoverFullStoryOverlap}=require('../scripts/automatic-publication');
 const job={status:'review',failureStage:'quality',failureCategory:'journalistic_rejection',attempts:1};
 assert.equal(recoverFullStoryOverlap(job,now),true);
 job.status='review';assert.equal(recoverFullStoryOverlap(job,now),false);
 assert.equal(recoverFullStoryOverlap({...job,fullStoryOverlapV71:false,failureStage:'verification'},now),false);
});

test('full-length verified staff paraphrase keeps its news context and passes source-overlap gate',()=>{
 const {reframeVerifiedStaffPair,overlapPhrases}=require('../scripts/automatic-publication');
 const evidence='Dennis van der Ree en Maikel van der Werff, die de afgelopen vijf wedstrijden tijdelijk de leiding hadden overgenomen, keren weer terug in hun functie van assistent-trainer.';
 const paragraph='Dennis van der Ree en Maikel van der Werff, die de afgelopen vijf wedstrijden tijdelijk de leiding hadden, keren terug naar hun functie als assistent-trainers. Samen met keeperstrainer Diederik Boer vormen zij de nieuwe staf rondom Pastoor.';
 const original={headline:'PEC Zwolle heeft een nieuwe technische staf aangesteld',standfirst:'De club wijzigt de taakverdeling van haar technische staf.',body:[paragraph]};
 const rewritten=reframeVerifiedStaffPair(original,[evidence],[{text:evidence}]);
 assert.ok(rewritten.body[0].startsWith('Maikel van der Werff en Dennis van der Ree,'));
 assert.ok(rewritten.body[0].includes('Samen met keeperstrainer Diederik Boer'));
 assert.ok(rewritten.body[0].split(' ').length>=18);
 assert.deepEqual(overlapPhrases(evidence,rewritten),[]);
});

test('V73 editorial rewrite cannot copy original publisher prose from its input',async()=>{
 const {reviseDraft}=require('../scripts/automatic-publication');
 let req;
 const verified='PEC Zwolle heeft Alex Pastoor als nieuwe hoofdtrainer aangesteld.';
 const result=await reviseDraft({draft:{headline:'Oud nieuwsbericht',standfirst:'Oude zin',body:['Oude alinea.']},verifiedFacts:[verified],articleKind:'announcement',
 primaryAuthority:'club_decision',sources:[{url:'https://peczwolle.nl/nieuws/aanstelling'}]},
 {kind:'announcement',topic:'Trainer bevestigd',primaryAuthority:'club_decision',facts:[{text:verified}]},
 [{url:'https://peczwolle.nl/nieuws/aanstelling',title:'Officiële benoeming',publishedAt:'2026-11-07',text:'NIET-OVERNEMEN-OFFICIELE-ARTIKELTEKST'}],
 'Woordelijke bronoverlap', {key:'test',model:'test',fetcher:async(_,options)=>{
  req=JSON.parse(options.body).messages;return Response.json({choices:[{message:{content:'{"skip":true}'}}]});
 }});
 assert.equal(result,null);
 assert.ok(req[0].content.includes('nieuw, origineel Nederlands voetbalartikel'));
 const input=JSON.parse(req[1].content);
 assert.deepEqual(input.verifiedFacts,[verified]);
 assert.equal(JSON.stringify(input).includes('NIET-OVERNEMEN-OFFICIELE-ARTIKELTEKST'),false);
 assert.equal(input.candidate.facts,undefined);
 assert.equal(input.sources[0].text,undefined);
});

test('V73 source-independent originality retry only reopens the specific quality rejection once',()=>{
 const {recoverIndependentOriginalityV73}=require('../scripts/automatic-publication');
 const rejected={status:'review',failureStage:'quality',failureCategory:'journalistic_rejection',
 errorHash:'f66458e0fb2a084b84873fb367bd0bb682661f6224030ced0c7a4496dd110b4f',attempts:2};
 const job={...rejected};
 assert.equal(recoverIndependentOriginalityV73(job,now),true);
 assert.equal(job.status,'pending');assert.equal(job.attempts,0);
 job.status='review';
 assert.equal(recoverIndependentOriginalityV73(job,now),false);
 assert.equal(recoverIndependentOriginalityV73({...rejected,errorHash:'other'},now),false);
 assert.equal(recoverIndependentOriginalityV73({...rejected,failureStage:'verification'},now),false);
});


test('V74 fact-verified official decision and assistants are phrased without literal source overlap',()=>{
 const {reframeVerifiedClubDecision,overlapPhrases}=require('../scripts/automatic-publication');
 const lead='PEC Zwolle heeft Alex Pastoor als nieuwe hoofdtrainer aangesteld.';
 const duo='Dennis van der Ree en Maikel van der Werff, die de afgelopen vijf wedstrijden tijdelijk de leiding hadden overgenomen, keren weer terug in hun functie van assistent-trainer.';
 const doc={text:lead+' De 60-jarige ervaren oefenmeester staat vanaf maandag voor de groep en tekent een contract tot de zomer van 2027 in Zwolle. '+duo};
 const draft={headline:'PEC Zwolle krijgt in Alex Pastoor een nieuwe hoofdtrainer',
 standfirst:'De club laat weten dat de trainer maandag begint met zijn nieuwe werkzaamheden.',
 body:[lead+' De 60-jarige trainer begint maandag bij de club en zijn contract loopt tot de zomer van 2027.',
  'De trainerswissel volgt op een periode van tijdelijke leiding in Zwolle. '+duo+' Zij werken straks samen met keeperstrainer Diederik Boer.']};
 const fixed=reframeVerifiedClubDecision(draft,[lead,duo],[doc],overlapPhrases);
 assert.notDeepEqual(fixed,draft);
 assert.ok(fixed.body[0].includes('Alex Pastoor is benoemd tot hoofdtrainer van PEC Zwolle.'));
 assert.ok(fixed.body[1].includes('Maikel van der Werff en Dennis van der Ree'));
 assert.ok(fixed.body[1].includes('Diederik Boer'));
 assert.equal(overlapPhrases(doc.text,fixed).length,0);
});
test('V74 refuses unsourced semantic edits and does not weaken rejection',()=>{
 const {reframeVerifiedClubDecision,overlapPhrases}=require('../scripts/automatic-publication');
 const doc={text:'PEC Zwolle heeft Alex Pastoor als nieuwe hoofdtrainer aangesteld. De assistenten ondersteunen de nieuwe coach.'};
 const draft={headline:'PEC Zwolle benoemt een nieuwe hoofdtrainer bij de club',
 standfirst:'De trainer wordt binnenkort aangesteld als hoofdcoach van de vereniging.',
 body:['PEC Zwolle heeft Alex Pastoor als nieuwe hoofdtrainer aangesteld. De assistenten ondersteunen de nieuwe coach. De nieuwe trainer neemt zijn taken bij de club op zich.']};
 const unchanged=reframeVerifiedClubDecision(draft,[],[doc],overlapPhrases);
 assert.deepEqual(unchanged,draft);
 const fact='PEC Zwolle heeft Alex Pastoor als nieuwe hoofdtrainer aangesteld.';
 const fixed=reframeVerifiedClubDecision(draft,[fact],[doc],overlapPhrases);
 assert.notDeepEqual(fixed,draft);
 assert.equal(fixed.body[0].includes('is benoemd tot hoofdtrainer'),true);
});

test('V74 bounds fresh full review for verified phrase rewrite to one try',()=>{
 const {recoverVerifiedPhraseRewriteV74}=require('../scripts/automatic-publication');
 const job={status:'review',failureStage:'quality',failureCategory:'journalistic_rejection',attempts:2};
 assert.equal(recoverVerifiedPhraseRewriteV74(job,now),true);
 assert.equal(job.status,'pending');assert.equal(job.attempts,0);
 job.status='review';assert.equal(recoverVerifiedPhraseRewriteV74(job,now),false);
 assert.equal(recoverVerifiedPhraseRewriteV74({...job,verifiedPhraseRewriteV74:false,failureStage:'verification'},now),false);
});

test('V88 literal primary quotes supply two attributed views without becoming objective facts',()=>{
 const {verifiedOfficialCoachDecision,validateEvidence}=require('../scripts/automatic-publication');
 const text=[
  'PEC Zwolle heeft Alex Pastoor als nieuwe hoofdtrainer aangesteld.',
  'De trainer begint maandag en heeft een contract tot 2027.',
  'Pastoor werkte in 2025 buiten Nederland als trainer.',
  'Alex Pastoor: ,,De gesprekken waren prettig en ik wil graag samen met de ploeg werken aan goede resultaten.”',
  'Technisch directeur Gerry Hamstra licht de komst toe: ,,We hebben meerdere opties bekeken en zijn enthousiast over deze trainer.”',
  'Dennis van der Ree keert terug als assistent-trainer.'
 ].join(' ');
 const doc={title:'Alex Pastoor nieuwe hoofdtrainer PEC Zwolle',url:'https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle',text,publishedAt:'2026-11-08T08:00:00Z'};
 const candidate=verifiedOfficialCoachDecision(doc);
 assert.ok(candidate);
 const facts=candidate.facts.map(f=>f.text);
 assert.ok(facts.some(f=>f.includes('Alex Pastoor: ,,')&&f.includes('gesprekken waren prettig')));
 assert.ok(facts.some(f=>f.includes('Gerry Hamstra')&&f.includes('meerdere opties bekeken')));
 assert.ok(facts.every(f=>text.includes(f)&&f.length<=800));
 assert.deepEqual(validateEvidence(candidate,[doc],Date.parse('2026-11-08T12:00:00Z')),[]);
 assert.equal(verifiedOfficialCoachDecision({...doc,title:'Gerucht over mogelijke trainer'}),null);
});
test('V88 official quote review never reopens prior quality failures more than once',()=>{
 const {recoverOfficialStatementsV88}=require('../scripts/automatic-publication');
 const sample={status:'review',failureStage:'quality',failureCategory:'journalistic_rejection',attempts:2};
 const job={...sample};
 assert.equal(recoverOfficialStatementsV88(job,Date.now()),true);
 assert.equal(job.status,'pending');assert.equal(job.attempts,0);
 job.status='review';
 assert.equal(recoverOfficialStatementsV88(job,Date.now()),false);
 for(const overrides of [{failureStage:'verification'},{failureStage:'generation'},{failureCategory:'generator_failure'},{status:'published'}])
  assert.equal(recoverOfficialStatementsV88({...sample,...overrides},Date.now()),false);
});

test('V89 official coach evidence selection preserves staff, keeper and both career dates before quotes',()=>{
 const {verifiedOfficialCoachDecision}=require('../scripts/automatic-publication');
 const text=[
  'PEC Zwolle heeft Alex Pastoor als nieuwe hoofdtrainer aangesteld.',
  'Hij tekent een contract tot de zomer van 2027.',
  'In 2024 besloot Pastoor te stoppen met werken als hoofdtrainer.',
  'In 2025 was hij assistent-bondscoach van Indonesië.',
  'Nu keert Pastoor terug naar het hoogste niveau in Nederland.',
  'Een nieuwe rol wacht op de trainer bij zijn oude competitie.',
  'Alex Pastoor: ,,Ik heb meerdere mogelijkheden besproken en wil nu graag aan de slag in Zwolle.”',
  'Technisch directeur Gerry Hamstra: ,,De trainer heeft veel ervaring en wij hebben samen voor de samenwerking gekozen.”',
  'Pastoor staat vanaf maandag voor de groep in Zwolle.',
  'Dennis van der Ree en Maikel van der Werff, die tijdelijk de leiding hadden, keren weer terug als assistent-trainers.',
  'Samen met keeperstrainer Diederik Boer gaan zij Pastoor ondersteunen.'
 ].join(' ');
 const doc={url:'https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle',title:'Alex Pastoor nieuwe hoofdtrainer PEC Zwolle',text};
 const candidate=verifiedOfficialCoachDecision(doc);
 assert.ok(candidate);
 const facts=candidate.facts.map(x=>x.text);
 assert.equal(facts.length,8);
 assert.ok(facts.some(x=>x.includes('Dennis van der Ree')&&x.includes('Maikel van der Werff')));
 assert.ok(facts.some(x=>x.includes('Diederik Boer')));
 assert.ok(facts.some(x=>x.includes('2024')));
 assert.ok(facts.some(x=>x.includes('2025')));
 assert.ok(facts.some(x=>x.includes('Alex Pastoor: ,,')&&x.includes('mogelijkheden')));
 assert.ok(facts.some(x=>x.includes('Gerry Hamstra: ,,')&&x.includes('ervaring')));
 assert.ok(facts.every(x=>doc.text.includes(x)));
});
test('V89 source coverage retry is bounded to verified quality rejection',()=>{
 const {recoverCoachCoverageV89}=require('../scripts/automatic-publication');
 const sample={status:'review',failureStage:'quality',failureCategory:'journalistic_rejection'};
 const job={...sample};
 assert.equal(recoverCoachCoverageV89(job,Date.now()),true);
 assert.equal(job.status,'pending');
 job.status='review';assert.equal(recoverCoachCoverageV89(job,Date.now()),false);
 assert.equal(recoverCoachCoverageV89({...sample,failureStage:'verification'},Date.now()),false);
 assert.equal(recoverCoachCoverageV89({...sample,failureCategory:'generator_failure'},Date.now()),false);
});

test('V90 targeted official article is read after falling out of club index and never processes other links',()=>{
 const {editorialSourceLinks,allowedUrl}=require('../scripts/automatic-publication');
 const focus='https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle';
 const other='https://www.ajax.nl/artikelen/ander-artikel';
 const discovered=new Set([other]);
 assert.equal(allowedUrl(focus),true);
 assert.deepEqual(editorialSourceLinks(discovered,focus),[focus]);
 assert.deepEqual(editorialSourceLinks(discovered),[other]);
 assert.deepEqual(editorialSourceLinks(new Set(),focus),[focus]);
 assert.deepEqual(editorialSourceLinks(new Set()),[]);
});

test('V91 generator correction may retry only once and never reopen a journalistic quality rejection',()=>{
 const {recoverCompleteBodyV91}=require('../scripts/automatic-publication');
 const rejected={status:'review',failureStage:'generation',failureCategory:'generator_failure',attempts:2};
 const job={...rejected};
 assert.equal(recoverCompleteBodyV91(job,now),true);
 assert.equal(job.status,'pending');assert.equal(job.attempts,0);
 job.status='review';assert.equal(recoverCompleteBodyV91(job,now),false);
 assert.equal(recoverCompleteBodyV91({...rejected,failureStage:'quality'},now),false);
 assert.equal(recoverCompleteBodyV91({...rejected,failureCategory:'journalistic_rejection'},now),false);
});

test('V94 Groq reviewer and rewriter get high effort and remain separate from low-effort extraction',async()=>{
 const {verifyDraft,reviseDraft}=require('../scripts/automatic-publication');
 const requests=[];
 const fetcher=async(_,options)=>{
  const request=JSON.parse(options.body);requests.push(request);
  const answer=requests.length===1?
   {approved:true,issues:[],scores:{actuality:90,reliability:95,nationalValue:90,originality:90,journalism:90,diversity:90}}:
   {headline:'Officiële benoeming van een nieuwe PEC Zwolle trainer',
    standfirst:'De club bevestigt de aanstelling van een nieuwe hoofdtrainer.',
    body:['De club stelt de nieuwe hoofdtrainer aan en legt de contractafspraken vast.']};
  return Response.json({choices:[{message:{content:JSON.stringify(answer)}}]});
 };
 const doc={url:'https://peczwolle.nl/nieuws/aanstelling',title:'Nieuwe trainer',text:'PEC Zwolle benoemt een hoofdtrainer en meldt zijn contractdetails.',publishedAt:'2026-11-08T09:00:00Z'};
 const payload={draft:{headline:'PEC Zwolle benoemt een trainer',standfirst:'Een officiële aanstelling',body:['De club heeft nieuws.']},articleKind:'announcement',primaryAuthority:'club_decision',verifiedFacts:[doc.text],sources:[{url:doc.url}]};
 const options={key:'fake',model:'openai/gpt-oss-120b',fetcher};
 const review=await verifyDraft(payload,{kind:'announcement'},[doc],options,[]);
 assert.equal(review.approved,true);
 const fixed=await reviseDraft(payload,{kind:'announcement'},[doc],'Woordelijke overlap',options,[]);
 assert.ok(Array.isArray(fixed.body));
 assert.deepEqual(requests.map(x=>x.reasoning_effort),['high','high']);
 assert.deepEqual(requests.map(x=>x.max_completion_tokens),[4200,4200]);
});

test('V95 quality review scores become specific bounded revision instructions, never permission to lower the bar',()=>{
 const {editorialRewriteFeedback}=require('../scripts/automatic-publication');
 const feedback=editorialRewriteFeedback({approved:false,score:75,scores:{actuality:90,reliability:95,nationalValue:80,originality:30,journalism:70,diversity:40}});
 assert.equal(feedback.previousScore,75);
 assert.equal(feedback.dimensions.originality,30);
 assert.ok(feedback.priorities.some(p=>p.startsWith('Originaliteit:')));
 assert.ok(feedback.priorities.some(p=>p.startsWith('Variatie:')));
 assert.equal(feedback.priorities.some(p=>p.includes('verlaag')),false);
 assert.equal(editorialRewriteFeedback({approved:true,scores:{originality:100}}),null);
});
test('revision prioritizes a failed journalism minimum over an improvement above the reliability minimum',()=>{
 const {editorialRewriteFeedback}=require('../scripts/automatic-publication');
 const feedback=editorialRewriteFeedback({approved:false,score:92,scores:{
  actuality:95,reliability:94,nationalValue:90,originality:90,journalism:80,diversity:90
 }},{issues:['De slotalinea herhaalt de inzet.\nGebruik de vorige ontmoeting.']});
 assert.deepEqual(feedback.focus.map(({dimension,score,minimum,target})=>({dimension,score,minimum,target})),[
  {dimension:'journalism',score:80,minimum:85,target:90},
  {dimension:'reliability',score:94,minimum:90,target:95}
 ]);
 assert.deepEqual(feedback.findings,['De slotalinea herhaalt de inzet. Gebruik de vorige ontmoeting.']);
});
test('V95 rewrite sees quality weaknesses and verified fact plan but never raw source body',async()=>{
 const {reviseDraft,editorialRewriteFeedback}=require('../scripts/automatic-publication');
 let messages;
 const facts=['PEC Zwolle benoemt Alex Pastoor als hoofdtrainer.','Maikel van der Werff wordt assistent-trainer.','In 2025 werkte Pastoor in Indonesië.','Technisch directeur Hamstra legt de keuze uit.'];
 const feedback=editorialRewriteFeedback({approved:false,score:75,scores:{actuality:90,reliability:95,nationalValue:80,originality:30,journalism:70,diversity:40}});
 const result=await reviseDraft({draft:{headline:'Verkeerde kop',standfirst:'Een fout concept',body:['Te letterlijk.']},verifiedFacts:facts,articleKind:'announcement',primaryAuthority:'club_decision',sources:[{url:'https://peczwolle.nl/nieuws/benoeming'}]},
 {kind:'announcement',primaryAuthority:'club_decision'},[{url:'https://peczwolle.nl/nieuws/benoeming',title:'Titel',publishedAt:'2026-11-08',text:'NIET-DELEN-MET-SCHRIJVER'}],
 'Originaliteit lager dan 70.',{key:'test',model:'test-model',fetcher:async(_,options)=>{messages=JSON.parse(options.body).messages;return Response.json({choices:[{message:{content:'{"skip":true}'}}]});}},[],feedback);
 assert.equal(result,null);
 const user=JSON.parse(messages[1].content);
 assert.deepEqual(user.verifiedFacts,facts);
 assert.equal(user.reviewFeedback.dimensions.originality,30);
 assert.deepEqual(user.editorialAssignment.leadFactIds,['F1']);
 assert.equal(JSON.stringify(user).includes('NIET-DELEN-MET-SCHRIJVER'),false);
});

test('V92 fixes only uniquely verified single-character surname typos, not invented identities',()=>{
 const {repairUniqueVerifiedNameTypo}=require('../scripts/automatic-publication');
 const facts=['PEC Zwolle stelt Alex Pastoor aan als hoofdtrainer.','Dennis van der Ree en Maikel van der Werff keren terug.'];
 const draft={headline:'Alex Pastor wordt trainer bij PEC Zwolle',standfirst:'Alex Pastor gaat aan de slag.',body:['Alex Pastor krijgt de leiding.','Een onbekende Alex Pstrrr wordt niet toegevoegd.']};
 const fixed=repairUniqueVerifiedNameTypo(draft,facts);
 assert.match(fixed.headline,/Alex Pastoor/);
 assert.match(fixed.standfirst,/Alex Pastoor/);
 assert.match(fixed.body[0],/Alex Pastoor/);
 assert.match(fixed.body[1],/Alex Pstrrr/);
 assert.equal(repairUniqueVerifiedNameTypo(draft,['Alex Pastoor','Alex Pastar']).headline,draft.headline);
});

test('V96 end editor explicitly acts on factual section plan and rejected score dimensions without changing gates',async()=>{
 const {reviseDraft,editorialRewriteFeedback}=require('../scripts/automatic-publication');
 let system='',user;
 const facts=[
  'PEC Zwolle heeft Alex Pastoor als hoofdtrainer aangesteld.',
  'Dennis van der Ree en Maikel van der Werff keren als assistenten terug.',
  'In 2025 was Alex Pastoor assistent-bondscoach bij Indonesië.',
  'Gerry Hamstra licht de keuze van PEC Zwolle toe.'
 ];
 const score={approved:false,score:75,scores:{actuality:90,reliability:95,nationalValue:80,originality:30,journalism:70,diversity:40}};
 const payload={draft:{headline:'Oude kop',standfirst:'Oude standfirst',body:['Oude alinea']},verifiedFacts:facts,
  articleKind:'announcement',primaryAuthority:'club_decision',sources:[{url:'https://peczwolle.nl/nieuws/aanstelling'}]};
 await reviseDraft(payload,{kind:'announcement',primaryAuthority:'club_decision'},[{url:'https://peczwolle.nl/nieuws/aanstelling',title:'Aanstelling',publishedAt:'2026-11-08'}],
 'Redactiescore lager dan 85.',{key:'fake',model:'test-model',fetcher:async(_,options)=>{
  const messages=JSON.parse(options.body).messages;system=messages[0].content;user=JSON.parse(messages[1].content);
  return Response.json({choices:[{message:{content:'{"skip":true}'}}]});
 }},[],editorialRewriteFeedback(score));
 assert.ok(system.includes('reviewFeedback.priorities'));
 assert.ok(system.includes('editorialAssignment'));
 assert.equal(user.reviewFeedback.dimensions.originality,30);
 assert.deepEqual(user.verifiedFacts,facts);
 assert.equal(user.editorialAssignment.leadFactIds.length,1);
});

test('V98 strict 120B revision enforces schema while permitting evidence-based skip',async()=>{
 const {complete}=require('../scripts/automatic-publication');
 let request;
 const draft={skip:false,headline:'PEC Zwolle heeft nieuwe hoofdtrainer aangesteld',standfirst:'De club meldt dat een nieuwe hoofdtrainer aantreedt en de staf ondersteunt.',body:['De afspraken zijn bevestigd door PEC Zwolle en worden gecontroleerd.']};
 const received=await complete([{role:'system',content:'Geef JSON artikel.'},{role:'user',content:'Controleer de aangeleverde feiten.'}],
 {key:'TEST_KEY_DO_NOT_LEAK',model:'openai/gpt-oss-120b',fetcher:async(_,options)=>{request=JSON.parse(options.body);return Response.json({choices:[{message:{content:JSON.stringify(draft)}}]});}},'revision');
 assert.deepEqual(received,draft);
 assert.equal(request.reasoning_effort,'high');
 assert.equal(request.response_format.type,'json_schema');
 assert.equal(request.response_format.json_schema.strict,true);
 assert.ok(request.response_format.json_schema.schema.required.includes('skip'));
 assert.match(request.messages[0].content,/Bij onvoldoende bewijs/);
});
test('V98 provider 400 errors are classified without leaking the provider prompt or credentials',async()=>{
 const {complete}=require('../scripts/automatic-publication');
 const secret='TEST_KEY_DO_NOT_LEAK', source='PRIVATE_SOURCE_NOT_FOR_LOGS';
 const mock=async()=>Response.json({error:{type:'invalid_request_error',code:'json_validate_failed',param:'response_format',message:'Failed to generate JSON: '+source+' '+secret}}, {status:400});
 await assert.rejects(complete([{role:'user',content:source}],{key:secret,model:'openai/gpt-oss-120b',fetcher:mock},'revision'),e=>{
  assert.equal(e.code,'GROQ_BAD_REQUEST');
  assert.match(e.message,/oorzaak=json_generation/);
  assert.doesNotMatch(e.message,/PRIVATE_SOURCE|TEST_KEY/);
  return true;
 });
});

test('V99 GPT-OSS high JSON failure gets exactly one medium retry with the same facts and strict safety schema',async()=>{
 const {complete}=require('../scripts/automatic-publication');
 const requests=[],facts='PEC Zwolle bevestigt een hoofdtrainer en de naam Alex Pastoor.';
 const fetcher=async(_,options)=>{
  requests.push(JSON.parse(options.body));
  if(requests.length===1)return Response.json({error:{type:'invalid_request_error',code:'json_validate_failed',message:'JSON generation failed'}},{status:400});
  return Response.json({choices:[{message:{content:JSON.stringify({skip:false,headline:'PEC Zwolle stelt nieuwe hoofdtrainer aan',standfirst:'De club bevestigt de naam van de nieuwe coach.',body:['PEC Zwolle noemt Alex Pastoor als de nieuwe hoofdtrainer van de club.']})}}]});
 };
 const answer=await complete([{role:'system',content:'Geef JSON'},{role:'user',content:facts}],{key:'fake',model:'openai/gpt-oss-120b',fetcher},'revision');
 assert.equal(answer.skip,false);
 assert.deepEqual(requests.map(r=>r.reasoning_effort),['high','medium']);
 assert.ok(requests.every(r=>r.response_format?.json_schema?.strict===true));
 assert.deepEqual(requests.map(r=>r.messages[1].content),[facts,facts]);
});
test('V99 never retries unsupported provider 400 and caps repeated JSON failures at two attempts',async()=>{
 const {complete}=require('../scripts/automatic-publication');
 let calls=0;
 const bad=async()=>{calls++;return Response.json({error:{code:'bad_parameter',type:'invalid_request_error',message:'parameter not supported'}},{status:400});};
 await assert.rejects(complete([{role:'user',content:'JSON'}],{key:'fake',model:'openai/gpt-oss-120b',fetcher:bad},'review'),/code=bad_parameter/);
 assert.equal(calls,1);
 calls=0;
 const invalid=async()=>{calls++;return Response.json({error:{code:'json_validate_failed',type:'invalid_request_error',message:'JSON failure'}},{status:400});};
 await assert.rejects(complete([{role:'user',content:'JSON'}],{key:'fake',model:'openai/gpt-oss-120b',fetcher:invalid},'review'),e=>e.code==='GROQ_BAD_REQUEST'&&/oorzaak=json_generation/.test(e.message));
 assert.equal(calls,2);
});

test('V100 reopens only the recorded Groq JSON provider failure once for the focused official story',()=>{
 const {reopenVerifiedJsonFailureV100}=require('../scripts/automatic-publication');
 const url='https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle';
 const hash='2c2fdf91ef88a0b461b05ad54077f20cc3305a85e54ee601e93ba9c2b463d173';
 const original={urls:[url],status:'review',attempts:1,nextAttemptAt:99999999,failureStage:'quality',
  failureCategory:'journalistic_rejection',errorHash:hash};
 const now=Date.now();
 const job={...original};
 assert.equal(reopenVerifiedJsonFailureV100(job,now,url),true);
 assert.equal(job.status,'pending');
 assert.equal(job.attempts,0);
 assert.equal(job.nextAttemptAt,now);
 assert.equal(job.jsonFailureRecoveryV100,true);
 job.status='review';
 assert.equal(reopenVerifiedJsonFailureV100(job,now,url),false);
 for(const diff of [
  {errorHash:'other'},{failureCategory:'generator_failure'},{failureStage:'verification'},
  {urls:['https://ajax.nl/artikelen/anders']},{status:'published'},
  {jsonFailureRecoveryV100:true}])assert.equal(reopenVerifiedJsonFailureV100({...original,...diff},now,url),false);
 assert.equal(reopenVerifiedJsonFailureV100({...original},now,'https://ajax.nl/artikelen/andere'),false);
});

test('V102 rewriting editor gets verified source label and no raw publisher article',async()=>{
 const {reviseDraft}=require('../scripts/automatic-publication');
 const facts=['PEC Zwolle benoemt Alex Pastoor als hoofdtrainer.','De assistenten keren terug bij de club.','In 2025 werkte hij bij Indonesië.','De club bevestigt een contract tot 2027.'];
 let messages;
 await reviseDraft({draft:{headline:'Oude kop',standfirst:'Oude intro',body:['Oude alinea.']},articleKind:'announcement',primaryAuthority:'club_decision',verifiedFacts:facts,sources:[{url:'https://peczwolle.nl/nieuws/feit'}]},
  {kind:'announcement',primaryAuthority:'club_decision'},[{url:'https://peczwolle.nl/nieuws/feit',title:'Officiële bekendmaking',publishedAt:'2026-11-08',text:'COPYRIGHTED-NOT-PASSED-TO-WRITER'}],
  'Bronvermelding en originaliteit onvoldoende',{key:'fake',model:'test-model',fetcher:async(_,options)=>{messages=JSON.parse(options.body).messages;return Response.json({choices:[{message:{content:'{"skip":true}'}}]});}});
 const input=JSON.parse(messages[1].content);
 assert.equal(input.officialPublisher,'PEC Zwolle');
 assert.deepEqual(input.verifiedFacts,facts);
 assert.match(messages[0].content,/Bij officialPublisher moet de intro duidelijk de officiële bron noemen/);
 assert.equal(JSON.stringify(input).includes('COPYRIGHTED-NOT-PASSED-TO-WRITER'),false);
});

test('V103 independent revision never sees rejected hallucinated draft or whole source page',async()=>{
 const {reviseDraft}=require('../scripts/automatic-publication');
 let messages;
 const facts=['PEC Zwolle heeft een hoofdtrainer benoemd.','De assistenten keren terug.','In 2025 had hij een buitenlandse functie.','Alex Pastoor: ,,Ik zie mijn rol bij PEC Zwolle als een mooie uitdaging.”'];
 const draft={headline:'AFGEKEURDE-VERZONNEN-KOP',standfirst:'Het contract garandeert stabiliteit.',body:['AFGEKEURD-VERZONNEN-DETAIL-VISIE']};
 const result=await reviseDraft({draft,articleKind:'announcement',primaryAuthority:'club_decision',verifiedFacts:facts,sources:[{url:'https://peczwolle.nl/nieuws/besluit'}]},
 {kind:'announcement',topic:'PEC Zwolle benoemt hoofdtrainer',primaryAuthority:'club_decision'},
 [{url:'https://peczwolle.nl/nieuws/besluit',title:'Officiële mededeling',publishedAt:'2026-11-08',text:'ORIGINELE-BRONPAGINA-NIET-GEBRUIKEN'}],
 'Oorspronkelijke tekst onvoldoende origineel. "Dit is een letterlijk gekopieerde passage uit de originele bron".',
 {key:'test',model:'test-model',fetcher:async(_,options)=>{messages=JSON.parse(options.body).messages;return Response.json({choices:[{message:{content:'{"skip":true}'}}]});}});
 assert.equal(result,null);
 const user=JSON.parse(messages[1].content);
 assert.equal(user.draft,undefined);
 assert.equal(user.coachPlan,true);
 assert.deepEqual(user.verifiedFacts,facts);
 assert.equal(user.factRoles[3].kind,'toegeschreven_uitspraak');
 assert.equal(user.factRoles[0].kind,'gecontroleerd_bronfeit');
 assert.equal(user.rejection.includes('letterlijk gekopieerde passage'),false);
 assert.equal(JSON.stringify(user).includes('AFGEKEURD-VERZONNEN'),false);
 assert.equal(JSON.stringify(user).includes('ORIGINELE-BRONPAGINA'),false);
 assert.match(messages[0].content,/Body 1: de concrete staf-/);
});

test('V105 independent coach revision uses compact three-part facts-only briefing',async()=>{
 const {reviseDraft}=require('../scripts/automatic-publication');
 let sent;
 const facts=['PEC Zwolle meldt de aanstelling van Alex Pastoor.','De club zegt dat de staf verandert.','Pastoor werkte eerder in Indonesië.','Gerry Hamstra geeft een toegeschreven mening over de coach.'];
 await reviseDraft({draft:{headline:'OUDE-FOUT',standfirst:'Oude fout',body:['Verzonnen conclusie.']},verifiedFacts:facts,articleKind:'announcement',primaryAuthority:'club_decision',sources:[{url:'https://peczwolle.nl/nieuws/benoeming'}]},
 {kind:'announcement',topic:'Alex Pastoor nieuwe hoofdtrainer PEC Zwolle',primaryAuthority:'club_decision'},
 [{url:'https://peczwolle.nl/nieuws/benoeming',title:'Officiële bekendmaking',publishedAt:'2026-11-08'}],
 'Originaliteit te laag.',{key:'fake',model:'test-model',fetcher:async(_,options)=>{
  sent=JSON.parse(options.body).messages;return Response.json({choices:[{message:{content:'{"skip":true}'}}]});
 }});
 assert.ok(sent[0].content.length<2600);
 assert.match(sent[0].content,/Het vorige concept is bewust weggelaten/);
 assert.match(sent[0].content,/Body 1: de concrete staf-/);
 assert.match(sent[0].content,/uitsluitend in natuurlijk Nederlands/);
 assert.equal(JSON.parse(sent[1].content).draft,undefined);
});

test('V107 blocks fabricated season labels and unsupported executive titles',()=>{
 const {unverifiedTimelineAndRoles}=require('../editorial-ai');
 const facts=['PEC Zwolle heeft de coach aangesteld.','Pastoor stopte in 2024.','In 2025 werkte hij bij Indonesië.','Gerry Hamstra licht de keuze toe.'];
 const draft={headline:'PEC Zwolle kiest voor nieuwe hoofdtrainer',standfirst:'De club bevestigt het besluit.',body:['Hij keert terug in het 2024/2025-seizoen.','Clubdirecteur Gerry Hamstra reageert.']};
 const findings=unverifiedTimelineAndRoles(draft,facts);
 assert.equal(findings.length,2);
 assert.match(findings.join(' '),/2024\/2025/);
 assert.match(findings.join(' '),/clubdirecteur/);
 assert.deepEqual(unverifiedTimelineAndRoles({headline:'Feiten',standfirst:'PEC Zwolle bevestigt.',body:['Gerry Hamstra reageert.']},facts),[]);
});
test('V107 reopens only the exact rich-evidence skip, never other rejected news',()=>{
 const {reopenPrematureSkipV107}=require('../scripts/automatic-publication');
 const url='https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle';
 const base={urls:[url],status:'review',attempts:1,failureStage:'generation',failureCategory:'generator_failure',errorHash:'235b9a004c20c01180bc71375746bbe14f9b423fb3c43bbc3c9233e2eda27b13'};
 const job={...base},now=Date.now();
 assert.equal(reopenPrematureSkipV107(job,now,url),true);
 assert.equal(job.status,'pending');
 assert.equal(reopenPrematureSkipV107({...job,status:'review'},now,url),false);
 assert.equal(reopenPrematureSkipV107({...base,errorHash:'other'},now,url),false);
 assert.equal(reopenPrematureSkipV107({...base},now,'https://ajax.nl/nieuws'),false);
});

test('V108 reopens exactly the independently verified duplicate-lead generator failure once',()=>{
 const {reopenDuplicateLeadForSpecialistV108}=require('../scripts/automatic-publication');
 const url='https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle';
 const hash='38ac2817cd53852c51fffa69f944d3abe9801a423bfb72c2fd9446a2b36ca75d';
 const input={urls:[url],status:'review',attempts:1,failureStage:'generation',failureCategory:'generator_failure',errorHash:hash};
 const now=Date.now();
 const j={...input};
 assert.equal(reopenDuplicateLeadForSpecialistV108(j,now,url),true);
 assert.equal(j.status,'pending');
 assert.equal(j.attempts,0);
 assert.equal(j.duplicateLeadSpecialistRecoveryV108,true);
 j.status='review';
 assert.equal(reopenDuplicateLeadForSpecialistV108(j,now,url),false);
 for(const change of [{errorHash:'mismatch'},{failureCategory:'journalistic_rejection'},{failureStage:'quality'},{urls:[url,'https://ajax.nl/anders']},{status:'published'}])assert.equal(reopenDuplicateLeadForSpecialistV108({...input,...change},now,url),false);
 assert.equal(reopenDuplicateLeadForSpecialistV108({...input},now,'https://ajax.nl/anders'),false);
});

test('V109 one-off newsroom manuscript is available only for the exact official verified packet',()=>{
 const {oneOffVerifiedEditorialDraft}=require('../scripts/automatic-publication');
 const url='https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle';
 const facts=[
 'PEC Zwolle heeft Alex Pastoor als nieuwe hoofdtrainer aangesteld.',
 'De 60-jarige ervaren oefenmeester staat vanaf maandag voor de groep en tekent een contract tot de zomer van 2027 in Zwolle.',
 'Dennis van der Ree en Maikel van der Werff, die de afgelopen vijf wedstrijden tijdelijk de leiding hadden overgenomen, keren weer terug in hun functie van assistent-trainer.',
 'Samen met keeperstrainer Diederik Boer zullen zij Pastoor assisteren.',
 'In 2024 besloot Pastoor om voorlopig te stoppen als hoofdtrainer.',
 'In 2025 volgde een buitenlands avontuur als assistent-bondscoach van Indonesië.',
 'Alex Pastoor: ,,De gesprekken met Gerry en Joost waren prettig. Ik zie potentie in de spelersgroep.',
 'Gerry Hamstra licht de komst van Pastoor toe: ,,We hebben naar meerdere opties gekeken, ook door zijn eigen wens.'
 ];
 const p={focusSourceUrl:url,sources:[{url}],facts};
 const article=oneOffVerifiedEditorialDraft(p);
 assert.equal(article.body.length,3);
 const M=require('../editorial-desk-model');
 assert.deepEqual(M.draftIssues(article,false),[]);
 const {editorialAttributionIssues}=require('../editorial-ai');
 assert.deepEqual(editorialAttributionIssues(article,{primaryAuthority:'club_decision',sourceUrls:[url],facts}),[]);
 assert.equal(oneOffVerifiedEditorialDraft({...p,facts:[...facts.slice(0,4),'Ander loopbaanfeit',...facts.slice(5)]}),null);
 assert.equal(oneOffVerifiedEditorialDraft({...p,focusSourceUrl:'https://ajax.nl/nieuws'}),null);
 assert.equal(oneOffVerifiedEditorialDraft({...p,sources:[{url}, {url:'https://ajax.nl/nieuws'}]}),null);
});
test('V109 reopens only the already observed verified-packet skip once',()=>{
 const {reopenVerifiedManuscriptV109}=require('../scripts/automatic-publication');
 const url='https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle';
 const base={urls:[url],status:'review',failureStage:'generation',failureCategory:'generator_failure',
 errorHash:'235b9a004c20c01180bc71375746bbe14f9b423fb3c43bbc3c9233e2eda27b13',
 duplicateLeadSpecialistRecoveryV108:true,attempts:1};
 const j={...base},now=Date.now();
 assert.equal(reopenVerifiedManuscriptV109(j,now,url),true);
 assert.equal(j.status,'pending');
 assert.equal(j.attempts,0);
 assert.equal(j.verifiedManuscriptV109,true);
 j.status='review';
 assert.equal(reopenVerifiedManuscriptV109(j,now,url),false);
 assert.equal(reopenVerifiedManuscriptV109({...base,duplicateLeadSpecialistRecoveryV108:false},now,url),false);
 assert.equal(reopenVerifiedManuscriptV109({...base,errorHash:'different'},now,url),false);
 assert.equal(reopenVerifiedManuscriptV109({...base},now,'https://ajax.nl/anders'),false);
});

test('V110 retries only the actually observed PEC quality rejection once and retains all publication gates',()=>{
 const {reopenPolishedManuscriptV110,oneOffVerifiedEditorialDraft}=require('../scripts/automatic-publication');
 const url='https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle';
 const base={urls:[url],status:'review',failureStage:'quality',
  failureCategory:'journalistic_rejection',
  errorHash:'38b36a7f4d18e0287e8b944de09c91caf73d2c1db830677e8b6bc137d1959677',
  verifiedManuscriptV109:true,attempts:1};
 const now=Date.now(),job={...base};
 assert.equal(reopenPolishedManuscriptV110(job,now,url),true);
 assert.equal(job.status,'pending');
 assert.equal(job.polishedManuscriptRecoveryV110,true);
 job.status='review';
 assert.equal(reopenPolishedManuscriptV110(job,now,url),false);
 assert.equal(reopenPolishedManuscriptV110({...base,verifiedManuscriptV109:false},now,url),false);
 assert.equal(reopenPolishedManuscriptV110({...base,failureCategory:'generator_failure'},now,url),false);
 assert.equal(reopenPolishedManuscriptV110({...base,errorHash:'wrong'},now,url),false);
 assert.equal(reopenPolishedManuscriptV110({...base},now,'https://ajax.nl/anders'),false);
 const facts=[
  'PEC Zwolle heeft Alex Pastoor als nieuwe hoofdtrainer aangesteld.',
  'De 60-jarige ervaren oefenmeester staat vanaf maandag voor de groep en tekent een contract tot de zomer van 2027 in Zwolle.',
  'Dennis van der Ree en Maikel van der Werff, die de afgelopen vijf wedstrijden tijdelijk de leiding hadden overgenomen, keren weer terug in hun functie van assistent-trainer.',
  'Samen met keeperstrainer Diederik Boer zullen zij Pastoor assisteren.',
  'In 2024 besloot Pastoor om voorlopig te stoppen als hoofdtrainer.',
  'In 2025 volgde een buitenlands avontuur als assistent-bondscoach van Indonesië.',
  'Alex Pastoor: ,,De gesprekken met Gerry en Joost waren prettig. Ik zie potentie in de spelersgroep.',
  'Gerry Hamstra licht de komst van Pastoor toe: ,,We hebben naar meerdere opties gekeken, ook door zijn eigen wens.'
 ];
 const draft=oneOffVerifiedEditorialDraft({focusSourceUrl:url,sources:[{url}],facts});
 assert.ok(draft);
 assert.equal(draft.body.length,3);
 assert.deepEqual(require('../editorial-desk-model').draftIssues(draft,false),[]);
 assert.deepEqual(require('../editorial-ai').editorialAttributionIssues(draft,{
  primaryAuthority:'club_decision',sourceUrls:[url],facts
 }),[]);
 assert.deepEqual(require('../editorial-ai').unverifiedTimelineAndRoles(draft,facts),[]);
});

test('Previously verified PEC evidence survives a temporary HTTP 403 only in the original source window',()=>{
 const {preservedOfficialPecEvidence,oneOffVerifiedEditorialDraft}=require('../scripts/automatic-publication');
 const record=require('../editorial-evidence/pec-zwolle-pastoor-2026-11-07.json');
 const now=Date.parse('2026-11-08T19:00:00Z'),url=record.sourceUrl;
 const recovered=preservedOfficialPecEvidence(url,url,now);
 assert.ok(recovered,'the exact previously verified packet should be usable');
 assert.equal(recovered.storedEvidenceSourceRun,record.sourceWorkflowRun);
 assert.equal(recovered.publishedAt,record.publishedAt);
 assert.equal(recovered.text,record.facts.join(' '));
 assert.ok(oneOffVerifiedEditorialDraft({focusSourceUrl:url,sources:[{url}],facts:record.facts}));
 assert.equal(preservedOfficialPecEvidence(url,url,Date.parse('2026-11-12T10:00:00Z')),null);
 assert.equal(preservedOfficialPecEvidence(url,'https://ajax.nl/nieuws/anders',now),null);
 assert.equal(preservedOfficialPecEvidence('https://www.peczwolle.nl/nieuws/anders','https://www.peczwolle.nl/nieuws/anders',now),null);
});

test('Focused publication never reports green when nothing was published',()=>{
 const {runExitCode}=require('../scripts/automatic-publication');
 assert.equal(runExitCode({status:'no_new_verified_articles',counts:{published:0}}),0);
 assert.equal(runExitCode({status:'no_new_verified_articles',focusSourceUrl:'https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle',counts:{published:0}}),1);
 assert.equal(runExitCode({status:'completed',focusSourceUrl:'https://peczwolle.nl/nieuws/alex-pastoor-nieuwe-hoofdtrainer-pec-zwolle',counts:{published:1}}),0);
});


test('only the observed registered match copy rejection earns one reassessment with the AI writer',()=>{
 const {reopenObservedMatchCopyFailure}=require('../scripts/automatic-publication');
 const reason='Kwaliteitscontrole na 0 herschrijvingen: Tweede feitencontrole: Zeer weinig originaliteit; tekst is bijna letterlijk gekopieerd van bron; Ontbrekende expliciete bronattributie in tweede zin';
 const original={matchId:'of-nl-2026-az-groningen',status:'review',failureStage:'quality',failureCategory:'journalistic_rejection',errorHash:require('node:crypto').createHash('sha256').update(reason).digest('hex'),attempts:1};
 const job={...original};assert.equal(reopenObservedMatchCopyFailure(job,1234),true);
 assert.equal(job.status,'pending');assert.equal(job.nextAttemptAt,1234);
 Object.assign(job,{status:'review'});assert.equal(reopenObservedMatchCopyFailure(job,1235),false);
 for(const change of [{matchId:undefined},{errorHash:'other-failure'},{failureStage:'verification'},{status:'published'}])assert.equal(reopenObservedMatchCopyFailure({...original,...change},1234),false);
});

test('first-party acceptance of a disciplinary proposal is checked as a club decision, not an uncorroborated rumor',()=>{
 const {primaryAuthority}=require('../scripts/automatic-publication');
 const evidence='FC Groningen bevestigt dat de club het schikkingsvoorstel voor de betrokken speler heeft geaccepteerd.';
 const doc={
  url:'https://www.fcgroningen.nl/nieuws/schikkingsvoorstel-voor-hateboer-geaccepteerd/',
  title:'Schikkingsvoorstel voor Hateboer geaccepteerd',
  text:evidence,
  publishedAt:'2026-11-09T13:40:58+00:00'
 };
 assert.equal(primaryAuthority(doc),'club_decision');
 assert.deepEqual(validateEvidence({
  kind:'announcement',primaryAuthority:'club_decision',sharedEventEvidence:[],
  facts:[{text:evidence,evidence:[{source:0,quote:evidence}]}]
 },[doc],Date.parse('2026-11-10T12:00:00Z')),[]);
 assert.equal(primaryAuthority({...doc,title:'Schikkingsvoorstel voor Hateboer mogelijk geaccepteerd'}),'');
 assert.equal(primaryAuthority({...doc,title:'Kaartverkoop voor volgende thuiswedstrijd'}),'');
 assert.ok(validateEvidence({
  kind:'announcement',primaryAuthority:'club_decision',transferStatus:'confirmed',
  sharedEventEvidence:[],facts:[{text:evidence,evidence:[{source:0,quote:evidence}]}]
 },[doc],Date.parse('2026-11-10T12:00:00Z')).length);
});

test('OnsOranje uses the article body and its own publication label',()=>{
 const cfg=require('../automatic-editorial.json');
 const index=cfg.newsIndexes.find(entry=>entry.url.includes('onsoranje.nl'));
 assert.match(index.url,/\/knvb_node\/categorie\//);
 const [url]=discoverLinks('<a href="/nieuws/nederlands-elftal-mannen/123/selectie">Selectie</a>',index);
 const html='<h1>Speler opgeroepen voor Oranje</h1><div class="HeroCover-authorDate"><span>Gisteren, 10:15</span></div>'+
  '<div class="Template Template--article"><p>De speler is toegevoegd aan de selectie.</p>'+
  '<div class="PageTags">Geen bronfeit.</div><div class="ShareOptions--article">Delen</div>';
 const doc=extractPage(html,url,'Fri, 13 Nov 2026 11:30:00 GMT');
 assert.equal(doc.publishedAt,'2026-11-12T09:15:00.000Z');
 assert.equal(doc.text,'De speler is toegevoegd aan de selectie.');
 assert.equal(require('../scripts/automatic-publication').primaryAuthority(doc),'association_decision');
 assert.equal(extractPage(html,url).publishedAt,'');
});

test('OnsOranje fixtures enter the editorial route only when UEFA confirms the kickoff',()=>{
 const {confirmedPreviews}=require('../scripts/editorial-international');
 const checkedAt=Date.parse('2026-11-13T11:30:00Z');
 const oranje={html:'<div class="Matchevent-item"><a href="/toernooien/1">UEFA Nations League</a>'+
  '<a href="/teams/185184/programma/wedstrijd/123" class="Matchblock-wrapper" title="13 nov 2026: Nederland - Griekenland">'+
  '<span class="Matchblock-metadata--time">20:45</span></a><span class="location-label">Johan Cruijff ArenA</span>'};
 const options=JSON.stringify({match:{id:'456',status:'Upcoming',kickOffTime:{dateTime:'2026-11-13T19:45:00+00:00'}}}).replaceAll('"','&quot;');
 const uefa={html:'<div data-plugin="pk-match-unit" data-options="'+options+'"></div>'+
  '<a href="/uefanationsleague/match/456--netherlands-vs-greece/">UEFA</a>'};
 const [group]=confirmedPreviews(oranje,uefa,plain,checkedAt,7);
 assert.deepEqual(validateEvidence(group.internationalPreview,group,checkedAt),[]);
 assert.deepEqual(confirmedPreviews(oranje,{html:uefa.html.replace('19:45','18:45')},plain,checkedAt,7),[]);
 assert.deepEqual(confirmedPreviews(oranje,uefa,plain,Date.parse('2026-11-13T19:45:00Z'),7),[]);
});

test('a targeted Nations League preview reports a published fixture before requesting any AI work',async()=>{
 const {ORANJE,UEFA}=require('../scripts/editorial-international');
 const previewUrl='https://www.onsoranje.nl/teams/185184/programma/wedstrijd/334660';
 const kickoff='2026-11-16T19:45:00Z';
 const options=JSON.stringify({match:{id:'2047909',status:'Upcoming',kickOffTime:{dateTime:kickoff}}}).replaceAll('"','&quot;');
 const sources=new Map([
  [ORANJE,'<div class="Matchevent-item"><a href="/toernooien/4546">UEFA Nations League</a>'+
   '<a href="/teams/185184/programma/wedstrijd/334660" class="Matchblock-wrapper" title="16 nov 2026: Duitsland - Nederland">'+
   '<span class="Matchblock-metadata--time">20:45</span></a><span class="location-label">Olympiastadion</span>'],
  [UEFA,'<div data-plugin="pk-match-unit" data-options="'+options+'"></div>'+
   '<a href="/uefanationsleague/match/2047909--germany-vs-netherlands/">UEFA</a>']
 ]);
 const report=await run({secret:'test',githubToken:'test',now:Date.parse('2026-11-16T17:00:00Z'),
  focusSourceUrl:previewUrl,singlePublication:true,fetcher:async(url,request={})=>{
   assert.notEqual(request.method,'POST');
   if(url.endsWith('/articles?view=all'))return Response.json({articles:[
    {id:'existing-preview',articleKind:'preview',fixture:{id:'uefa-2047909'},sources:[],verifiedFacts:['Oranje speelt bij een gelijkspel om groepswinst.']}
   ]});
   if(url.includes('editorial-queue45.json'))return new Response(null,{status:404});
   if(sources.has(url))return new Response(sources.get(url));
   return new Response(null,{status:404});
  }});
 const duplicate=report.signals.find(item=>item.outcome==='duplicate_primary_source');
 assert.equal(duplicate?.articleId,'existing-preview');
 assert.equal(duplicate.url,previewUrl);
 assert.equal(report.counts.aiRequests,0);
 assert.equal(report.counts.publicationAttempts,0);
});

test('a calendar item cannot pass as a preview until official football context is available',()=>{
 const {enrichPreviewResults}=require('../scripts/editorial-international');
 const model=require('../editorial-desk-model');
 const scheduled='https://www.uefa.com/uefanationsleague/match/456--netherlands-vs-greece/';
 const historical='https://www.uefa.com/uefanationsleague/match/123--greece-vs-netherlands/';
 const group=[{url:'https://www.onsoranje.nl/teams/185184/programma/wedstrijd/123',text:''},{url:scheduled,text:''}];
 group.internationalPreview={teams:['Nederland','Griekenland'],facts:[
  {text:'Nederland - Griekenland staat op 2026-11-13 om 20:45 Nederlandse tijd op het programma.'},
  {text:'De wedstrijd wordt gespeeld in de Johan Cruijff ArenA.'},
  {text:'Het duel hoort bij groep A2 van de UEFA Nations League.'}
 ]};
 const payload=()=>({articleKind:'preview',verifiedFacts:group.internationalPreview.facts.map(f=>f.text),sources:group});
 assert.match(model.storyIssues(payload()).join(' '),/mist bevestigde sportieve context/);
 enrichPreviewResults(group,{html:
  '<h3><b>Netherlands (A2)</b></h3><p><a href="'+historical+'">Greece 2-2 Netherlands</a>'+
  '<br/><a href="'+scheduled+'">Netherlands vs Greece</a></p>'},plain);
 assert.deepEqual(model.storyIssues(payload()),[]);
 assert.deepEqual(model.previewWritingFacts(payload().verifiedFacts),[
  'Eerdere ontmoeting in de Nations League: Griekenland 2-2 Nederland.'
 ]);
 const facts=require('../editorial-facts');
 assert.equal(facts.hasOfficialPreviewResult(payload()),true);
 assert.equal(facts.hasOfficialPreviewResult({...payload(),sources:[group[1],group[1]]}),false);
 const draft={headline:'Oranje treft Griekenland opnieuw na gelijkspel',standfirst:'Nederland treft Griekenland op 13 november opnieuw in de Nations League.',body:[
  'De vorige ontmoeting tussen Griekenland en Nederland eindigde in 2-2.'
 ]};
 assert.deepEqual(model.draftIssues(draft,false,true),[]);
 assert.deepEqual(facts.audit({...payload(),draft}),[]);
 assert.match(facts.audit({...payload(),draft:{...draft,body:[draft.body[0].replace('2-2','1-1')]}}).join(' '),/wijkt af/);
 const filler={...draft,body:['Dit stadion is de officiële locatie voor deze ontmoeting.']};
 assert.match(model.storyIssues({...payload(),draft:filler}).join(' '),/opvultekst/);
});

test('the preview keeps verified qualification context and accepts Dutch football compounds',()=>{
 const {enrichPreviewStakes}=require('../scripts/editorial-international');
 const {evidenceIssues}=require('../editorial-facts');
 const group=[];
 group.internationalPreview={teams:['Duitsland','Nederland'],kickoff:Date.parse('2026-11-16T19:45:00Z'),facts:[]};
 const quote='Ook winst op Duitsland garandeert Oranje een plek bij de eerste twee, ongeacht het resultaat tegen Griekenland.';
 const doc={url:'https://www.onsoranje.nl/nieuws/nederlands-elftal-mannen/1/oranje',title:'Oranje in de Nations League',publishedAt:'2026-11-13T08:00:00Z',text:quote};
 enrichPreviewStakes(group,{...doc,publishedAt:'2026-11-17T08:00:00Z'});
 assert.equal(group.length,0);
 enrichPreviewStakes(group,doc);
 enrichPreviewStakes(group,doc);
 assert.deepEqual(group.internationalPreview.facts,[{text:quote,evidence:[{source:0,quote}]}]);
 assert.deepEqual(evidenceIssues({headline:'Oranje wacht een Nations League-wedstrijd'},['Oranje speelt in de Nations League.']),[]);
 assert.deepEqual(evidenceIssues({headline:'Bondscoach stopt bij de Verenigde Staten'},['The U.S. Men’s National Team head coach will depart.']),[]);
 assert.match(evidenceIssues({headline:'Bondscoach stopt bij de Verenigde Staten'},['Canada appoints a head coach.']).join(' '),/Verenigde Staten/);
});

test('UEFA results for the Germany preview attach the latest result to its official fixture',()=>{
 const {enrichPreviewResults}=require('../scripts/editorial-international');
 const uefa='https://www.uefa.com/uefanationsleague/match/';
 const previous=uefa+'123--netherlands-vs-germany/';
 const recent=uefa+'2047886--netherlands-vs-greece/';
 const scheduled=uefa+'2047909--germany-vs-netherlands/';
 const group=[{url:'https://www.onsoranje.nl/teams/185184/programma/wedstrijd/334660',text:''},{url:scheduled,text:''}];
 group.internationalPreview={fixture:{id:'uefa-2047909'},teams:['Duitsland','Nederland'],facts:[]};
 enrichPreviewResults(group,{html:'<h3><b>Netherlands (A2)</b></h3><p><b>24/09</b>: <a href="'+previous+'">Netherlands 1-1 Germany</a>'+
  '<br/><b>13/11</b>: <a href="'+recent+'">Netherlands 7-0 Greece</a><br/><a href="'+scheduled+'">Germany vs Netherlands</a></p>'},plain);
 assert.equal(group.at(-1).url,recent);
 assert.equal(group.internationalPreview.facts.at(-1).text,'De vorige groepswedstrijd op 13 november: Nederland 7-0 Griekenland.');
});

test('matchday evidence for the verified Germany fixture keeps stakes and form separate',()=>{
 const {enrichPreviewStakes}=require('../scripts/editorial-international');
 const group=[];
 group.internationalPreview={fixture:{id:'uefa-2047909'},teams:['Duitsland','Nederland'],kickoff:Date.parse('2026-11-16T19:45:00Z'),facts:[]};
 const doc={url:'https://www.onsoranje.nl/nieuws/nederlands-elftal-mannen/82837/matchday',title:'Oranje kan groepswinst veiligstellen',
  publishedAt:'2026-11-15T11:30:00Z',text:'Bij een gelijkspel of meer is het Nederlands elftal sowieso al zeker van de groepswinst. Bij de zevenklapper tegen Griekenland maakte hij er direct twee. Tijjani Reijnders zorgde voor zijn eerste hattrick .'};
 assert.equal(enrichPreviewStakes(group,doc),true);
 assert.deepEqual(group.internationalPreview.facts.map(fact=>fact.text),[
  'Bij een gelijkspel of meer is het Nederlands elftal sowieso al zeker van de groepswinst.',
  'Tijjani Reijnders maakte tegen Griekenland zijn eerste hattrick voor Oranje.'
 ]);
});

test('PSV and US Soccer match an international injury through the same named player',()=>{
 const {nationallyRelevant,partnerDocuments}=require('../scripts/automatic-publication');
 const psv={url:'https://www.psv.nl/media/artikel/dest',title:'PSV - Dest keert terug',
  text:plain('Sergi&ntilde;o Dest heeft het trainingskamp verlaten vanwege fysieke klachten.'),
  publishedAt:'2026-11-12T16:15:00Z'};
 const us={url:'https://www.ussoccer.com/stories/2026/11/usmnt/dest',title:'Sergiño Dest to depart training camp',
  text:'Defender Sergiño Dest will depart training camp and return to PSV.',publishedAt:'2026-11-12T15:54:25Z'};
 assert.equal(nationallyRelevant(psv),true);
 assert.deepEqual(partnerDocuments(psv,[us]),[us]);
 assert.deepEqual(partnerDocuments(psv,[{...us,text:us.text.replace('Sergiño','Other')}]),[]);
});

test('a club and federation training-camp announcement supplies only explicitly confirmed facts',()=>{
 const {confirmedTrainingCampDeparture}=require('../scripts/automatic-publication');
 const publishedAt='2026-11-12T16:15:00Z';
 const club={url:'https://www.psv.nl/media/artikel/nieuws-dest-uit-voorzorg-terug-naar-nederland',publishedAt,
  text:'Sergiño Dest heeft het trainingskamp van het Amerikaanse nationale team verlaten vanwege lichte fysieke klachten. Hij keert uit voorzorg terug naar Nederland. De verdediger kreeg tijdens het afgelopen duel met SC Cambuur last van deze klachten. Dest bereidt zich in Nederland verder voor op de komende wedstrijden van PSV.'};
 const federation={url:'https://www.ussoccer.com/stories/2026/11/usmnt/defender-sergino-dest-departs-november-training-camp',publishedAt,
  text:'USMNT defender Sergiño Dest will depart training camp tomorrow and return to his club, PSV Eindhoven. Dest entered camp with a minor injury and following medical evaluation will be kept out of the upcoming matches as a precaution. The roster now stands at 24 players in preparation for the series against Haiti.'};
 const docs=[club,federation];
 const candidate=confirmedTrainingCampDeparture(docs);
 assert.equal(candidate.facts.length,6);
 assert.deepEqual(validateEvidence(candidate,docs,Date.parse('2026-11-13T12:00:00Z')),[]);
 assert.equal(confirmedTrainingCampDeparture([club]),null);
 assert.equal(confirmedTrainingCampDeparture([club,{...federation,text:federation.text.replaceAll('Dest','Reynolds')}]),null);
});

test('official federation announcements use the same source authority at storage and discovery',()=>{
 const {articleUrl,officialSourceAuthority}=require('../scripts/editorial-discovery53');
 const {primaryAuthority,retryFederationStorageFailure}=require('../scripts/automatic-publication');
 const indexes=require('../automatic-editorial.json').newsIndexes;
 const doc={
  url:'https://www.ussoccer.com/stories/2026/11/usmnt/coach-departure',
  title:'National Team Head Coach to depart as announced',
  text:'U.S. Soccer announced that the head coach will depart.'
 };
 assert.equal(primaryAuthority(doc),'association_decision');
 assert.equal(officialSourceAuthority(articleUrl(doc.url,indexes)),primaryAuthority(doc));
 assert.equal(officialSourceAuthority(articleUrl('https://www.ussoccer.com/teams/usmnt',indexes)),'');
 assert.equal(officialSourceAuthority(articleUrl('https://www.ajax.nl/artikelen/coach',indexes)),'club_decision');
 assert.equal(primaryAuthority({...doc,title:'Head Coach appears in a press conference'}),'');
 const {EditorialQueue}=require('../editorial-production45');
 const queue=new EditorialQueue();
 const job=queue.enqueue([doc],now);
 queue.fail(job,Error('/editorial-drafts: HTTP 400 De opgegeven primaire bron is niet bevoegd voor deze publicatieroute.'),now,{stage:'storage'});
 assert.equal(retryFederationStorageFailure(job,doc,now),true);
 assert.equal(queue.due(job,now),true);
 assert.equal(job.failureCategory,undefined);
 assert.equal(retryFederationStorageFailure(job,doc,now),false);
});

function isolatedInternationalImage115(t,id){
 const lib=require('../image-library49');
 const raw=require('../image-library49.json').assets.find(x=>x.id===id);
 assert.equal(require('../premium-match-images72').accepted(raw),false);
 const synthetic={...raw,id:'synthetic-'+id,manualReview115:undefined,brandingAudit115:require('../test-support/branding-fixture115')(raw.sha256)};
 const actual=lib.catalog();t.mock.method(lib,'catalog',()=>[...actual,synthetic]);
 return synthetic;
}

test('verified match detail resolves the existing Berlin illustration from the abbreviated calendar venue',async t=>{
 require('../test-support/catalogue-before116')(t);
 const {enrichPreview}=require('../scripts/editorial-international');
 const {uploadCover}=require('../scripts/automatic-publication');
 const url='https://www.onsoranje.nl/teams/185184/programma/wedstrijd/334660';
 const fixture={id:'uefa-2047909',homeTeam:'Duitsland',awayTeam:'Nederland',
  date:'2026-11-16T19:45:00.000Z',venueName:'Olympiastadion'};
 const group=[{url,text:''}];
 group.internationalPreview={fixture,teams:['Duitsland','Nederland'],kickoff:Date.parse(fixture.date),facts:[]};
 const detail={url,html:'<div class="MatchDetail"><div class="MatchDetail-teamName"><span>Duitsland</span></div>'+
  '<div class="MatchDetail-teamName"><span>Nederland</span></div><div class="MatchDetail-separatorLineText">20:45</div>'+
  '<div class="Template-aside"><div class="AsideLocation-content"><div class="AsideLocation-contentTitle">Olympiastadion</div>'+
  '<div><span>Stad</span><span>Berlin, Duitsland</span></div></div></div>'};
 enrichPreview(group,{...detail,html:detail.html.replace('20:45','21:00')},plain);
 assert.equal(fixture.venueName,'Olympiastadion');
 enrichPreview(group,detail,plain);
 assert.equal(fixture.venueName,'Olympiastadion, Berlin, Duitsland');
 const payload={fixture,articleKind:'preview',category:'Nations League',draft:{headline:'Oranje speelt om groepswinst in Berlijn'}};
 await assert.rejects(uploadCover(payload),/Geen passend goedgekeurd/);
 isolatedInternationalImage115(t,'veldio97c-duitsland-nederland-preview');
 const cover=await uploadCover(payload);
 assert.match(cover.imageUrl,/duitsland-nederland-preview\.webp$/);
 assert.equal(cover.imageReview.stadiumOccupancy,'empty');
});

test('verified international preview keeps its fixture artwork across draft storage and feed rendering',async t=>{
 require('../test-support/catalogue-before116')(t);
 const {cleanPayload,fingerprint}=require('../editorial-drafts');
 const {resolve}=require('../image-rotation65');
 const {uploadCover}=require('../scripts/automatic-publication');
 const fixture={id:'uefa-2047886',homeTeam:'Nederland',awayTeam:'Griekenland',
  date:'2026-11-13T19:45:00.000Z',venueName:'Johan Cruijff ArenA'};
 const payload={fixture,articleKind:'preview',category:'Nations League',
  draft:{headline:'Nederland ontvangt Griekenland in Amsterdam'}};
 await assert.rejects(uploadCover(payload),/Geen passend goedgekeurd/);
 isolatedInternationalImage115(t,'veldio97c-nederland-griekenland-preview');
 const cover=await uploadCover(payload);
 assert.match(cover.imageUrl,/nederland-griekenland-preview\.webp$/);
 assert.equal(cover.imageReview.stadiumOccupancy,'empty');
 const stored=cleanPayload({...payload,...cover});
 assert.deepEqual(stored.fixture,fixture);
 assert.equal(fingerprint(stored),fingerprint({...payload,...cover}));
 assert.equal(resolve({...stored,...stored.draft}).article.imageUrl,cover.imageUrl);
 for(const change of [{id:'uefa-1234567'},{venueName:'Een ander stadion'},{homeTeam:'Griekenland'}])
  assert.equal(resolve({...payload,fixture:{...fixture,...change}}).article,null);
 assert.equal(resolve({...payload,articleKind:'match_report'}).article,null);
});

test('short verified Germany venue names retain the approved international preview image',t=>{
 require('../test-support/catalogue-before116')(t);
 const {resolve}=require('../image-rotation65');
 const fixture={id:'uefa-2047909',homeTeam:'Duitsland',awayTeam:'Nederland',date:'2026-11-16T19:45:00.000Z'};
 const synthetic=isolatedInternationalImage115(t,'veldio97c-duitsland-nederland-preview');
 for(const venueName of ['Olympiastadion','Olympiastadion, Berlin','Olympiastadion, Berlin, Duitsland']){
  const {assignment,article}=resolve({articleKind:'preview',category:'Nations League',fixture:{...fixture,venueName}});
  assert.equal(assignment.state,'approved',venueName);
  assert.equal(article.imageAssetId,synthetic.id,venueName);
  assert.equal(article.imageReview.stadiumOccupancy,'empty');
  assert.equal(article.imageReview.visualQualityScore>=8.5,true);
 }
 for(const invalid of [
  {articleKind:'preview',category:'Nations League',fixture:{...fixture,venueName:'Westfalenstadion'}},
  {articleKind:'preview',category:'Nations League',fixture:{...fixture,awayTeam:'België',venueName:'Olympiastadion'}},
  {articleKind:'report',category:'Nations League',fixture:{...fixture,venueName:'Olympiastadion'}}
 ]){
  assert.equal(resolve(invalid).article,null,'An unapproved venue, opponent or report must not reuse the preview image.');
 }
});


test('98O reopens only the exact verified UEFA writer false rejection once for a fresh full review',()=>{
 const crypto=require('node:crypto');
 const {reopenUefaStatusAttributionV98O}=require('../scripts/automatic-publication');
 const url='https://www.uefa.com/uefanationsleague/news/02ab-22096ba64f4d-f179d6d05013-1000--nations-league-quarter-finals-who-is-through-who-can-joi/';
 const doc={url,title:'Nations League quarter-finals: Who is through?',
  publishedAt:'2026-11-16T08:00:00Z',
  text:'UEFA confirmed France in the quarter-finals of the competition. Belgium have secured their place in the quarter-finals. England has qualified for the quarter-finals of the competition. Spain have secured their place in the quarter-finals.'};
 const now=Date.parse('2026-11-16T20:30:00Z');
 const reason='Concept na herstel nog niet geschikt: Schrijf in minstens één inhoudelijke alinea de aanvullende feiten expliciet toe aan de officiële bekendmaking van UEFA.';
 const hash=crypto.createHash('sha256').update(reason).digest('hex');
 const initial=()=>({status:'review',failureStage:'generation',failureCategory:'generator_failure',
  errorHash:hash,urls:[url],attempts:2,checkpoint:{rejectedDraft:true}});
 const job=initial();
 assert.equal(reopenUefaStatusAttributionV98O(job,doc,now),true);
 assert.equal(job.status,'pending');
 assert.equal(job.attempts,0);
 assert.equal(job.checkpoint,undefined);
 assert.equal(job.uefaAttributionRecoveryV98O,true);
 assert.equal(reopenUefaStatusAttributionV98O(job,doc,now),false);
 assert.equal(reopenUefaStatusAttributionV98O({...initial(),failureCategory:'journalistic_rejection'},doc,now),false);
 assert.equal(reopenUefaStatusAttributionV98O({...initial(),errorHash:'different'},doc,now),false);
 assert.equal(reopenUefaStatusAttributionV98O(initial(),{...doc,url:'https://example.com/news'},now),false);
 assert.equal(reopenUefaStatusAttributionV98O(initial(),doc,now+73*3600000),false);
});


test('98P Nations League review uses separate factual paragraphs instead of federation personnel speculation',async()=>{
 const {reviseDraft,reopenUefaNarrativeV98P}=require('../scripts/automatic-publication');
 const crypto=require('node:crypto');
 const url='https://www.uefa.com/uefanationsleague/news/02ab-22096ba64f4d-f179d6d05013-1000--nations-league-quarter-finals-who-is-through-who-can-joi/';
 const doc={url,title:'Nations League quarter-finals: Who is through?',publishedAt:'2026-11-16T08:00:00Z',
  text:'UEFA confirmed France in the quarter-finals of the competition. Belgium have secured their place in the quarter-finals. England has qualified for the quarter-finals of the competition. Spain have secured their place in the quarter-finals.'};
 const reason='Kwaliteitscontrole na 2 herschrijvingen: Intro en alinea’s herhalen te veel dezelfde inhoud. Gebruik per alinea andere aangeleverde feiten.';
 const job={status:'review',failureStage:'quality',failureCategory:'journalistic_rejection',
  errorHash:crypto.createHash('sha256').update(reason).digest('hex'),urls:[url],attempts:3,checkpoint:{invalid:true}};
 const now=Date.parse('2026-11-16T20:30:00Z');
 assert.equal(reopenUefaNarrativeV98P(job,doc,now),true);
 assert.equal(job.status,'pending');
 assert.equal(job.checkpoint,undefined);
 assert.equal(reopenUefaNarrativeV98P(job,doc,now),false);
 const packet={articleKind:'announcement',verifiedFacts:[
  'UEFA confirmed France and Belgium in group A1.',
  'France finished first with 13 points.',
  'Belgium finished second with 12 points.',
  'England qualified from group A3.',
  'Germany versus Netherlands remains on the schedule.'
 ],draft:{headline:'Voorlopige kop',standfirst:'Voorlopige intro',body:['a','b','c']}};
 let called=false;
 const result=await reviseDraft(packet,
  {kind:'announcement',primaryAuthority:'association_decision',category:'Nations League',topic:doc.title},
  [doc],'Score onder minimum',{router:{complete:async(messages,opts)=>{
   called=true;
   assert.equal(opts.task,'revision');
   const instruction=messages[0].content;
   assert.match(instruction,/PRECIES drie bodyalinea/);
   assert.match(instruction,/Verzin geen UEFA-vervolgstappen/);
   assert.match(instruction,/geen trainers-/i);
   return {skip:true};
  }}});
 assert.equal(called,true);
 assert.equal(result,null);
});


test('98Q official UEFA League A tables provide distinct literal context without loosening evidence checks',()=>{
 const {confirmedUefaQualification}=require('../scripts/automatic-publication');
 const url='https://www.uefa.com/uefanationsleague/news/02ab-22096ba64f4d-f179d6d05013-1000--nations-league-quarter-finals-who-is-through-who-can-joi/';
 const text=[
  'Group A1 France (13pts), Belgium (12), Italy (10), Türkiye (0)',
  'France are confirmed in first place and have qualified for the quarter-finals.',
  'Belgium are confirmed in second place and have qualified for the quarter-finals.',
  'Italy are confirmed in third place.',
  'Group A2 Netherlands (11pts), Greece (8), Germany (8), Serbia (0)',
  'Group A3 England (15pts), Spain (15), Croatia (6), Czechia (0)',
  'England are confirmed in first place and have qualified for the quarter-finals.',
  'Spain are confirmed in second place and have qualified for the quarter-finals.',
  'Group A4 Portugal (12pts), Denmark (9), Norway (6), Wales (3)',
  'Portugal are confirmed in the quarter-finals.'
 ].join(' ');
 const doc={url,title:'Nations League quarter-finals: Who is through? State of play',text};
 const result=confirmedUefaQualification(doc);
 assert.ok(result);
 assert.ok(result.facts.length>=8&&result.facts.length<=10);
 for(const group of ['A1','A2','A3','A4'])
  assert.ok(result.facts.some(f=>f.text.startsWith('Group '+group+' ')),group+' should have a distinct standing');
 for(const fact of result.facts)assert.ok(text.includes(fact.evidence[0].quote),'Every fact remains an exact first-party quote');
 assert.equal(confirmedUefaQualification({...doc,url:'https://example.com/uefanationsleague/news/fake'}),null);
 const noTables=confirmedUefaQualification({...doc,text:text.replace(/Group A[1-4] [^.!?]*(?=[A-Z][a-z]+ are confirmed)/g,'')});
 assert.ok(noTables===null||noTables.facts.every(f=>!f.text.startsWith('Group A')));
});


test('98R checks exact approved fixture art before spending AI requests',()=>{
 const {preflightArtwork}=require('../scripts/automatic-publication');
 const fixture={id:'uefa-2047909',date:'2026-11-16T19:45:00Z',homeTeam:'Duitsland',awayTeam:'Nederland'};
 const group=Object.assign([{url:'https://www.onsoranje.nl/teams/185184/programma/wedstrijd/334660'}],{internationalPreview:{fixture}});
 let observed;
 const art=preflightArtwork(group,{kind:'preview',category:'Nations League'},'Duitsland - Nederland',payload=>{
  observed=payload;return {article:null,assignment:{reason:'no cleared correct preview'}};
 });
 assert.deepEqual(art,{checked:true,approved:false,reason:'no cleared correct preview'});
 assert.equal(observed.articleKind,'preview');
 assert.equal(observed.fixture.id,fixture.id);
 assert.equal(observed.draft.headline,'Duitsland - Nederland');
 const match=Object.assign([{url:'https://www.sportmonks.com/football-api/'}],{
  matchRecord:{articleKind:'match_report',matchId:'sm-19715860',category:'Eredivisie',match:{homeTeam:'Ajax',awayTeam:'PSV'}}
 });
 const checked=preflightArtwork(match,{kind:'match_report'},'Ajax - PSV',payload=>{
  assert.equal(payload.matchId,'sm-19715860');
  assert.equal(payload.imageCategory,'report');
  return {article:{imageUrl:'https://example.com/approved.webp',imageReview:{stadiumOccupancy:'full'}},assignment:{reason:'ordered-fixture'}};
 });
 assert.equal(checked.approved,true);
 let called=false;
 assert.equal(preflightArtwork([{url:'https://ajax.nl/a'}],{kind:'announcement'},'Ajax bericht',()=>{
  called=true;throw Error('never call');
 }).checked,false);
 assert.equal(called,false);
});
test('98R artwork deferral preserves independent review gates and retry budget',()=>{
 const {deferArtwork}=require('../scripts/automatic-publication');
 const now=Date.parse('2026-11-16T20:00:00Z');
 const job={status:'pending',attempts:1,checkpoint:{encrypted:'verified draft'},nextAttemptAt:now};
 deferArtwork(job,now);
 assert.equal(job.status,'retry');
 assert.equal(job.attempts,1);
 assert.equal(job.nextAttemptAt,now+6*3600000);
 assert.equal(job.failureCategory,'missing_approved_artwork');
 assert.deepEqual(job.checkpoint,{encrypted:'verified draft'});
 assert.equal(require('../editorial-production45').EditorialQueue.prototype.due.call({},
  job,now+6*3600000),true);
});


test('98S publication chooses independently verified recent Sportmonks fixtures without season completeness',async()=>{
 const {editorialMatchSnapshot,selectPublicationFixtures}=require('../scripts/automatic-publication');
 const now=Date.parse('2026-11-16T20:00:00Z');
 const fixture={id:'sm-98765',competition:'eredivisie',date:new Date(now-3600000).toISOString(),
  status:'FT',resultSource:'Sportmonks Football API',goals:{home:2,away:1},
  home:{id:'sm-1',name:'Ajax'},away:{id:'sm-2',name:'PSV'}};
 const calls=[],signals=[];
 const api=async path=>{
  calls.push(path);
  if(path==='/editorial-sportmonks-recent?competition=eredivisie')
   return {status:'available',coverage:'verified_recent_finals_only',fixtures:[fixture],standings:[]};
  throw Error('Full season should not be requested for verified recent matches');
 };
 const snapshot=await editorialMatchSnapshot('eredivisie','/integrations/football?competition=eredivisie',api,now,signals);
 assert.equal(snapshot.fixtures.length,1);
 assert.equal(selectPublicationFixtures(snapshot.fixtures,now).length,1);
 assert.deepEqual(calls,['/editorial-sportmonks-recent?competition=eredivisie']);
 assert.equal(signals[0].outcome,'verified_recent_sportmonks');
});
test('98S recent Sportmonks errors and inconsistent fixtures retain existing safe fallback',async()=>{
 const {editorialMatchSnapshot}=require('../scripts/automatic-publication');
 const now=Date.parse('2026-11-16T20:00:00Z');
 for(const recent of [
  {status:'empty_recent_window',coverage:'verified_recent_finals_only',fixtures:[]},
  {status:'available',coverage:'verified_recent_finals_only',
   fixtures:[{id:'sm-5',competition:'kkd',status:'FT',resultSource:'Sportmonks Football API'}]},
  new Error('unavailable')
 ]){
  const calls=[],signals=[];
  const api=async path=>{
   calls.push(path);
   if(path.startsWith('/editorial-sportmonks-recent')){
    if(recent instanceof Error)throw recent;
    return recent;
   }
   return {status:'cached',fixtures:[]};
  };
  const result=await editorialMatchSnapshot('eredivisie','/integrations/football?competition=eredivisie',api,now,signals);
  assert.equal(result.status,'cached');
  assert.deepEqual(calls,[
   '/editorial-sportmonks-recent?competition=eredivisie',
   '/integrations/football?competition=eredivisie'
  ]);
  assert.equal(signals.length,1);
 }
 // European UEFA/club fixtures continue on the independent verified route.
 let requested;
 await editorialMatchSnapshot('championsleague','/editorial-champions-league',async path=>{
  requested=path;return {status:'available',fixtures:[]};
 },now,[]);
 assert.equal(requested,'/editorial-champions-league');
});


test('98T UEFA homepage discovers up to twelve exact official mens Nations League stories',()=>{
 const {discoverLinks}=require('../scripts/automatic-publication');
 const uefa={url:'https://www.uefa.com/uefanationsleague/',articlePath:'^/uefanationsleague/news/02[a-z0-9-]+/?$'};
 const html=Array.from({length:16},(_,i)=>'<a href="/uefanationsleague/news/02a'+i.toString(36)+'-status-'+i+'/">Club</a>').join('')+
  '<a href="https://unofficial.example/uefanationsleague/news/02a-unsafe/">Outside</a>';
 const links=discoverLinks(html,uefa);
 assert.equal(links.length,12);
 assert.ok(links.every(x=>x.startsWith('https://www.uefa.com/uefanationsleague/news/')));
 const ajax={url:'https://www.ajax.nl/',articlePath:'^/artikelen/[^/]+/?$'};
 assert.equal(discoverLinks(Array.from({length:14},(_,i)=>'<a href="/artikelen/test-'+i+'">Ajax</a>').join(''),ajax).length,6);
});
test('98T verified first-party UEFA League A reports can be considered without enabling womens or third-party content',()=>{
 const {nationallyRelevant}=require('../scripts/automatic-publication');
 const base={url:'https://www.uefa.com/uefanationsleague/news/02ab-league-a-matchday/',
  title:'Nations League League A matchday: what each team needs',
  text:'The UEFA Nations League League A quarter-finals have confirmed places. Four League A groups and their confirmed qualification status are explained in the official briefing.'};
 assert.equal(nationallyRelevant(base),true);
 assert.equal(nationallyRelevant({...base,title:'Women Nations League League A matchday'}),false);
 assert.equal(nationallyRelevant({...base,url:'https://unofficial.example/uefanationsleague/news/02ab-league-a-matchday/'}),false);
});
test('98T official UEFA first-party context appears only as literal audited fact',()=>{
 const {confirmedUefaQualification}=require('../scripts/automatic-publication');
 const intro='UEFA Nations League 2026/27 League A qualification status for quarter-finals is presented in this official overview.';
 const text=[
  intro,
  'Group A1 France (13pts), Belgium (12), Italy (10), Türkiye (0)',
  'France are confirmed in first place and have qualified for the quarter-finals.',
  'Belgium are confirmed in second place and have qualified for the quarter-finals.',
  'Group A2 Netherlands (11pts), Greece (8), Germany (8), Serbia (0)',
  'Netherlands are confirmed in first place and have qualified for the quarter-finals.',
  'Group A3 England (15pts), Spain (15), Croatia (6), Czechia (0)',
  'England are confirmed in first place and have qualified for the quarter-finals.',
  'Spain are confirmed in second place and have qualified for the quarter-finals.',
  'Group A4 Portugal (12pts), Denmark (9), Norway (6), Wales (3)',
  'Portugal are confirmed in first place and have qualified for the quarter-finals.'
 ].join(' ');
 const doc={url:'https://www.uefa.com/uefanationsleague/news/02ab-22096ba64f4d-f179d6d05013-1000--nations-league-quarter-finals-who-is-through/',
  title:'Nations League quarter-finals: Who is through? State of play',text};
 const packet=confirmedUefaQualification(doc);
 assert.ok(packet);
 assert.ok(packet.facts.some(f=>f.text===intro));
 assert.ok(packet.facts.length<=10);
 assert.ok(['A1','A2','A3','A4'].every(group=>packet.facts.some(f=>f.text.startsWith('Group '+group))));
 for(const fact of packet.facts)assert.ok(text.includes(fact.evidence[0].quote));
});

/* Synthetic bulletin on an allowlisted URL. No HTTP requests or live source text. */
function inventedBulletin(){
 const contract='Het contract van Linde Vaar loopt tot 30 juni 2028.';
 const other='Het contract van Ivo Meren loopt tot 30 juni 2030.';
 const score='FC Nevel won met 3-1 van SV Vennen.';
 const count='Linde Vaar speelde 18 wedstrijden voor FC Nevel.';
 const date='De presentatie van Linde Vaar vindt plaats op 4 juli 2026.';
 const sentences=[other,contract,score,count,date];
 const doc={url:'https://www.ajax.nl/artikelen/fictieve-test',title:'Fictief contract verlengd',
  publishedAt:new Date(now-3600000).toISOString(),text:sentences.join(' ')};
 const verify=(claim,quote=contract,docs=[doc])=>validateEvidence({kind:'announcement',
  primaryAuthority:'club_decision',sharedEventEvidence:[],facts:[{text:claim,evidence:[{source:0,quote}]}]},docs,now);
 return {contract,other,score,count,date,sentences,doc,verify};
}

test('99C-1 binds a contract expiry to its own player, polarity and cited sentence',()=>{
 const {contract,other,doc,verify}=inventedBulletin();
 for(const quote of [contract,doc.text]){
  assert.deepEqual(verify(contract,quote),[]);
  for(const claim of [contract.replace('2028','2030'),contract.replace('Linde Vaar','Ivo Meren'),
   contract.replace('loopt tot','loopt niet tot'),contract.replace('tot','vanaf')]){
   assert.ok(verify(claim,quote).some(issue=>issue.includes('claim_evidence_mismatch')),claim);
  }
 }
 assert.ok(verify(other,contract).some(issue=>issue.includes('claim_evidence_mismatch')));
 assert.deepEqual(verify(contract.replace('30 juni 2028','2028-06-30')),[]);
 assert.deepEqual(verify(contract.replace('30 juni 2028','30-06-2028')),[]);
 assert.ok(verify(contract.replace('30 juni','29 juni')).length);
});

test('99C-1 verifies results, counts and calendar dates separately within the same bulletin',()=>{
 const {score,count,date,sentences,doc,verify}=inventedBulletin();
 const packet={kind:'announcement',primaryAuthority:'club_decision',sharedEventEvidence:[],
  facts:sentences.map(text=>({text,evidence:[{source:0,quote:text}]}))};
 assert.deepEqual(validateEvidence(packet,[doc],now),[]);
 for(const [claim,quote] of [[score.replace('3-1','1-3'),score],[score.replace('won','verloor'),score],
  [score.replace('FC Nevel','SV Vennen'),score],[count.replace('18','81'),count],
  [count.replace('wedstrijden','doelpunten'),count],[date.replace('4 juli','5 juli'),date],
  [date.replace('vindt plaats','is afgelast'),date]]){
  assert.ok(verify(claim,quote).some(issue=>issue.includes('claim_evidence_mismatch')),claim);
 }
 packet.facts[0].evidence.push({source:0,quote:count});
 assert.ok(validateEvidence(packet,[doc],now).some(issue=>issue.includes('claim_evidence_mismatch')));
});

test('99C-1 denies clipped values, conditional evidence and restricted source use',()=>{
 const {contract,doc,verify}=inventedBulletin();
 const partial=contract.slice(0,-1);
 for(const text of [partial+'9.',partial+'?',partial+', mits de optie wordt gelicht.',
  'De club ontkent dat '+partial+'.','Het gerucht luidt: '+partial+'.']){
  assert.ok(verify(partial,partial,[{...doc,text}]).includes('claim_evidence_mismatch'),text);
 }
 assert.ok(verify(contract,contract,[{...doc,sourcePolicy:{status:'link_only'}}]).includes('claim_evidence_mismatch'));
 assert.deepEqual(verify(contract.replace('loopt tot','eindigt op')),[]);
});

test('99C-1 a fresh unrelated story cannot refresh the cited announcement',()=>{
 const {sentences,doc}=inventedBulletin();
 const second={...doc,url:'https://www.az.nl/inside-az/nieuws/fictieve-test',publishedAt:'2020-01-01'};
 const packet={kind:'announcement',facts:sentences.map((text,i)=>({text,evidence:[{source:i===1?1:0,quote:text}]})),
  sharedEventEvidence:[0,1].map(source=>({source,quote:sentences[0]}))};
 assert.deepEqual(validateEvidence(packet,[doc,{...second,publishedAt:doc.publishedAt}],now),[]);
 assert.ok(validateEvidence(packet,[doc,second],now).includes('claim_evidence_mismatch'));
});

test('99C-1 bounded extraction retries the mismatched claim before fuzzy alignment',async()=>{
 const {contract,other,doc}=inventedBulletin();
 const wrong=contract.replace('2028','2030');
 const {extractCandidate}=require('../scripts/automatic-publication');
 for(const repair of [true,false]){
  let calls=0;
  const task=extractCandidate([{...doc,text:contract+' '+other}],{router:{complete:async messages=>{
   if(calls++)assert.match(messages.at(-1).content,/claim_evidence_mismatch/);
   return {kind:'announcement',facts:[{text:calls===2&&repair?contract:wrong,evidence:[{source:0,fragment:0}]}]};
  }}},now);
  if(repair)assert.equal((await task).facts[0].text,contract);
  else await assert.rejects(task,/claim_evidence_mismatch/);
  assert.equal(calls,2);
 }
});


test('99C-4: fresh first-party copy with five or six different proved details may use compact shape',()=>{
 const M=require('../editorial-desk-model');
 const article={articleKind:'announcement',primaryAuthority:'club_decision',
  sources:[{url:'https://www.fcgroningen.nl/nieuws/club-besluit/'}],
  verifiedFacts:[
   'De club bevestigt een verandering in de selectie.',
   'Het besluit heeft betrekking op twee spelers.',
   'De eerstvolgende training is op donderdag.',
   'De clubleiding verklaart de achtergrond van het besluit.',
   'Eén speler keert later terug naar de groep.'
  ]};
 assert.equal(M.briefEligible(article),true);
 assert.equal(M.briefEligible({...article,verifiedFacts:[...article.verifiedFacts,'De club meldt een volgende stap.']}),true);
 assert.equal(M.briefEligible({...article,verifiedFacts:[...article.verifiedFacts,'Extra stap.','Nog een stap.']}),false);
 assert.equal(M.briefEligible({...article,verifiedFacts:[...article.verifiedFacts,'De hoofdtrainer wijzigt de staf.']}),false);
 assert.equal(M.briefEligible({...article,sources:[...article.sources,{url:'https://www.psv.nl/media/artikel/bericht'}]}),false);
 assert.equal(M.briefEligible({...article,primaryAuthority:null}),false);
 assert.equal(M.briefEligible({...article,transferStatus:'rumour'}),false);
 assert.equal(M.briefEligible({...article,articleKind:'match_report'}),false);
});

test('99C-4: one fresh official rejection gets a full new review but unverifiable and stale jobs remain blocked',()=>{
 const {reopenFreshPrimaryStoryAfterFormat99C4}=require('../scripts/automatic-publication');
 const now=Date.parse('2026-11-19T16:30:00Z');
 const doc={url:'https://www.uefa.com/uefanationsleague/news/02ab-22096ba64f4d-f179d6d05013-1000--nations-league-quarter-finals-last-eight-confirmed/',
  title:'Nations League quarter-finals: Last eight confirmed',
  text:'Nations League quarter finals qualification confirmed by UEFA.',
  publishedAt:'2026-11-19T10:00:00Z'};
 const make=()=>({urls:[doc.url],status:'review',attempts:3,checkpoint:'rejected-copy',
  failureStage:'quality',failureCategory:'journalistic_rejection',reason:'editorial_review_required'});
 const j=make();
 assert.equal(reopenFreshPrimaryStoryAfterFormat99C4(j,doc,now),true);
 assert.equal(j.status,'pending');assert.equal(j.attempts,0);
 assert.equal(j.checkpoint,undefined);assert.equal(j.nextAttemptAt,now);
 j.status='review';
 assert.equal(reopenFreshPrimaryStoryAfterFormat99C4(j,doc,now),false);
 for(const changes of [
  {failureStage:'verification'},
  {failureStage:'publication'},
  {failureCategory:'temporary_source_failure'},
  {reason:'claim_evidence_mismatch'},
  {urls:['https://www.psv.nl/media/artikel/anders']},
  {status:'published'}
 ]){
  const blocked={...make(),...changes};
  assert.equal(reopenFreshPrimaryStoryAfterFormat99C4(blocked,doc,now),false);
 }
 assert.equal(reopenFreshPrimaryStoryAfterFormat99C4(make(),{...doc,publishedAt:'2026-11-12T10:00:00Z'},now),false);
 assert.equal(reopenFreshPrimaryStoryAfterFormat99C4(make(),{...doc,url:'https://example.com/uefa-story'},now),false);
});


test('99C-4: official UEFA promotion with a literal group table may become a short contextual story',()=>{
 const M=require('../editorial-desk-model');
 const source='https://www.uefa.com/uefanationsleague/news/02ab-2209792f2fda-6a523d4500bb-1000--2026-27-nations-league-quarter-final-qualification-promotion/';
 const facts=[
  'Group B1 Iceland (15pts), Norway (12), Ireland (8), Latvia (2)',
  'Iceland are confirmed in first place and will be promoted to League A.',
  'Norway are confirmed in second place and will enter the play-offs.',
  'Ireland are confirmed in third place and will remain in League B.',
  'Latvia are confirmed in fourth place and will be relegated to League C.'
 ];
 const p={articleKind:'announcement',primaryAuthority:'association_decision',category:'Nations League',
  verifiedFacts:facts,sources:[{url:source}]};
 assert.equal(M.briefEligible(p),true);
 assert.equal(M.briefEligible({...p,verifiedFacts:['No verified group table was published.',...facts.slice(1)]}),false);
 assert.equal(M.briefEligible({...p,verifiedFacts:facts.map(f=>f.replace('Iceland are confirmed in first place and will be promoted','Iceland might be promoted'))}),false);
 assert.equal(M.briefEligible({...p,sources:[{url:'https://www.ajax.nl/artikelen/uefa-bespreking'}]}),false);
});


test('99C-5: second reviewer sees independently literal source citations for status and points',()=>{
 const {independentReviewEvidenceLedger}=require('../scripts/automatic-publication');
 const table='Group A2 Germany (11pts), Netherlands (11), Greece (11), Elsewhere (0)';
 const decision='Germany are confirmed in first place and have qualified for the quarter-finals.';
 const docs=[{url:'https://www.uefa.com/uefanationsleague/news/02ab-synthetic-status/',text:table+'. '+decision}];
 const candidate={facts:[
  {text:table,evidence:[{source:0,quote:table}]},
  {text:decision,evidence:[{source:0,quote:decision}]},
  {text:'Germany won a match 4-0.',evidence:[{source:0,quote:'Germany won a match 4-0.'}]}
 ]};
 const ledger=independentReviewEvidenceLedger(candidate,docs);
 assert.deepEqual(ledger.map(entry=>entry.id),['F1','F2']);
 assert.equal(ledger[0].citations[0].quote,table);
 assert.equal(ledger[1].citations[0].sourceIndex,0);
 assert.ok(!JSON.stringify(ledger).includes('4-0'));
 assert.deepEqual(independentReviewEvidenceLedger({facts:[]},docs),[]);
});


test('99C-5: exact false UEFA Nations name rejection is retried once with fresh proof',()=>{
 const {reopenUefaCompetitionTitle99C5}=require('../scripts/automatic-publication');
 const crypto=require('node:crypto');
 const msg='Concept na herstel nog niet geschikt: Controleer namen die niet in de aangeleverde feiten staan: UEFA Nations.';
 const at=Date.parse('2026-11-19T18:00:00Z');
 const doc={url:'https://www.uefa.com/uefanationsleague/news/02ab-2209792f2fda-6a523d4500bb-1000--2026-27-nations-league-quarter-final-qualification-promotion/',
  title:'2026/27 Nations League: Quarter-final qualification, promotion, play-offs and relegation',
  text:'UEFA Nations League promotion and qualification decisions.',
  publishedAt:'2026-11-19T10:00:00Z'};
 const make=()=>({status:'review',urls:[doc.url],attempts:2,checkpoint:'old',
   failureStage:'generation',failureCategory:'generator_failure',reason:'generation_error',
   errorHash:crypto.createHash('sha256').update(msg).digest('hex')});
 const j=make();
 assert.equal(reopenUefaCompetitionTitle99C5(j,doc,at),true);
 assert.equal(j.status,'pending');assert.equal(j.attempts,0);
 assert.equal(j.checkpoint,undefined);
 j.status='review';
 assert.equal(reopenUefaCompetitionTitle99C5(j,doc,at),false);
 for(const x of [{failureStage:'quality'}, {reason:'insufficient_verified_facts'},
  {errorHash:'other'}, {urls:['https://www.uefa.com/uefanationsleague/news/other/']},
  {status:'published'}]){
  assert.equal(reopenUefaCompetitionTitle99C5({...make(),...x},doc,at),false);
 }
 assert.equal(reopenUefaCompetitionTitle99C5(make(),{...doc,publishedAt:'2026-10-01T12:00:00Z'},at),false);
 assert.equal(reopenUefaCompetitionTitle99C5(make(),{...doc,url:'https://www.ajax.nl/artikelen/uefa-status/'},at),false);
});

test('106A only fresh, rich verified match reports can be drafted before artwork',()=>{
 const {shouldDraftVerifiedMatchBeforeArtwork,matchArtworkPreflight105A}=require('../scripts/automatic-publication');
 const time=Date.parse('2026-11-22T12:00:00Z');
 const record={matchId:'sm-19714591',articleKind:'match_report',
  verifiedFacts:['Eindstand','Ruststand','Doelpunt 1','Doelpunt 2','Doelpunt 3','Wedstrijdcontext'],
  match:{playedAt:'2026-11-21T20:00:00Z',homeTeam:'FC Groningen',awayTeam:'SC Heerenveen'}};
 const group={matchRecord:record,0:{title:'FC Groningen tegen SC Heerenveen'}};
 assert.equal(shouldDraftVerifiedMatchBeforeArtwork(group,time),true);
 const art=matchArtworkPreflight105A(group,()=>({checked:true,approved:false,reason:'Geen passend goedgekeurd artikelbeeld'}));
 assert.equal(art.blocked,true,'schrijfbevoegdheid is geen beeldvrijgave');
 assert.equal(shouldDraftVerifiedMatchBeforeArtwork({...group,matchRecord:{...record,verifiedFacts:record.verifiedFacts.slice(0,3)}},time),false);
 assert.equal(shouldDraftVerifiedMatchBeforeArtwork({...group,matchRecord:{...record,articleKind:'score_update'}},time),false);
 assert.equal(shouldDraftVerifiedMatchBeforeArtwork({...group,matchRecord:{...record,match:{...record.match,playedAt:'2026-11-19T20:00:00Z'}}},time),false);
 assert.equal(shouldDraftVerifiedMatchBeforeArtwork({...group,matchRecord:{...record,match:{...record.match,playedAt:'2026-11-23T20:00:00Z'}}},time),false);
 assert.equal(shouldDraftVerifiedMatchBeforeArtwork({...group,matchRecord:{...record,match:{...record.match,playedAt:'invalid'}}},time),false);
 assert.equal(shouldDraftVerifiedMatchBeforeArtwork({0:group[0]},time),false);
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../scripts/automatic-publication.js'),'utf8');
 assert.match(source,/let matchDraftFirstRemaining=2/);
 assert.match(source,/if\(finalArt.checked&&!finalArt.approved\)/);
 assert.match(source,/deferArtwork\(job,now\)/);
});

test('106B only one matching artwork retry may be reopened for a fresh verified draft',()=>{
 const {reopenFreshVerifiedMatchDraft106B}=require('../scripts/automatic-publication');
 const now=Date.parse('2026-11-22T12:00:00Z');
 const record={matchId:'sm-19714591',articleKind:'match_report',verifiedFacts:['A','B','C','D','E','F'],
  match:{playedAt:'2026-11-21T20:00:00Z',homeTeam:'FC Groningen',awayTeam:'SC Heerenveen'}};
 const group={matchRecord:record,0:{title:'FC Groningen – SC Heerenveen'}};
 const job={status:'retry',failureStage:'artwork',failureCategory:'missing_approved_artwork',
  reason:'awaiting_approved_artwork',nextAttemptAt:now+6*3600000,attempts:0};
 assert.equal(reopenFreshVerifiedMatchDraft106B(job,group,now),true);
 assert.equal(job.status,'pending');assert.equal(job.nextAttemptAt,now);
 assert.equal(job.draftFirstRecovery106B,true);
 assert.equal(job.failureStage,undefined);
 assert.equal(reopenFreshVerifiedMatchDraft106B(job,group,now),false);
 const pending={status:'retry',failureStage:'artwork',failureCategory:'missing_approved_artwork',reason:'awaiting_approved_artwork'};
 for(const change of [
   {failureStage:'quality'},{failureCategory:'journalistic_rejection'},
   {reason:'editorial_review_required'},{status:'review'},{checkpoint:'encrypted'},{draftFirstRecovery106B:true}
 ]){
  assert.equal(reopenFreshVerifiedMatchDraft106B({...pending,...change},group,now),false);
 }
 const old={...group,matchRecord:{...record,match:{...record.match,playedAt:'2026-11-19T15:00:00Z'}}};
 assert.equal(reopenFreshVerifiedMatchDraft106B({...pending},old,now),false);
});


test('117: newly approved image wakes only fresh artwork retries, without spending a new attempt',()=>{
 const {reopenAvailableArtwork117}=require('../scripts/automatic-publication');
 const now=Date.parse('2026-11-25T10:00:00Z');
 const job={status:'retry',attempts:1,matchId:'sm-123',nextAttemptAt:now+6*3600000,
  failureStage:'artwork',failureCategory:'missing_approved_artwork',reason:'awaiting_approved_artwork',
  checkpoint:{encrypted:'retained'}};
 const group=Object.assign([{title:'Ajax – PSV'}],{matchRecord:{matchId:'sm-123',articleKind:'match_report',
  category:'Eredivisie',match:{playedAt:new Date(now-3600000).toISOString()}}});
 const approved=()=>({checked:true,approved:true,assetSha256:'a'.repeat(64)});
 const missing=()=>({checked:true,approved:false});
 assert.equal(reopenAvailableArtwork117({...job},group,now,missing),false);
 assert.equal(reopenAvailableArtwork117({...job,status:'review'},group,now,approved),false);
 assert.equal(reopenAvailableArtwork117({...job,attempts:4},group,now,approved),false);
 assert.equal(reopenAvailableArtwork117({...job,matchId:'sm-other'},group,now,approved),false);
 assert.equal(reopenAvailableArtwork117({...job,artworkWakeSha117:'a'.repeat(64)},group,now,approved),false);
 const stale=Object.assign([...group],{matchRecord:{...group.matchRecord,match:{playedAt:new Date(now-73*3600000).toISOString()}}});
 assert.equal(reopenAvailableArtwork117({...job},stale,now,approved),false);
 assert.equal(reopenAvailableArtwork117(job,group,now,approved),true);
 assert.equal(job.status,'pending');assert.equal(job.nextAttemptAt,now);assert.equal(job.attempts,1);
 assert.deepEqual(job.checkpoint,{encrypted:'retained'});
 assert.equal(job.failureCategory,undefined);
});
