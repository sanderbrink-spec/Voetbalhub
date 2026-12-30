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
