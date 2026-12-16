'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const F=require('../sportmonks-form139'),M=require('../editorial-match55');
const now=Date.parse('2026-12-03T20:00:00Z'),revision=138;
function season(){
 const rows=[];let id=0;
 for(let h=1;h<=18;h++)for(let a=1;a<=18;a++)if(h!==a){
  const recent=h===1&&a<=12;
  rows.push({id:'sm-'+(++id),competition:'eredivisie',resultSource:'Sportmonks Football API',regularTimeFinal:recent,status:recent?'FT':'NS',
   date:new Date(recent?now-(13-a)*86400000:now+(id+1)*86400000).toISOString(),
   home:{id:'sm-'+h,name:h===1?'Ajax':'Club '+h},away:{id:'sm-'+a,name:'Club '+a},round:'Speelronde 11',
   goals:recent?{home:0,away:1}:{home:null,away:null},halfTime:recent?{home:0,away:0}:undefined,resultExpiresAt:now+3600000});
 }
 const target=rows.find(f=>f.home.id==='sm-1'&&f.away.id==='sm-12');
 return {target,snapshot:{sourceDetails:{name:'Sportmonks Football API',eventParserRevision:revision},rightsExpiresAt:now+3600000,fixtures:rows}};
}
test('139A exact eleven-game league streak from a complete schedule, without future results',()=>{
 const {target,snapshot}=season();
 const [enriched]=F.enrichRecent([target],snapshot,now,revision);
 assert.deepEqual(enriched.verifiedForm139.home,{kind:'winless',count:11});
 const record=M.candidate(enriched,now);
 assert.ok(record.verifiedFacts.some(f=>f.includes('Ajax heeft 11 wedstrijden op rij niet gewonnen in de Eredivisie')));
 assert.equal(M.matchesRegistration(record,[enriched],now),true);
 assert.equal(M.matchesRegistration({...record,verifiedFacts:record.verifiedFacts.map(f=>f.replace('11 wedstrijden','12 wedstrijden'))},[enriched],now),false);
 assert.equal(M.matchesRegistration(record,[target],now),false);
 assert.equal(M.matchesRegistration(M.candidate(target,now),[enriched],now),true);
});
test('139A refuse incomplete, expired, wrong score and unresolved earlier fixtures',()=>{
 const {target,snapshot}=season();
 for(const altered of [{...snapshot,fixtures:snapshot.fixtures.slice(1)},{...snapshot,rightsExpiresAt:now-1},{...snapshot,fixtures:snapshot.fixtures.map((f,i)=>i===0?{...f,status:'AWAITING'}:f)}])
  assert.equal(F.enrichRecent([target],altered,now,revision)[0].verifiedForm139,undefined);
 assert.equal(F.enrichRecent([{...target,goals:{home:2,away:1}}],snapshot,now,revision)[0].verifiedForm139,undefined);
});
