'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {europeanDeskPriority,scheduleEditorialGroups,selectionMix}=require('../scripts/editorial-selection142');
const now=Date.parse('2026-12-11T19:00:00Z');
const group=(id,url,extra={})=>Object.assign([{title:id}],{matchRecord:{matchId:id,sources:[{url}],publishedAt:new Date(now-3600000).toISOString(),category:'Champions League',match:{homeTeam:'PSV',awayTeam:'Inter'},...extra}});
const sm='https://www.sportmonks.com/football-api/';
test('interleaves news and matches without mutating either input',()=>{
 const n1=[{title:'news 1'}],n2=[{title:'news 2'}],m1=group('sm-1',sm),m2=group('sm-2',sm),m3=group('sm-3',sm);
 const news=Object.freeze([n1,n2]),matches=Object.freeze([m1,m2,m3]);
 assert.deepEqual(scheduleEditorialGroups(news,matches),[n1,m1,n2,m2,m3]);
 assert.deepEqual(selectionMix(scheduleEditorialGroups(news,matches)),{total:5,news:2,match:3});
});
test('Sportmonks probe excludes unrelated news and unverified provenance',()=>{
 const valid=group('sm-42',sm),wrong=group('sm-43','https://other.example/'),wrongId=group('fd-cl-42',sm);
 assert.deepEqual(scheduleEditorialGroups([[{title:'news'}]],[wrong,wrongId,valid],{sportmonksOnly:true}),[valid]);
 assert.deepEqual(scheduleEditorialGroups([],[],{sportmonksOnly:true}),[]);
});
test('European priority is time bounded and privileges Dutch teams',()=>{
 assert.equal(europeanDeskPriority(group('sm-1',sm),now),2);
 assert.equal(europeanDeskPriority(group('sm-2',sm,{match:{homeTeam:'Inter',awayTeam:'Dortmund'}}),now),1);
 for(const extra of [{category:'Eredivisie'},{publishedAt:new Date(now-25*3600000).toISOString()},{publishedAt:new Date(now+1000).toISOString()},{publishedAt:'invalid'}]){
  assert.equal(europeanDeskPriority(group('sm-3',sm,extra),now),0);
 }
 assert.equal(europeanDeskPriority([],now),0);
});
test('empty route remains observable without assuming publication',()=>{
 assert.deepEqual(selectionMix([]),{total:0,news:0,match:0});
 assert.deepEqual(selectionMix([[{title:'news'}]]),{total:1,news:1,match:0});
});
