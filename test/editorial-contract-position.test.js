'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {evidenceIssues}=require('../editorial-facts');
test('contracttekst vereist een geverifieerde spelerspositie',()=>{
 const draft={standfirst:'Aanvaller Jip Meilink tekent een contract.'};
 const facts=['Verdediger Jip Meilink tekent een contract.'];
 assert.ok(evidenceIssues(draft,facts).some(issue=>issue.includes('Spelerspositie')));
 assert.deepEqual(evidenceIssues({standfirst:facts[0]},facts),[]);
});
