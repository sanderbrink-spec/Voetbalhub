'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {group,view}=require('../android-ui/assets/regional-news');
const article={id:'a',status:'published',match:{homeTeam:'AZ Alkmaar',awayTeam:'NEC Nijmegen'}};

test('regional: match feed names, remove archives and count each article only once per province',()=>{
 const groups=group([article,article,{...article,id:'b',feedState:'archived'},{...article,id:'c',status:'draft'}]);
 assert.deepEqual(groups.get('Noord-Holland'),[article]);
 assert.deepEqual(groups.get('Gelderland'),[article]);
 assert.equal([...groups.values()].flat().length,2);
 assert.equal(group([{...article,match:{homeTeam:'AZ',awayTeam:'Ajax'}}]).get('Noord-Holland').length,1);
 assert.equal((view([],null,()=> '').match(/data-province="/g)||[]).length,12);
});

test('regional: Android and web use the same province module',()=>{
 const read=p=>fs.readFileSync(require('node:path').join(__dirname,'..',p,'assets/regional-news.js'),'utf8');
 assert.equal(read('android-ui'),read('android-project/app/src/main'));
});
