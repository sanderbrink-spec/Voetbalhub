'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {evidenceIssues}=require('../editorial-facts');
const issues=(headline,standfirst,facts)=>evidenceIssues({headline,standfirst,body:[]},facts);
test('163: require a verified captain, full identity and matching club',()=>{
 const title='Leeds United-kapitein Ampadu reageert';
 const intro='Kapitein Ethan Ampadu ziet kansen.';
 const facts=['Leeds United captain Ethan Ampadu reageert.'];
 assert.deepEqual(issues(title,intro,facts),[]);
 assert.deepEqual(issues(title,intro,['De aanvoerder Ethan Ampadu van Leeds United reageert.']),[]);
 for(const [h,s,f] of [
  [title,intro,['Ethan Ampadu speelt bij Leeds United.']],
  [title,intro,['Leeds United speelt morgen.','De aanvoerder Ethan Ampadu reageert.']],
  [title,intro.replace('Ethan','Jan'),facts],
  [title,intro.replace('Ampadu','Andere'),facts],
  [title.replace('Leeds','Manchester'),intro,facts],
  [title.replace('Ampadu','Andere'),intro,facts]
 ])assert.ok(issues(h,s,f).some(x=>x.startsWith('Controleer namen')));
});
