'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {resolve}=require('../image-rotation65');
const rows=require('../image-library49').validate(require('../stadium-catalog157.json').assets);
for(const row of rows)test(row.id+' only covers matching night reports',()=>{
 const match={homeTeam:row.clubs[0],awayTeam:'Opponent',status:'FT',date:'2026-12-30T20:00:00Z',venue:{id:123,name:row.subject,latitude:52,longitude:0}};
 const pick=(changes,kind='match_report')=>resolve({matchId:'sm-123',articleKind:kind,match:{...match,...changes}},{rows}).article;
 assert.equal(pick({})?.imageAssetId,row.id);
 assert.equal(pick({})?.imageReview.stadiumOccupancy,'full');
 assert.equal(pick({date:'2026-12-30T12:00:00Z'}),null);
 assert.equal(pick({venue:{name:'Other stadium'}}),null);
 assert.equal(pick({venue:{...match.venue,name:'Other stadium'}}),null);
 assert.equal(pick({homeTeam:'Opponent'}),null);
 assert.equal(pick({status:'NS'},'preview'),null);
});
