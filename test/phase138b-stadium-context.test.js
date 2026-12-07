'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {candidate,matchesRegistration}=require('../editorial-match55');
const {cleanPayload,fingerprint}=require('../editorial-drafts');
const {registeredReportVenue}=require('../match-image-context');
const images=require('../image-rotation65');
const assets=require('../stadium-catalog116.json').assets;

const now=Date.parse('2026-12-03T08:00:00Z');
const fixture={
 id:'sm-999999',competition:'eredivisie',date:'2026-12-02T19:00:00.000Z',
 status:'FT',round:'Speelronde 15',regularTimeFinal:true,
 home:{id:'sm-1',name:'Ajax'},away:{id:'sm-2',name:'PSV'},
 goals:{home:2,away:0},halfTime:{home:1,away:0},
 resultSource:'Sportmonks Football API',resultExpiresAt:now+3600000,
 goalTimeline:[{minute:20,home:1,away:0,kind:'goal',player:'Speler Een',scorerSide:'home'},
 {minute:60,home:2,away:0,kind:'goal',player:'Speler Twee',scorerSide:'home'}],
 venueId:123,venue:{id:123,name:'Johan Cruijff ArenA',latitude:52.314,longitude:4.942}
};
const draft={headline:'Ajax wint van PSV',standfirst:'Ajax wint met 2-0.',body:[]};
const reportAsset=assets.find(a=>a.id==='stadium116-ajax-report-night');

test('Sportmonks verslag behoudt geverifieerde aftrap en stadion tot in de opgeslagen conceptversie',()=>{
 const record=candidate(fixture,now);
 assert.equal(record.articleKind,'match_report');
 assert.equal(record.match.date,fixture.date);
 assert.deepEqual(record.match.venue,fixture.venue);
 const persisted=cleanPayload({...record,draft,imageCategory:'report'});
 assert.deepEqual(persisted.match,record.match);
 assert.equal(fingerprint(persisted),fingerprint({...record,draft,imageCategory:'report'}));
 assert.equal(matchesRegistration(persisted,[fixture],now),true);
 const ctx=images.context({...persisted,...draft});
 assert.equal(ctx.lighting,'night');
 assert.equal(ctx.venueName,'Johan Cruijff ArenA');
 assert.equal(ctx.stadiumOccupancy,'full');
 const result=images.resolve({...persisted,...draft},{rows:[reportAsset]});
 assert.equal(result.assignment.state,'approved');
 assert.equal(result.article.imageAssetId,reportAsset.id);
 assert.equal(result.article.imageReview.stadiumOccupancy,'full');
});
test('ontbrekende of tegenstrijdige stadiongegevens leveren geen verzonnen lichtcontext',()=>{
 assert.deepEqual(registeredReportVenue({...fixture,venueId:456}),{});
 assert.deepEqual(registeredReportVenue({...fixture,date:'2026-12-02'}),{});
 assert.deepEqual(registeredReportVenue({...fixture,venue:{...fixture.venue,latitude:NaN}}),{});
 const noVenue={...fixture,venue:undefined,venueId:undefined};
 const record=candidate(noVenue,now);
 assert.equal(record.match.venue,undefined);
 assert.equal(images.context({...record,...draft}).lighting,'neutral');
 assert.equal(images.resolve({...record,...draft},{rows:[reportAsset]}).article,null);
});
test('gewijzigde stadioncoordinaten worden niet geaccepteerd door primaire wedstrijdregistratie',()=>{
 const record=candidate(fixture,now);
 const forged=cleanPayload({...record,draft,match:{...record.match,venue:{...record.match.venue,latitude:10}}});
 assert.equal(matchesRegistration(forged,[fixture],now),false);
});

