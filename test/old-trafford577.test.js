'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const library = require('../image-library49');
const {readCandidate} = require('../stadium-review78');
const {allowedForMatch} = require('../stadium-venue74');
const {lighting} = require('../stadium-selection116');
const rows = require('../stadium-intake577.json').assets;

for (const [category, occupancy, status] of [['preview','empty','NS'], ['report','full','FT']]) {
  test('Old Trafford 27 december 2026: ' + category, () => {
    const id = 'veldio-manchesterunited-' + category + '-night';
    const asset = rows.find(row => row.id === id);
    assert.ok(asset);
    library.validate([asset]);
    const light = lighting({date:'2026-12-27T16:30:00Z', venue:{latitude:53.463,longitude:-2.291}});
    assert.equal(light, 'night');
    assert.equal(asset.sceneDaypart, light);
    assert.equal(asset.stadiumOccupancy, occupancy);
    const ctx = {category, clubs:['Manchester United','Nottingham Forest'],
      competition:'Premier League', stadiumIdentity:'venue:oldtrafford',
      lighting:light, daypart:light, fixtureStatus:status};
    assert.equal(allowedForMatch(asset, ctx), true);
    assert.equal(allowedForMatch(asset, {...ctx, clubs:[...ctx.clubs].reverse()}), false);
    assert.equal(allowedForMatch(asset, {...ctx, stadiumIdentity:'venue:anfield'}), false);
    assert.equal(allowedForMatch(asset, {...ctx, category:category==='preview'?'report':'preview'}), false);
    assert.equal(asset.approval, 'pending');
    assert.equal(readCandidate(id).status, 200);
    assert.equal(library.choose(ctx, [asset]), null);
    for (const live of [require('../image-library49.json'), require('../stadium-catalog116.json')]) {
      assert.equal(live.assets.some(row => row.id === id || row.sha256 === asset.sha256), false);
    }
  });
}
