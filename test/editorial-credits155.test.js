'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const desk=require('../editorial-journalists154');
const {fingerprint,cleanPayload}=require('../editorial-drafts');
const {articleEnvelope}=require('../feed-policy');
const fs=require('node:fs');
const android='android-project/app/src/main/';
const reader=fs.readFileSync(android+'java/nl/voetbalhub/app/MainActivity.java','utf8');
for(const name of Object.keys(desk.profiles))test(name+' retains a unique portrait and credit through approval and distribution',()=>{
 const original={writer155:name,draft:{headline:'Transfernieuws'}};
 const payload=cleanPayload(original);
 assert.equal(fingerprint(payload),fingerprint(original));
 assert.notEqual(fingerprint(payload),fingerprint({...original,writer155:name==='Lisa'?'Roy':'Lisa'}));
 const item={status:'published',...desk.credit({status:'approved',payload})};
 const [visible]=articleEnvelope([item]).articles;
 const id=name.toLowerCase();
 assert.equal(visible.journalistId,id);
 assert.equal(visible.specialism,desk.profiles[name].beat);
 assert.equal(visible.author,name+' · AI-journalist bij Veldio');
 assert.ok(reader.includes('case "'+id+'":\n                name="'+name+'"; image=R.drawable.veldio_'+id+';'));
 assert.ok(fs.statSync(android+'res/drawable-nodpi/veldio_'+id+'.jpg').size>1000);
});
test('unassigned, invalid, unapproved or legacy articles do not become named stories',()=>{
 for(const writer155 of [null,undefined,'__proto__','Lisa ','roy',['Roy'],'constructor']){
  const payload=cleanPayload({writer155,author:'Lisa',journalistId:'lisa',articleKind:'preview'});
  assert.equal(payload.writer155,undefined);
  assert.deepEqual(desk.credit({status:'approved',payload}),{author:'Veldio Redactie'});
 }
 assert.deepEqual(desk.credit({status:'draft',payload:{writer155:'Roy'}}),desk.credit(null));
 assert.ok(reader.includes('"column".equals(article.optString("type"))'));
 assert.ok(reader.indexOf('addJournalistCard(page,article);')<reader.indexOf('TextView sources = EditorialPhotos.sources'));
});
test('web portraits require an exact id and matching byline',()=>{
 for(const writer155 of Object.keys(desk.profiles)){
  const item={status:'published',...desk.credit({status:'approved',payload:{writer155}})};
  assert.ok(desk.bylineHtml(item).includes('/redactie/'+item.journalistId+'.jpg'));
  assert.ok(fs.existsSync(desk.portraitPath(item.journalistId)));
  assert.equal(desk.bylineHtml({...item,type:'column'}),'');
  assert.equal(desk.bylineHtml({...item,author:'Veldio Redactie'}),'');
 }
 assert.equal(desk.portraitPath('../server.js'),null);
 assert.equal(desk.bylineHtml({status:'published'}),'');
});