test('138B: a scheduled verified club preview retains venue and light through concept storage',()=>{
 const f={...fixture,status:'NS'};
 const value={articleKind:'preview',fixture:f,draft};
 const saved=cleanPayload(value);
 assert.equal(saved.fixture.venueId,f.venueId);
 assert.deepEqual(saved.fixture.venue,f.venue);
 assert.equal(fingerprint(value),fingerprint(saved));
 const ctx=images.context({...saved,...draft});
 assert.equal(ctx.lighting,'night');
 assert.equal(ctx.stadiumOccupancy,'empty');
 const previewAsset=assets.find(a=>a.id==='stadium116-ajax-preview-night');
 assert.equal(images.resolve({...saved,...draft},{rows:[previewAsset]}).article.imageAssetId,previewAsset.id);
 const bad=cleanPayload({...value,fixture:{...f,venueId:456}});
 assert.equal(bad.fixture.venue,undefined);
 assert.equal(images.context({...bad,...draft}).lighting,'neutral');
});

test('138B: existing neutral report regains exact approved stadium from current matching registration',async()=>{
 const record=candidate(fixture,now);
 const old={...record,...draft,id:'older-ajax-report',status:'published',match:{homeTeam:record.match.homeTeam,awayTeam:record.match.awayTeam,homeScore:record.match.homeScore,awayScore:record.match.awayScore,playedAt:record.match.playedAt}};
 const before=images.resolve(old);
 assert.equal(before.assignment.reason,'approved-neutral-football');
 const repaired=images.recoverReportContext(old,[fixture],now);
 assert.equal(images.resolve(repaired).article.imageAssetId,reportAsset.id);
 assert.equal(repaired.headline,old.headline);
 for(const invalid of [{...fixture,goals:{home:3,away:0}},{...fixture,resultExpiresAt:now-1},{...fixture,neutralVenue:true},{...fixture,competition:'premierleague'},{...fixture,date:'2026-12-01T19:00:00Z'}])
  assert.equal(images.recoverReportContext(old,[invalid],now),old);
 let saved;
 const client={hGetAll:async()=>({}),hSet:async()=>{},get:async()=>JSON.stringify(old),eval:async(_script,options)=>{saved=JSON.parse(options.arguments[1]);return 1;}};
 const visible=await images.migrate(client,[old],{fixtures:[fixture],now});
 assert.equal(saved.match.venueId,fixture.venueId);
 assert.deepEqual(saved.body,old.body);
 assert.equal(visible[0].imageAssetId,reportAsset.id);
 const concurrent={...client,get:async()=>JSON.stringify({...old,headline:'Nieuwe redactionele kop'}),eval:async()=>{throw Error('must not write');}};
 assert.equal((await images.migrate(concurrent,[old],{fixtures:[fixture],now}))[0].imageAssetId,'stadium116-neutral-football');
});


test('141: exact partial registrations can be completed, contradictory metadata cannot',()=>{
 const record=candidate(fixture,now);
 const old={...record,...draft,id:'partial-ajax-report',status:'published'};
 const {venue,venueName,venueId,...withoutVenue}=old.match;
 for(const partial of [
  {...withoutVenue},
  {...withoutVenue,venueId:fixture.venueId},
  {...withoutVenue,venue:{id:fixture.venueId,name:fixture.venue.name}},
  {...withoutVenue,venueName:fixture.venue.name}
 ]){
  const row={...old,match:partial};
  assert.equal(images.resolve(row).assignment.reason,'approved-neutral-football');
  const recovered=images.recoverReportContext(row,[fixture],now);
  assert.equal(images.resolve(recovered).article.imageAssetId,reportAsset.id);
 }
 for(const partial of [
  {...withoutVenue,date:'2026-12-02T18:00:00Z'},
  {...withoutVenue,venueId:999},
  {...withoutVenue,venueName:'Ander stadion'},
  {...withoutVenue,venue:{latitude:10}},
  {...withoutVenue,neutralVenue:true},
  {...withoutVenue,status:'NS'}
 ]){
  const row={...old,match:partial};
  assert.equal(images.recoverReportContext(row,[fixture],now),row);
 }
 assert.equal(images.recoverReportContext(old,[fixture],now),old);
});
