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
 assert.ok(!pitches.pending(now,[{headline:'Ajax zou Poku huren'}]).some(d=>d.pitch.key===docs.pitch.key));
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
test('individual editorial pitches require the designated source for each block and expire separately',async()=>{
 const rows=pitches.pending(now,[]);
 assert.equal(rows.length,3);
 for(const docs of rows){
  const blocks=(docs.pitch.support||[0,0,1,1,1]).map((n,index)=>({index,sources:[n],supported:true}));
  const made=pitches.prepare(docs,async()=>({sourcesVerified:true,factsVerified:true,original:true,blocks}));
  assert.ok(await made.review());
  assert.deepEqual(M.publicationIssues({...made.payload,imageRights:'not_needed',editorialChecks:Object.fromEntries(M.checks.map(k=>[k,true]))}),[]);
  blocks.at(-1).sources=[0];
  assert.equal(await made.review(),null);
  assert.ok(!pitches.pending(now,[{sources:[docs[0]]}]).some(d=>d.pitch.key===docs.pitch.key));
  assert.ok(!pitches.pending(Date.parse(docs[0].publishedAt)+48*3600000,[]).some(d=>d.pitch.key===docs.pitch.key));
 }
 assert.ok(!pitches.pending(now,[{headline:'Atletico Mineiro informeert naar Avila'}]).some(d=>d.pitch.player==='Ávila'));
});
test('a short surname only prompts investigation with body evidence, matching club and no conflicting identity',()=>{
 const full={title:'',text:'Ajax heeft interesse in Jan Visser.'};
 const short=text=>media.shared(full,{title:'',text});
 assert.equal(short('Visser is in beeld bij Ajax.'),true);
 assert.equal(short('Piet Visser is in beeld bij Ajax.'),false);
 assert.equal(short('Visser is in beeld bij PSV.'),false);
 assert.equal(short('Ajax heeft belangstelling voor een aanvaller.'),false);
});
test('a revised manuscript cannot reuse an old approval or retry after a second review',()=>{
 const docs=pitches.pending(now,[]).find(d=>d.pitch.revises);
 const old={urls:docs.map(d=>d.url),press152:true,id:docs.pitch.revises,status:'review',reason:'press_review_required'};
 const available=records=>desk.available(docs,new Set(),[],{records,due:()=>false},now);
 assert.equal(available([old]),true);
 assert.equal(available([old,{...old,id:'another'}]),false);
 for(const status of ['published','retry','duplicate'])assert.equal(available([{...old,status}]),false);
});
test('163: new transfer phrases and depth ranking still require eligibility',()=>{
 const make=(owner,text)=>({owner,url:'https://'+owner+'.example/news',title:'',publishedAt:new Date(now).toISOString(),text});
 const a=make('a','Ajax wil Jan Visser halen. De spits speelt in Engeland en is beschikbaar voor de tweede seizoenshelft.');
 const b=make('b','Ajax are keen on Jan Visser. The Dutch club is looking for a new striker during the January window.');
 const c=make('c','Ajax wants to sign Jan Visser. The club is interested in the player for the club and the player is interested in the club.');
 assert.equal(media.pairs([a,b],[],now).length,1);
 assert.equal(media.pairs([a,{...b,owner:a.owner}],[],now).length,0);
 assert.equal(desk.ranked([[a,c],[a,b]])[0][1],b);
});
test('163: a new partner only after failed extraction, within the existing queue and publication limits',()=>{
 const [a,b,c,d]=['a','b','c','d'].map(url=>({url}));
 const pick=(pairs,failed,published=[],records=[])=>desk.nextPair(pairs,new Set(['a','b']),published,{records,due:()=>false},now,failed);
 const next=[b,c],fresh=[c,d],failed=[a,b];
 assert.equal(pick([next]),undefined);
 assert.equal(pick([[b,a],next],failed),next);
 assert.equal(pick([next,fresh],failed),fresh);
 assert.equal(pick([next],failed,[{sources:[b]}]),undefined);
 assert.equal(pick([next],failed,[],[{press152:true,urls:['c','b'],status:'review'}]),undefined);
 assert.equal(pick([Object.assign([a,c],{pitch:{}})],failed),undefined);
});
