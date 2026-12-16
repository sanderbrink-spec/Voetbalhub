'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const register=require('../editorial-fact-register142');
const guide=require('../editorial-match-guidance133');
test('canonical facts retain original order and references',()=>{
 const facts=Object.freeze(['a','b','a']);
 assert.deepEqual(register.factCards(facts),[{id:'F1',index:0,text:'a'},{id:'F2',index:1,text:'b'},{id:'F3',index:2,text:'a'}]);
 assert.deepEqual(register.factCards(null),[]);
});
test('match writer maps retained facts to full independent review references',()=>{
 const facts=Object.freeze(['PSV – Inter eindigde in 2-1.','Sportmonks registreerde voor PSV 7 en voor Inter 2 bij schoten.','Ruststand 0-1.','Sportmonks registreerde voor PSV 5 en voor Inter 3 bij hoekschoppen.','Een afzonderlijk bewezen contextfeit.']);
 const record={articleKind:'score_update',match:{homeTeam:'PSV',awayTeam:'Inter',homeScore:2,awayScore:1},verifiedFacts:facts};
 const packet=guide.writerPacket(record);
 assert.deepEqual(packet.verifiedFacts,[facts[0],facts[1],facts[2],facts[4]]);
 assert.deepEqual(packet.writerFactMap,[{writerFactId:'F1',reviewFactId:'F1'},{writerFactId:'F2',reviewFactId:'F2'},{writerFactId:'F3',reviewFactId:'F3'},{writerFactId:'F4',reviewFactId:'F5'}]);
 const noStats=guide.writerPacket(record,'statistiekenlijst');
 assert.deepEqual(noStats.verifiedFacts,[facts[0],facts[2],facts[4]]);
 assert.deepEqual(noStats.writerFactMap,[{writerFactId:'F1',reviewFactId:'F1'},{writerFactId:'F2',reviewFactId:'F3'},{writerFactId:'F3',reviewFactId:'F5'}]);
 assert.equal(noStats.verifiedScoreContext.halfTime.factId,'F2');
 assert.equal(noStats.verifiedScoreContext.halfTime.leadingTeam,'Inter');
 assert.match(guide.revisionPrompt(record),/writerFactMap/);
 assert.equal(facts.length,5);
});
test('review ledger preserves original IDs and excludes unsupported quotes',()=>{
 const docs=[{text:'exact evidence from source one.'},{text:'other evidence from source two.'}];
 const candidate={facts:[{text:'first',evidence:[{source:0,quote:'exact evidence from source one.'}]},{text:'unsupported',evidence:[{source:0,quote:'not present'},{source:5,quote:'made up'}]},{text:'third',evidence:[{source:1,quote:'other evidence from source two.'}]}]};
 const ledger=register.independentReviewEvidenceLedger(candidate,docs,(text,quote)=>text.includes(quote));
 assert.deepEqual(ledger.map(x=>x.id),['F1','F3']);
 assert.deepEqual(ledger[1].citations,[{sourceIndex:1,quote:'other evidence from source two.'}]);
});
