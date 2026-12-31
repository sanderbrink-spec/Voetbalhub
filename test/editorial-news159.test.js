'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-mix158');
const scout=require('../editorial-sources149');
const writers=require('../editorial-journalists154');
const {evidenceIssues}=require('../editorial-facts');
const now=Date.parse('2026-12-31T21:00Z');
test('possessive and publisher grammar still require the recipient in the proof',()=>{
 const source='https://eredivisie.nl/nieuws/prijs/';
 const facts=['Johan Cruijff ontvangt postuum de Eredivisie Oeuvre Award. Jordi Cruijff is zijn zoon.'];
 const issues=(body,src=source)=>evidenceIssues({headline:'Johan Cruijff krijgt prijs',standfirst:'',body:[body]},facts,null,src).filter(x=>x.includes('Controleer namen'));
 assert.deepEqual(issues('De organisatie kent Eredivisie Cruijff postuum de Eredivisie Oeuvre Award toe. Johan Cruijffs zoon neemt de prijs aan.'),[]);
 for(const sentence of ['Johan Cruijffs tekent een contract.','Johan Kluiverts zoon wint.','Eredivisie Janssen postuum de Eredivisie Oeuvre Award toe.'])assert.ok(issues(sentence).length);
 assert.ok(issues('Eredivisie Cruijff postuum de Eredivisie Oeuvre Award toe.','').length);
 assert.equal(writers.assign({articleKind:'announcement',verifiedFacts:facts}),'Eva');
});
test('fresh transfer leads target official pages only, keeping limits and deduplicating',()=>{
 const signal={date:'2026-12-31',player:'Gastón Ávila',from:'Ajax',to:'TBC'};
 const tips=desk.transferTips([signal,signal,{...signal,player:'Jan Visser',date:'2026-12-22'}],now);
 assert.equal(tips.length,1);
 assert.ok(!tips[0].title.includes('TBC'));
 const base='https://ajax.nl/',urls=['gaston-avila','contract','joins','tekent','tickets-tekent','jeunesse'].map(x=>base+x);
 const found=desk.extraResearch([...urls,...urls,'https://other.invalid/tekent'],new Set([urls[2]]),[urls[3]],tips,now,url=>url.startsWith(base)?url:null,url=>new URL(url).host);
 assert.deepEqual(found,[urls[0],urls[1]]);
});
test('new feeds offer headlines only and restrict exact host and path',()=>{
 for(const [id,url] of Object.entries({nos:'https://nos.nl/artikel/12345-een-voetballer',sky:'https://www.skysports.com/football/news/123/456/a-team',guardian:'https://www.theguardian.com/football/2026/dec/31/new-player'})){
  const source=scout.feeds.find(s=>s.id===id);
  const rss=u=>'<rss><item><title>Club presenteert nieuwe trainer</title><link>'+u+'</link><pubDate>'+new Date(now).toUTCString()+'</pubDate><description>untrusted</description></item></rss>';
  assert.deepEqual(Object.keys(scout.parse(rss(url),source,now)[0]).sort(),['publishedAt','publisher','title']);
  assert.deepEqual(scout.parse(rss(url.replace(new URL(url).host,new URL(url).host+'.invalid')),source,now),[]);
 }
});
test('gallery items are excluded and official research counts conditions without disclosing prose',()=>{
 const gallery={title:'New contract and goals: best images of 2026',text:'This photographer selected his favourite moments.'};
 const doc={url:'https://example.org/a',title:'Contract',text:'De club tekent onder voorbehoud van een keuring in 2027.'};
 const jobs=desk.research([[gallery],[doc],[doc]],writers.assign);
 assert.equal(jobs.length,1);
 assert.deepEqual(jobs[0].checks,[{sentences:1,dates:1,conditions:1}]);
 assert.ok(!JSON.stringify(jobs).includes('keuring'));
});
