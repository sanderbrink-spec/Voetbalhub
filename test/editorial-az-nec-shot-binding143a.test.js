'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {evidenceIssues}=require('../editorial-facts');
const match={homeTeam:'AZ Alkmaar',awayTeam:'NEC Nijmegen',homeScore:0,awayScore:1,playedAt:'2026-12-13'};
const facts=['AZ Alkmaar – NEC Nijmegen eindigde in 0-1.',
 'Sportmonks registreerde voor AZ Alkmaar 8 en voor NEC Nijmegen 15 bij schoten.',
 'Sportmonks registreerde voor AZ Alkmaar 4 en voor NEC Nijmegen 4 bij schoten op doel.'];
const run=text=>evidenceIssues({headline:'NEC wint van AZ',standfirst:'NEC wint van AZ',body:[text]},facts,match);
test('numbers stay attached to the club and the correct shot metric',()=>{
 assert.deepEqual(run('NEC had 15 schoten tegenover 8 voor AZ Alkmaar.'),[]);
 assert.deepEqual(run('NEC had 4 schoten op doel tegenover 4 voor AZ Alkmaar.'),[]);
 const wrong=run('In dit duel had NEC 15 schoten op doel tegenover 8 voor AZ Alkmaar.');
 assert.equal(wrong.filter(x=>x.startsWith('Wedstrijdstatistiek wijkt af')).length,2);
 assert(run('AZ had 15 schoten tegenover 8 voor NEC.').some(x=>x.includes('az alkmaar')));
 assert(run('NEC Nijmegen had 15 schoten tegenover 4 voor AZ.').some(x=>x.includes('az alkmaar')));
});
