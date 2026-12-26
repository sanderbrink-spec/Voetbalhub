'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {plan}=require('../scripts/stadium-briefs142d');

function row(id,change={}) {
 return {id,status:'published',imageAssetId:'stadium116-neutral-football',
  publishedAt:'2026-12-26T10:00:00Z',imageRotation:{context:{
   clubs:['Home','Away'],venueName:'Ground',venueId:17,fixtureId:id,
   imageKind:'report',stadiumOccupancy:'full',lighting:'night',...change
  }}};
}

test('stadium needs: prioritize reusable subjects, separate previews, venues and lighting',()=>{
 const rows=[row('a'),row('b',{venueId:18}),row('c',{lighting:'day'}),
  row('d',{imageKind:'preview',stadiumOccupancy:'empty'}),row('e',{clubs:['Home','Other']})];
 const before=JSON.stringify(rows);
 const result=plan(rows);
 assert.equal(result.briefs.length,4);
 assert.deepEqual(result.briefs[0].articles.map(a=>a.id),['a','e']);
 assert.equal(result.briefs.find(a=>a.kind==='preview').occupancy,'empty');
 assert.equal(JSON.stringify(rows),before);
});

test('stadium needs: incomplete evidence goes to review, no duplicates or archived items',()=>{
 const result=plan([row('a',{lighting:'neutral'}),row('a'),row('b',{venueId:null}),
  row('c',{stadiumOccupancy:'empty'}),{...row('d'),feedState:'archived'},
  {...row('e'),imageAssetId:'specific'}, {...row('f'),matchId:'other'}]);
 assert.equal(result.current,5);
 assert.equal(result.neutral,4);
 assert.deepEqual(result.verify,['a','b','c','f']);
 assert.deepEqual(result.briefs,[]);
});
