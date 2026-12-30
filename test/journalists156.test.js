'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-journalists154');
const {AGENTS}=require('../scripts/ten-agent-newsroom101');
const examples=['FC Groningen','PSV','Ajax','Feyenoord','FC Twente','Ajax en PSV in de Eredivisie','Oranje','Ajax doet een bod','PSV zou een bod doen','Clubrecord van AZ'];
test('ten named scouts receive their own assignments and feedback',()=>{
 assert.equal(Object.keys(desk.profiles).length,14);
 assert.equal(AGENTS.length,10);
 AGENTS.forEach((a,i)=>{
  const name=desk.assign({verifiedFacts:[examples[i]]});
  assert.equal(desk.profiles[name].scout,a.id);
  assert.ok(a.name.startsWith(name+' · '));
  assert.ok(desk.brief(name,true).includes(desk.profiles[name].question));
  assert.ok(desk.bylineHtml({status:'published',...desk.credit({status:'approved',payload:{writer155:name}})}).includes('/redactie/'+name.toLowerCase()+'.jpg'));
 });
});
test('both transfer writers reject unsupported signatures',()=>{
 for(const name of ['Sophie','Ruben'])assert.ok(desk.issues(name,{draft:{headline:'Hij heeft getekend.'},verifiedFacts:['Er is een bod.']}).length);
});
