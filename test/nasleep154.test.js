'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-media152');
const now=Date.parse('2026-12-30T15:00:00Z');
const doc=(owner,text)=>({owner,text,url:'https://'+owner+'.nl/nieuws/a',publishedAt:new Date(now-30000).toISOString()});
const a=doc('oog','FC Groningen onderzoekt ongeregeldheden na de wedstrijd bij de Euroborg. De club komt morgen met een reactie op de gebeurtenissen bij de uitgang.');
const b=doc('vi','Na afloop van de wedstrijd van FC Groningen waren er rellen rond het stadion. De club verzamelt informatie over het incident bij de uitgang.');
const keeper=doc('vi','Doelman Gianluigi Donnarumma ligt onder druk na een blunder bij Manchester City. De trainer besprak de situatie tijdens de persconferentie.');
test('apart nieuws naast verslag, geen hergebruik of gedeelde uitgever',()=>{
 assert.equal(desk.pairs([a,b],[],now,[{sources:[{url:'https://vi.nl/verslag'}]}]).length,1);
 assert.equal(desk.pairs([a,b],[],now,[{sources:[{url:b.url}]}]).length,0);
 assert.equal(desk.pairs([a,{...b,owner:a.owner}],[],now).length,0);
 assert.equal(desk.shared(a,{text:b.text.replace('FC Groningen','Ajax')}),false);
});
test('vormverlies is geen transferbewijs',()=>{
 assert.ok(desk.shared(keeper,{text:'Keeper Donnarumma is gepasseerd bij Manchester City.'}));
 assert.ok(!desk.shared(keeper,{text:'Keeper Donnarumma van Manchester City zou in de belangstelling van Inter staan.'}));
 assert.ok(!desk.shared(keeper,{text:'Keeper Ederson is gepasseerd bij Manchester City.'}));
});
test('lokaal voetbal, geen externe links of stadsnieuws',async()=>{
 const item=(host,text)=>'<item><title>Vandaag in Groningen</title><link>https://www.'+host+'/2026/12/test/</link><pubDate>'+a.publishedAt+'</pubDate><description>'+text+'</description></item>';
 const rss='<rss>'+item('oogtv.nl',a.text)+item('ander.nl',b.text)+item('oogtv.nl','Wintermarkt in de binnenstad')+'</rss>';
 const result=await desk.scan(async url=>({ok:url==='https://www.oogtv.nl/feed/',status:503}),async()=>rss,now);
 assert.equal(result.items.length,1);
 assert.equal(result.items[0].text,a.text);
});
test('context en meningen alleen met bewijs, geen automatische goedkeuring',async()=>{
 const result=await desk.prepare([a,b],async messages=>{
  assert.match(messages[0].content,/eerdere clubs, opleiding, rivaliteit/);
  return {skip:true};
 });
 assert.equal(result.reason,'insufficient_distinct_evidence');
});
