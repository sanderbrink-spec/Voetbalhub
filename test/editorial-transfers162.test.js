'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-transfers162');
const media=require('../editorial-media152');
const pitches=require('../editorial-pitches162');
const M=require('../editorial-desk-model');
const now=Date.parse('2027-01-01T10:00Z');
const rss=(url,body)=>'<rss><channel><item><title>Jan Visser in beeld als versterking voor Ajax</title><link>'+url+'</link><pubDate>'+new Date(now).toUTCString()+'</pubDate><description>'+body+'</description></item></channel></rss>';
const nl='Jan Visser zou volgens de berichtgeving in beeld zijn bij Ajax. Een bod is door de club nog niet uitgebracht.';
const en='Ajax are interested in Jan Visser. The club is looking to add another striker to its squad in January.';
test('direct RSS descriptions can connect a Dutch and an English report but not syndicated copy',async()=>{
 const urls=[];
 const scan=await desk.scan(async(url,opts)=>{
  urls.push(url);assert.equal(opts.redirect,'error');
  const xml=url.includes('fcupdate')?rss('https://www.fcupdate.nl/voetbalnieuws/2026/12/test',nl.replace('volgens de berichtgeving','mogelijk')):
   url.includes('bbc')?rss('https://www.bbc.com/sport/football/articles/example',en):'';
  return {ok:true,url,xml};
 },r=>r.xml,now);
 assert.equal(urls.length,new Set(urls).size);
 assert.equal(scan.items.length,2);
 assert.equal(media.pairs(scan.items,[],now).length,1);
 const [a,b]=scan.items;
 assert.equal(media.pairs([{...a,text:nl},b],[],now).length,0);
 assert.equal(media.pairs([a,{...b,text:'According to FCUpdate '+en}],[],now).length,0);
 assert.ok(!JSON.stringify(scan.stats).includes('Visser'));
 assert.ok(scan.tips.leads.every(d=>!d.text));
});
test('exact source, publisher grouping, freshness and transfer priority',()=>{
 const f=desk.additional[0];
 for(const link of ['https://www.fcupdate.nl.evil.example/voetbalnieuws/2026/12/test','https://fcupdate.nl/premium/test','http://fcupdate.nl/voetbalnieuws/2026/12/test'])
  assert.deepEqual(media.parse(rss(link,nl),f,now),[]);
 assert.equal(desk.additional.find(s=>s.publisher==='vn').owner,media.feeds[1].owner);
 const transfer=[{title:'Ajax zoekt versterking',text:nl}];
 assert.equal(desk.ranked([[{title:'Trainer vertrekt',text:''}],transfer])[0],transfer);
});
test('cooldowns, rejected reversed pairs, already published URLs and second unrelated pair',()=>{
 const docs=['a','b','c','d'].map(url=>({url}));
 const can=(pair,records=[],seen=[],published=[])=>desk.available(pair,new Set(seen),published,{records,due:()=>false},now);
 assert.ok(!can(docs.slice(0,2),[{press152:true,urls:['b','a'],status:'review'}]));
 assert.ok(!can(docs.slice(0,2),[],[],[{sources:[docs[1]]}]));
 assert.ok(!can(docs.slice(1,3),[],['a','b']));
 assert.ok(can(docs.slice(2),[],['a','b']));
});
test('time-limited reporting pitch needs separate supporting evidence and independent sign-off',async()=>{
 const [docs]=pitches.pending(now,[]);
 assert.equal(pitches.pending(now,[{headline:'Ajax zou Poku huren'}]).length,0);
 assert.equal(pitches.pending(now+48*3600000,[]).length,0);
 const blocks=Array.from({length:5},(_,index)=>({index,supported:true,sources:[index<2?0:1]}));
 const review={sourcesVerified:true,factsVerified:true,original:true,blocks};
 const made=pitches.prepare(docs,async()=>review);
 const p=made.payload;
 assert.equal(p.transferStatus,'rumour');
 assert.ok(M.publicationIssues(p).length);
 assert.ok(await made.review());
 blocks[0].sources=[1];
 assert.equal(await made.review(),null);
 assert.deepEqual(M.publicationIssues({...p,imageRights:'not_needed',editorialChecks:Object.fromEntries(M.checks.map(k=>[k,true]))}),[]);
});
