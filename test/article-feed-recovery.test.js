'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const recovery = require('../article-feed-recovery');
function article(id, headline='Kop') {
  return {id,status:'published',author:'Veldio Redactie',headline,standfirst:'Intro',body:['Inhoud'],
    category:'Voetbal',publishedAt:'2026-12-03T10:47:00.000Z',imageRights:'not_needed'};
}
test('archive checksum prevents altered restoration data', () => {
  const archive = recovery.buildArchive([article('8310f6db-a8c7-5eb2-ac21-4391ae4b4a7b')]);
  archive.articles[0].headline = 'Gewijzigd';
  assert.throws(() => recovery.validateArchive(archive), /CHECKSUM/);
});
test('restore only adds missing articles and never overwrites', async () => {
  const first = article('8310f6db-a8c7-5eb2-ac21-4391ae4b4a7b');
  const second = article('11021c8b-8f84-4c2e-92b1-84e94fb48a51','Tweede kop');
  const archive = recovery.buildArchive([first,second]);
  const stored = new Map([['article:'+first.id,'bestaand']]);
  const client = {get:async key=>stored.get(key),eval:async()=>0,set:async (key,value,options) => {
    assert.deepEqual(options,{NX:true});
    if (stored.has(key)) return null;
    stored.set(key,value); return 'OK';
  }};
  const result = await recovery.restore(client,{fetchImpl:async () => ({ok:true,json:async()=>archive}),logger:{info(){}}});
  assert.deepEqual(result,{checked:2,restored:1});
  assert.equal(stored.get('article:'+first.id),'bestaand');
  assert.equal(JSON.parse(stored.get('article:'+second.id)).headline,'Tweede kop');
});
test('restore bypasses cached snapshots when checking the durable feed', async () => {
  const saved = article('8310f6db-a8c7-5eb2-ac21-4391ae4b4a7b');
  const archive = recovery.buildArchive([saved]);
  let requestedUrl;
  let requestedOptions;
  const client = {set:async()=> 'OK'};
  await recovery.restore(client,{
    archiveUrl:'https://example.test/feed-backup.json?ref=editorial-media',
    fetchImpl:async (url,options) => {
      requestedUrl=url;
      requestedOptions=options;
      return {ok:true,json:async()=>archive};
    },
    logger:{info(){}}
  });
  assert.match(requestedUrl,/\?ref=editorial-media&checkedAt=\d+$/);
  assert.equal(requestedOptions.headers['cache-control'],'no-cache');
});
test('a newer revision can replace only the same controlled recovery artifact', async () => {
  const next=article('8310f6db-a8c7-5eb2-ac21-4391ae4b4a7b');
  next.recoveryEvidence={artifactId:123,recoveryRevision:2};
  const prior={...next,headline:'Oude gecontroleerde versie',recoveryEvidence:{artifactId:123,recoveryRevision:1}};
  const key='article:'+next.id, stored=new Map([[key,JSON.stringify(prior)]]);
  const client={set:async()=>null,get:async k=>stored.get(k),eval:async(script,{keys,arguments:args})=>{
    assert.equal(stored.get(keys[0]),args[0]); stored.set(keys[0],args[1]); return 1;
  }};
  const result=await recovery.restore(client,{fetchImpl:async()=>({ok:true,json:async()=>recovery.buildArchive([next])}),logger:{info(){}}});
  assert.deepEqual(result,{checked:1,restored:1});
  assert.equal(JSON.parse(stored.get(key)).headline,next.headline);
});
test('duplicate headlines and matches are rejected before restore', () => {
  const a=article('8310f6db-a8c7-5eb2-ac21-4391ae4b4a7b');
  const b=article('11021c8b-8f84-4c2e-92b1-84e94fb48a51');
  assert.throws(()=>recovery.buildArchive([a,b]),/DUPLICATE_HEADLINE/);
  b.headline='Andere kop'; a.match=b.match={playedAt:'2026-12-02',homeTeam:'Newcastle',awayTeam:'Manchester United'};
  assert.throws(()=>recovery.buildArchive([a,b]),/DUPLICATE_MATCH/);
});
const {include,durableArticles}=require('../new-year-2027');
const january=Date.parse('2027-01-02');
const regular=article('8310f6db-a8c7-5eb2-ac21-4391ae4b4a7b');
test('code greeting remains visible but is never restored into storage',()=>{
 const rows=include([regular],january);
 for(const now of [january,Date.parse('2027-01-09')]){
  const feed=require('../feed-policy').selectFeed(rows,{view:'all',now});
  const archive=recovery.buildArchive(durableArticles(JSON.parse(JSON.stringify(feed))));
  assert.deepEqual(recovery.validateArchive(archive).map(a=>a.id),[regular.id]);
  assert.equal(feed.length,2);
 }
});
test('no other invalid row is filtered out',()=>{
 const [g]=include([],january);
 for(const edit of [{id:'unknown'},{imageReview:{}},{feedState:'archived'},{headline:'Anders'}])
  assert.throws(()=>recovery.buildArchive(durableArticles([regular,{...g,...edit}])),/INVALID_ARTICLE/);
 assert.throws(()=>durableArticles([g,g]),/DUPLICATE_ID/);
});
test('backup job saves new reporting but refuses loss of previously archived IDs',async t=>{
 const old=process.env.GITHUB_TOKEN;
 process.env.GITHUB_TOKEN='local-test';
 const {main}=require('../scripts/feed-backup');
 if(old===undefined)delete process.env.GITHUB_TOKEN;
 else process.env.GITHUB_TOKEN=old;
 const second=article('11021c8b-8f84-4c2e-92b1-84e94fb48a51','Tweede kop');
 let feed=include([regular,second],january),writes=0;
 const prior=Buffer.from(JSON.stringify(recovery.buildArchive([regular]))).toString('base64');
 t.mock.method(global,'fetch',async(url,options)=>{
  if(options.method==='PUT'){
   const data=JSON.parse(options.body);
   assert.equal(data.sha,'previous');
   assert.deepEqual(recovery.validateArchive(JSON.parse(Buffer.from(data.content,'base64').toString())),[regular,second]);
   writes++;
  }
  return {ok:true,json:async()=>url.includes('?ref=')?{sha:'previous',content:prior}:feed};
 });
 await main();
 feed=include([second],january);
 await assert.rejects(main(),/mist eerder bewaarde/);
 assert.equal(writes,1);
});
