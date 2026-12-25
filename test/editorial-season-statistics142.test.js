'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {unsupportedNewsResult,corroborationPriority}=require('../scripts/editorial-discovery53');
const doc={
 url:'https://eredivisie.nl/nieuws/terugblik-eerste-seizoenshelft-2026/',
 title:'Eredivisie op kerstrapport: historisch aantal doelpunten',
 text:'De cijfers over de eerste seizoenshelft laten gemiddeld 3,64 doelpunten per wedstrijd zien.'
};
test('season aggregates can be researched only with the full organiser document',()=>{
 assert.equal(unsupportedNewsResult(doc.title,false,doc),false);
 assert.equal(corroborationPriority(doc),0);
 assert.equal(unsupportedNewsResult(doc.title),true);
 assert.equal(unsupportedNewsResult('Twee doelpunten',false,doc),true);
});
test('match signals, incomplete statistics and unrelated publishers remain excluded',()=>{
 for(const patch of [
  {url:'https://eredivisie.nl.example.org/nieuws/cijfers/'},
  {url:'https://eredivisie.nl/video/cijfers/'},
  {url:'https://www.ajax.nl/artikelen/overzicht/'},
  {text:'Een terugblik op de eerste seizoenshelft.'},
  {text:'Een mooi doelpuntengemiddelde.'},
  {title:'Eredivisie: twee doelpunten in Amsterdam'},
  ...['zege','liveblog','samenvatting','3–1','wedstrijdverslag','wint','vrouwen'].map(word=>({title:doc.title+' '+word}))
 ]){
  const row={...doc,...patch};
  assert.equal(unsupportedNewsResult(row.title,false,row),true);
  assert.equal(corroborationPriority(row),-1);
 }
 assert.equal(unsupportedNewsResult('Twee doelpunten',true),false);
});
