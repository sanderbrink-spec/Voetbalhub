'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {diagnostic,reviewRequest}=require('./feedback');
const draft={headline:'Club A wint van Club B',standfirst:'Club A won de wedstrijd met 1-0.',body:['De wedstrijd eindigde in 1-0.']};
const facts=['Club A won met 1-0.','Speler X scoorde in minuut 40.'];
const review={approved:false,scores:{journalism:80,reliability:100,originality:85,nationalValue:80,actuality:90,diversity:90},issues:[]};
const finding={dimension:'journalism',location:'body.0',quote:'eindigde in 1-0',problem:'Herhaalt de intro.',action:'Gebruik de bewezen doelpuntenmaker en minuut.',factIds:['F2']};
test('an unexplained low score is not actionable and cannot become approval',()=>{
 const d=diagnostic(review,draft,facts);
 assert.deepEqual(d.missing,['journalism']);assert.equal(d.actionable,false);
 assert.equal(d.approvalUnchanged,true);assert.equal(review.approved,false);
});
test('require an exact manuscript excerpt and only known evidence IDs',()=>{
 for(const f of [{...finding,quote:'verzonnen passage'},{...finding,factIds:['F99']},{...finding,location:'headline'},{...finding,action:''}]){
 assert.equal(diagnostic({...review,editorialFindings:[f]},draft,facts).actionable,false);
 }
 const d=diagnostic({...review,editorialFindings:[finding]},draft,facts);
 assert.equal(d.actionable,true);assert.deepEqual(d.findings,[finding]);assert.equal(review.scores.journalism,80);
});
test('diagnosis cannot conceal a second failing dimension',()=>{
 const d=diagnostic({...review,scores:{...review.scores,reliability:89},editorialFindings:[finding]},draft,facts);
 assert.deepEqual(d.missing,['reliability']);assert.equal(d.actionable,false);
});
test('diagnosis request preserves the original verdict and enumerates evidence',()=>{
 const messages=reviewRequest(draft,facts,review);
 const input=JSON.parse(messages[1].content);
 assert.equal(input.previousReview.approved,false);assert.equal(input.facts[1].id,'F2');
 assert.match(messages[0].content,/verander geen eerdere score/);
});
