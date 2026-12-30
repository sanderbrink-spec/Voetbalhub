'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-desk-model');
const research=require('../editorial-research148');
test('different headlines pair a named appointment, not same owner, unrelated event or RSS evidence',()=>{
 const a={title:'Christian Titz nieuwe hoofdtrainer N.E.C.',text:'',url:'a'};
 const b={title:'Ook de trainer vertrekt',text:'Christian Titz verlaat zijn club.',url:'b'};
 const c={title:'Christian Titz loopt blessure op',url:'c'};
 assert.deepEqual(research.partners(a,[{...b,url:'a'},b,c],[],url=>url),[b]);
 const now=Date.now(),tip={publisher:'vi',title:a.title,publishedAt:new Date(now).toISOString()};
 assert.equal(research.tips(a,[tip,tip,{...tip,publisher:'vp'},{...tip,publisher:'fake'}],now),2);
 assert.equal(research.tips(a,[tip],now+37*36e5),0);
});
test('distinguish shots on target from attempts and reject invented finish',()=>{
 const issue=body=>desk.matchNarrativeIssues({articleKind:'score_update',match:{homeTeam:'AZ',awayTeam:'NEC'},verifiedFacts:['Sportmonks registreerde voor AZ 4 en voor NEC 4 bij schoten op doel.'],draft:{body:['Linssen scoorde. '+body]}});
 assert.ok(issue('NEC had 15 schoten op doel.').length);
 assert.ok(issue('Hij kopte raak.').length);
 assert.deepEqual(issue('Beide clubs hadden vier schoten op doel.'),[]);
});
test('only approved full night images for each home stadium, no cross-assignment',()=>{
 const rows=require('../stadium-catalog148.json').assets;
 require('../image-library49').validate(rows);
 for(const [i,row] of rows.entries()){
  const match={date:'2026-12-29T19:30:00Z',homeTeam:row.clubs[0],awayTeam:i?'Brighton & Hove Albion':'Leeds United',venue:{id:i?281313:199,name:row.subject,latitude:i?51.6:53.74,longitude:i?-0.06:-0.36},status:'FT'};
  const probe=m=>require('../image-rotation65').resolve({articleKind:'match_report',category:'Premier League',matchId:i?'sm-19722024':'sm-19722028',match:m},{rows}).article;
  assert.equal(probe(match)?.imageReview?.assetSha256,row.sha256);
  assert.ok(!probe({...match,date:'2026-06-01T13:00:00Z'}));
  assert.ok(!probe({...match,venue:{...match.venue,name:'Elders'}}));
 }
});
