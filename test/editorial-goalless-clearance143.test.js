'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {candidate,matchesRegistration}=require('../editorial-match55');
const {attach,currentNarrativeReceipt}=require('../editorial-match-evidence122');
const {writerPacket}=require('../editorial-match-guidance133');
const now=Date.parse('2026-12-12T19:58:00Z');
const fixture={id:'sm-101',competition:'premierleague',status:'FT',date:'2026-12-12T15:00:00Z',round:'Speelronde 15',
 home:{name:'Liverpool'},away:{name:'Leeds United'},goals:{home:0,away:0},halfTime:{home:0,away:0},
 resultSource:'Sportmonks Football API',resultExpiresAt:now+60000,verifiedStats:{shots:{home:15,away:10}}};
const record=candidate(fixture,now);
const doc={url:'https://www.liverpoolfc.com/news/match-report-liverpool-0-0-leeds-united-premier-league',
 title:'Match report: Liverpool draw with Leeds United',publishedAt:'2026-12-12T16:59:00Z',
 text:'First half. Both teams reached the break with no goals or decisive incidents to report for this test. Second half. Jayden Bogle created a chance with a cross. A defender had to produce a clearance off the line after Bogle drove forward and bundled an effort on target. The remaining shots failed to find a way into the net.'};
test('goalless result stays compact and gets a verified non-statistical angle',()=>{
 const enriched=attach(record,doc,now);
 assert.equal(enriched.articleKind,'score_update');
 assert.equal(enriched.verifiedFacts.at(-1),'Volgens het officiële clubverslag werd een poging van Jayden Bogle van de lijn gehaald.');
 assert.equal(writerPacket(enriched).compactNewsAssignment.angle,'geverifieerde_redding_op_de_lijn');
 assert.equal(matchesRegistration(enriched,[fixture],now),true);
});
test('wrong report, uncertain play, other scorer, early publication or different date never upgrades a dossier',()=>{
 for(const patch of [
 {url:doc.url.replace('liverpoolfc.com','unrelated.example')},
 {url:doc.url.replace('leeds-united','tottenham-hotspur')},
 {title:doc.title.replace('Leeds United','Leeds United Women')},
 {publishedAt:'2026-12-11T16:59:00Z'},{publishedAt:'2026-12-12T15:05:00Z'},
 {text:doc.text.replace('had to produce','nearly managed to produce')},
 {text:doc.text.replace('after Bogle','after James')},
 {text:doc.text.replace('Jayden Bogle created','Jayden Bogle and Fred Bogle created')},
 {text:doc.text.replace('Second half','Before the break')},
 ])assert.equal(attach(record,{...doc,...patch},now),null,JSON.stringify(patch));
});
test('submit receipt is checked against a new first-party read without trusting the submitted prose',async()=>{
 const enriched=attach(record,doc,now);
 const noProof=await currentNarrativeReceipt(enriched,async()=>({...doc,text:doc.text.replace('after Bogle','after James')}));
 assert(!matchesRegistration(noProof,[fixture],now));
 const proof=await currentNarrativeReceipt(enriched,async url=>{assert.equal(url,doc.url);return doc;});
 assert(matchesRegistration(proof,[fixture],now));
});
