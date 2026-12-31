'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {include}=require('../new-year-2027');
const {selectFeed,articleEnvelope}=require('../feed-policy');
test('New Year greeting appears once, with the team portrait and every member, then moves to archive',()=>{
 const now=Date.parse('2027-01-01T10:00:00Z');
 assert.equal(include([],Date.parse('2026-12-30')).length,0);
 const rows=include(include([],now),now);
 assert.equal(rows.length,1);
 const [item]=articleEnvelope(selectFeed(rows,{now}),now).articles;
 for(const name of Object.keys(require('../editorial-journalists154').profiles))assert.ok(item.body.at(-1).includes(name));
 assert.equal(item.imageRights,'cleared');
 assert.equal(require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/veldio-2027.webp')).toString('ascii',8,12),'WEBP');
 const later=Date.parse('2027-01-08T00:00:00+01:00');
 assert.equal(selectFeed(rows,{now:later}).length,0);
 assert.equal(selectFeed(rows,{view:'archive',now:later}).length,1);
});
