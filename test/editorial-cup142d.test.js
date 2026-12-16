'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {partnerDocuments}=require('../scripts/automatic-publication');
const az={url:'https://www.az.nl/inside-az/nieuws/2026/december/liveblog-hsv-hoek-az',
 title:'AZ bereikt volgende ronde Eurojackpot KNVB Beker',text:'AZ wint bij HSV Hoek in de tweede ronde van de Eurojackpot KNVB Beker.'};
const ref={url:'https://www.eurojackpotknvbbeker.nl/nieuws/eurojackpot-knvb-beker/marc-nagtegaal-fluit-psv-vitesse-tweede-ronde-eurojackpot-knvb-beker',
 title:'Marc Nagtegaal fluit PSV - Vitesse in tweede ronde Eurojackpot KNVB Beker',text:'PSV ontmoet Vitesse in de tweede ronde van de Eurojackpot KNVB Beker.'};
test('142D: cup sponsor, competition and round do not connect unrelated fixtures',()=>{
 assert.deepEqual(partnerDocuments(az,[ref]),[]);
 assert.deepEqual(partnerDocuments(ref,[az]),[]);
});
test('142D: independent reports with shared event details remain eligible',()=>{
 const club={...az,title:'Parrott beslist bekerduel bij Hoek',text:'Parrott beslist bekerduel bij Hoek met kopbal na rust.'};
 const partner={...ref,title:'Parrott beslist met kopbal bij Hoek',text:club.text};
 assert.deepEqual(partnerDocuments(club,[ref,partner]),[partner]);
});
for(const [kind,expected] of [['match_report','full'],['preview','empty']]){
 test('142D: '+kind+' requires approved stadium occupancy, including final preflight',()=>{
  const {preflightArtwork}=require('../scripts/automatic-publication');
  const group=kind==='preview'?{clubPreview:{fixture:{id:'1'}}}:{matchRecord:{articleKind:kind}};
  const approved=imageReview=>preflightArtwork(group,{kind},'test',()=>({article:{imageReview}})).approved;
  assert.equal(approved({stadiumOccupancy:expected}),true);
  assert.equal(approved({stadiumOccupancy:expected==='full'?'empty':'full'}),false);
  assert.equal(approved({neutralFootballIllustration:true,stadiumOccupancy:expected}),false);
  assert.equal(approved(undefined),false);
 });
}
test('142D: both writer and revision avoid standalone numeric paragraphs',()=>{
 const guide=require('../editorial-match-guidance133');
 for(const articleKind of ['match_report','score_update']){
  const record={articleKind,verifiedFacts:['a','b','c','d','e']};
  for(const prompt of [guide.writingPrompt(record),guide.revisionPrompt(record)]){
   assert.doesNotMatch(prompt,/of TWEE indien|Een tweede alinea mag alleen een relevante vergelijking/);
   assert.match(prompt,/Zonder zo’n zin vervalt de statistiek/);
  }
 }
});
