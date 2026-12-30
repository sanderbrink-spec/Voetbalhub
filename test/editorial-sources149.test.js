'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-sources149');
const {articleUrl}=require('../scripts/editorial-discovery53');
const research=require('../editorial-research148');
const config=require('../automatic-editorial.json');
const now=Date.parse('2026-12-30T09:00:00Z');
test('RSS discovery strips prose and links and rejects stale, foreign or duplicate items',async()=>{
 const url='https://www.bbc.com/sport/football/articles/cabc123';
 const item=(link,date=now)=>'<item><title><![CDATA[New coach joins Dutch club]]></title><link>'+link+'</link><pubDate>'+new Date(date).toUTCString()+'</pubDate><description>untrusted</description></item>';
 const rss='<rss>'+item(url)+item(url+'?r=a')+item(url+'b',now-40*36e5)+item(url+'c',now+1000)+item(url.replace('bbc.com','bbc.com.example.org'))+'</rss>';
 const r=await desk.scout(async u=>u===desk.feeds[0].url?new Response(rss):new Response(null,{status:403}),r=>r.text(),now);
 assert.deepEqual(r.leads,[{title:'New coach joins Dutch club',publisher:'bbc',publishedAt:new Date(now).toISOString()}]);
 assert.equal(r.stats[1].status,'http_403');
 assert.equal(articleUrl(url,config.newsIndexes),null);
});
test('new indexes cover independent clubs, restrict origin and path and count dates',()=>{
 const url='https://www.sportingkc.com/news/club-appoints-new-head-coach';
 assert.equal(articleUrl(url,config.newsIndexes),url);
 assert.equal(articleUrl(url.replace('news/','videos/'),config.newsIndexes),null);
 assert.equal(articleUrl(url.replace('.com/','.com.example/'),config.newsIndexes),null);
 const docs=[{url,publishedAt:new Date(now).toISOString()},{url,publishedAt:''},{url,publishedAt:'2024-01-01'}];
 assert.deepEqual(desk.coverage(config.newsIndexes,docs,now).find(d=>d.domain==='sportingkc.com'),{domain:'sportingkc.com',readable:3,dated:2,current:1});
});
test('spread requests and pair cross-language appointment reports without counting tips as evidence',()=>{
 const urls=['https://a.com/a','https://a.com/b','https://b.com/c'];
 assert.deepEqual(desk.spread(urls),[urls[0],urls[2],urls[1]]);
 const a={title:'Dick Schreuder verlaat zijn club',text:'De hoofdtrainer vertrekt naar Kansas.',url:urls[0]};
 const b={title:'Sporting KC appoints Dick Schreuder as head coach',url:urls[2]};
 assert.deepEqual(research.partners(a,[b],[],url=>new URL(url).hostname),[b]);
 assert.equal(research.related(a,{title:'Sporting KC appoints Jan Jansen as head coach'}),false);
});
