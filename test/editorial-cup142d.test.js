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
