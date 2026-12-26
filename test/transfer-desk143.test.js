'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../transfer-desk143');
const {processTransfers}=require('../scripts/transfer-round143');
const {extract}=require('../scripts/editorial-transfer-rumours143');
const now=Date.now()-2000;
const domains=['vi.nl','fcupdate.nl','voetbalprimeur.nl'];
function make(status='rumour',previousDraft=''){
 const open=status==='rumour',denied=status==='denied';
 const stamp=new Date(open?now-60000:now).toISOString();
 const urls=(open?domains:['psv.nl','vi.nl']).map(d=>'https://'+d+'/test/'+status);
 const headline=open?'Transfergerucht: Sam Voorbeeld in beeld bij PSV':denied?'PSV ontkent interesse in Sam Voorbeeld':'PSV bevestigt komst van Sam Voorbeeld';
 const standfirst=open?'De mogelijke overstap van de middenvelder is nog niet bevestigd.':denied?'De club uit Eindhoven spreekt de eerdere berichtgeving over de middenvelder tegen.':'De Eindhovense club heeft de komst van de middenvelder bekendgemaakt.';
 const body=open?[
  'Verschillende voetbalmedia noemen de middenvelder als mogelijke versterking voor de selectie van de club uit Eindhoven voor het komende seizoen.',
  'De eerste berichten gaan over belangstelling van de technische leiding en bevatten geen informatie over een bod of een akkoord.',
  'De huidige werkgever van de speler heeft vooralsnog geen mededeling gedaan over een eventueel vertrek tijdens de komende transferperiode.'
 ]:[
  'De Eindhovense club heeft vandaag via de eigen website gereageerd op de berichten over de toekomst van de middenvelder.',
  'Eerder noemden verschillende voetbalmedia de speler als mogelijke versterking voor de selectie van de club uit Noord-Brabant voor volgend seizoen.',
  'Met de verklaring komt een einde aan de onzekerheid die eerder deze week ontstond na berichten in verschillende landelijke media.'
 ];
 return {articleKind:'transfer_news',transferStatus:status,category:'Transfers',
  draft:{headline,standfirst,body},sources:urls.map(url=>({url})),
  transfer:{player:'Sam Voorbeeld',club:'PSV',previousDraft,reviewedAt:stamp,cover:'mysterie',
   sourceChecks:urls.map(url=>({url,original:url,publishedAt:stamp,supports:true}))},
  verifiedFacts:[headline,standfirst,...body],journalismScore:85,editorialScore:85,reliabilityScore:90,
  editorialChecks:{originalSourceReviewed:true,claimsIndependentlyChecked:true,duplicateChecked:true,languageChecked:true}};
}
test('transfer: refuse stale reviews, copied sources, weak scores, unsupported image and missing club statement',()=>{
 assert.equal(desk.issue(make(),now),'');
 for(const change of [p=>p.reliabilityScore=89,p=>p.journalismScore=84,p=>p.editorialScore=84,
  p=>p.transfer.reviewedAt='2020-01-01T10:00:00Z',p=>p.transfer.sourceChecks.forEach(s=>s.original=p.sources[0].url),
  p=>p.transfer.cover='vertrek',p=>p.transfer.sourceChecks[0].supports=false,p=>p.draft.standfirst='Het is rond.']){
  const p=make();change(p);assert.ok(desk.issue(p,now));
 }
 for(const status of ['confirmed','denied']){
  const p=make(status,'old');assert.equal(desk.issue(p,now),'');
  p.sources[0].url=p.transfer.sourceChecks[0].url=p.transfer.sourceChecks[0].original='https://psv.nl.example.org/news';
  assert.ok(desk.issue(p,now));
 }
});
test('transfer: index leads only create an unapproved draft, a denial prevents publishing',async()=>{
 const results=['Sam Voorbeeld mogelijk naar PSV','PSV denkt aan Sam Voorbeeld','PSV volgt Sam Voorbeeld']
  .map((t,i)=>({url:'https://'+domains[i]+'/a',rumour:extract(t),indexedAt:new Date(now).toISOString()}));
 const writes=[],items=[];
 const opts={api:async(path,body)=>{if(body)writes.push(body);return {items};},verifyRevision:async()=>{},published:[],now,scan:async()=>({results})};
 assert.equal((await processTransfers(opts)).queued,1);
 assert.equal(writes[0].approve,false);
 items.push({status:'approved',payload:make(),updatedAt:new Date(now).toISOString()});
 results.push({...results[0],url:'https://vi.nl/b',rumour:extract('Sam Voorbeeld niet naar PSV')});
 assert.equal((await processTransfers(opts)).disputed,1);
 assert.equal(writes.length,1);
});
test('transfer: every cover is present and hash-checked',()=>{
 for(const cover of ['radar','vertrek','gesprekken','mysterie']){
  const p=make();p.transfer.cover=cover;
  assert.equal(desk.artwork(p).article.imageVariants.length,1);
 }
});
const local=process.env.GITHUB_ACTIONS==='true'&&process.env.REDIS_TEST_URL==='redis://127.0.0.1:6379';
test('transfer: authenticated desk to Android feed and atomic correction in Redis',{skip:!local,timeout:45000},async t=>{
 const net=require('node:net'),probe=net.createServer();
 await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
 const port=String(probe.address().port);
 await new Promise(resolve=>probe.close(resolve));
 const secret=require('node:crypto').randomUUID(),base='http://127.0.0.1:'+port;
 const server=require('node:child_process').spawn(process.execPath,['-e',
  'global.fetch=async()=>{throw Error("offline fixture")};require("./server")'],
  {env:{PATH:process.env.PATH,PORT:port,HUB_API_SECRET:secret,REDIS_URL:process.env.REDIS_TEST_URL+'/13'},stdio:'ignore'});
 t.after(()=>server.kill());
 async function api(endpoint,body){
  const res=await fetch(base+endpoint,{headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},
   ...(body?{method:'POST',body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(6000)});
  const data=await res.json();
  if(!res.ok)throw Error(endpoint+' '+res.status+' '+JSON.stringify(data).slice(0,600));
  return data;
 }
 for(let i=0;i<100;i++){
  try{if((await api('/ready')).ready)break;}catch{}
  await new Promise(resolve=>setTimeout(resolve,150));
 }
 const options={api,verifyRevision:async()=>{},published:[],now,scan:async()=>({results:[]})};
 const {record}=await api('/editorial-drafts',{approve:true,payload:make()});
 const initial=await processTransfers(options);
 assert.equal(initial.published.id,desk.topic(make().transfer));
 assert.equal((await fetch(base+new URL(initial.published.imageUrl).pathname)).status,200);
 options.published=(await api('/articles')).articles;
 assert.equal(options.published[0].transferStatus,'rumour');
 const update=make('denied',record.id);
 await api('/editorial-drafts',{approve:true,payload:update});
 const corrected=await processTransfers(options);
 assert.equal(corrected.published.id,initial.published.id);
 const feed=(await api('/articles')).articles;
 assert.equal(feed.length,1);
 assert.equal(feed[0].transferStatus,'denied');
 assert.ok(feed[0].sources.length>=4);
 assert.equal((await processTransfers({...options,published:feed})).published,null);
});
test('transfer: a club statement queues a correction only for the matching open dossier',async()=>{
 const p=make(),id=desk.topic(p.transfer);
 const previous={...p,id,status:'published',editorialDraftId:'earlier',publishedAt:new Date(now-20000).toISOString()};
 const doc={title:'PSV contracteert Sam Voorbeeld',text:'Voorbeeld '.repeat(40),url:'https://www.psv.nl/nieuws/test',publishedAt:new Date(now-1000).toISOString()};
 assert.equal(desk.statement(previous,[doc],now).status,'confirmed');
 assert.equal(desk.statement(previous,[{...doc,title:'PSV ontkent interesse in Sam Voorbeeld'}],now).status,'denied');
 for(const change of [{title:'PSV contracteert Sam Voorbeeld?'},{url:'https://psv.nl.example.org/test'},{publishedAt:previous.publishedAt},{title:'PSV contracteert Sam Anders'}])
  assert.equal(desk.statement(previous,[{...doc,...change}],now),null);
 const writes=[];
 await processTransfers({api:async(path,body)=>{if(body)writes.push(body);return {items:[]};},
  verifyRevision:async()=>{},published:[previous],documents:[doc],now,scan:async()=>({results:[]})});
 assert.equal(writes.length,1);
 assert.equal(writes[0].approve,false);
 assert.equal(writes[0].payload.transfer.previousDraft,'earlier');
});
