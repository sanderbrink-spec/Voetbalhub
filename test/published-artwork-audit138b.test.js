'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {auditPublished}=require('../scripts/published-artwork-audit138b');
const rotation=require('../image-rotation65');
const rows=require('../stadium-catalog116.json').assets;
const neutral=rows.find(a=>a.id==='stadium116-neutral-football');
const night=rows.find(a=>a.id==='stadium116-ajax-report-night');
const base={id:'a',status:'published',articleKind:'match_report',category:'Eredivisie',matchId:'sm-123',
 headline:'Ajax wint',body:['Niet opnemen in audit'],match:{homeTeam:'Ajax',awayTeam:'PSV',status:'FT',
 date:'2026-12-03T19:00:00Z',venue:{id:123,name:'Johan Cruijff ArenA',latitude:52.314,longitude:4.942}}};
const feed=articles=>({count:articles.length,articles});
test('138B public feed audit recognizes approved exact raster, not neutral or wrong URL',()=>{
 const exact=rotation.resolve(base,{rows}).article;
 assert.equal(exact.imageAssetId,night.id);
 const fallback=rotation.resolve(base,{rows:[neutral]}).article;
 const a=auditPublished(feed([exact,{...fallback,id:'b'},{...exact,id:'c',imageUrl:'https://example.com/wrong.webp'}]),{rows,inventory:rows});
 assert.equal(a.total,3);assert.equal(a.exact,1);assert.equal(a.gaps,2);
 assert.equal(a.counts.reselect_approved_stadium,2);
 assert.ok(!JSON.stringify(a).includes('Niet opnemen in audit'));
});
test('138B missing home scene is deduplicated and unknown daylight remains evidence task',()=>{
 const fallback=rotation.resolve(base,{rows:[neutral]}).article;
 const a=auditPublished(feed([fallback,{...fallback,id:'b',matchId:'sm-456'},{...fallback,id:'c',match:{homeTeam:'Ajax',awayTeam:'PSV'}}]),{rows:[neutral],inventory:[neutral]});
 assert.equal(a.gaps,3);assert.equal(a.prioritySlots.length,1);assert.equal(a.prioritySlots[0].articleIds.length,2);
 assert.equal(a.counts.verify_fixture_venue_and_kickoff,1);
 assert.equal(a.safety.approvesImage,false);
});
test('138B unverified or partial feed cannot report zero gaps',()=>{
 assert.throws(()=>auditPublished({count:1,articles:[]}),/Onvolledige/);
});
