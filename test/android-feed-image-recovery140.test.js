'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const source = 'android-project/app/src/main/java/nl/voetbalhub/app/';
test('APK bundles only exact approved stadium116 bytes, including neutral cover', () => {
 const gradle = read('android-project/app/build.gradle.kts');
 const manifest = require('../stadium-catalog116.json').assets;
 const included = [...gradle.matchAll(/"([a-z0-9-]+\.webp)" to "([a-f0-9]{64})"/g)];
 assert.ok(included.length >= 1);
 assert.ok(included.some(m => m[1] === 'neutral-football.webp'));
 for (const [,name,sha] of included) {
  const asset = manifest.find(a => a.file === 'public/stadium116/'+name);
  assert.ok(asset);
  assert.equal(asset.approval,'approved');
  assert.equal(asset.sha256,sha);
  assert.equal(asset.brandingAudit115.status,'passed');
  assert.equal(asset.brandingAudit115.assetSha256,sha);
  const bytes = fs.readFileSync(path.join(root,asset.file));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),sha);
 }
 assert.match(gradle,/check\(actualSha == expectedSha\)/);
 assert.match(gradle,/dependsOn\(bundleApprovedStadiumCovers\)/);
});
test('Android source retains rights checks, request identity, bounded timeout and offline hash verification', () => {
 const photos=read(source+'EditorialPhotos.java');
 const http=read(source+'DeadlineHttp.java');
 const feed=read(source+'FeedRepository.java');
 assert.match(photos,/match-rotations65\|article-art69\|news43\|stadium116/);
 assert.match(photos,/if \(!sha\.contentEquals\(actual\)\) return null/);
 assert.match(photos,/ArticleArtwork\.approved\(article\)/);
 assert.match(photos,/view\.setImageResource\(R\.drawable\.veldio_logo\)/);
 assert.match(photos,/if \(view\.getTag\(\) == request && !activity\.isFinishing\(\)\)/);
 assert.match(photos,/attempt < 2/);
 assert.match(photos,/DeadlineHttp\.watch\(connection, 25000\)/);
 assert.match(http,/return get\(address,timeoutMs,limit,7000\)/);
 assert.match(http,/c\.setReadTimeout\(Math\.min\(timeoutMs,readTimeoutMs\)\)/);
 assert.match(feed,/DeadlineHttp\.get\(address,45000,3000000,45000\)/);
 assert.match(feed,/UI\.postDelayed\(slowNotice,12000\)/);
 assert.match(feed,/UI\.postDelayed\(expired,50000\)/);
});
