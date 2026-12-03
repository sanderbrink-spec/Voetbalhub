'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {candidate,matchesRegistration} = require('../editorial-match55');
const rotation = require('../image-rotation65');
const rows = require('../stadium-catalog116.json').assets;

const fixture = date => ({
 id:'sm-138001',competition:'eredivisie',date,status:'FT',round:'Speelronde 15',
 home:{name:'Ajax'},away:{name:'PSV'},goals:{home:2,away:1},halfTime:{home:1,away:0},
 resultSource:'Sportmonks Football API',resultExpiresAt:Date.parse(date)+36*3600000,
 venueId:101,venue:{id:101,name:'Johan Cruijff ArenA',latitude:52.314,longitude:4.942}
});
const now = f => Date.parse(f.date)+4*3600000;
const probe = r => ({...r,imageCategory:'report'});
const select = r => rotation.resolve(probe(r),{rows});

test('verified match reports select existing full day and night stadium art',()=>{
 for(const [date,lighting] of [['2026-06-25T18:00:00Z','day'],['2026-11-25T18:00:00Z','night']]){
  const f=fixture(date);
  const record=candidate(f,now(f));
  assert.equal(record.match.playedAt,date.slice(0,10));
  assert.equal(record.match.date,date.replace('Z','.000Z'));
  assert.equal(matchesRegistration(record,[f],now(f)),true);
  const result=select(record);
  assert.equal(result.article.imageAssetId,'stadium116-ajax-report-'+lighting);
  assert.equal(result.article.imageReview.stadiumOccupancy,'full');
  assert.equal(result.assignment.context.lighting,lighting);
 }
});

test('missing, mismatched and away venue data do not imply approved home art',()=>{
 const f=fixture('2026-11-25T18:00:00Z');
 for(const bad of [
  {...f,venue:undefined},
  {...f,venue:{...f.venue,id:999}},
  {...f,venue:{...f.venue,latitude:181}},
  {...f,venue:{...f.venue,name:'De Kuip'}}
 ]){
  assert.equal(select(candidate(bad,now(bad))).article.imageAssetId,'stadium116-neutral-football');
 }
 const record=candidate(f,now(f));
 const wrong={...record,match:{...record.match,venue:{...record.match.venue,name:'De Kuip'}}};
 assert.equal(matchesRegistration(wrong,[f],now(f)),false);
});
