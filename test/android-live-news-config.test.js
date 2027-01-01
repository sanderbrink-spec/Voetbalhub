'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const root=path.join(__dirname,'..');

const read=relative=>fs.readFileSync(path.join(root,relative),'utf8');
const activityPath='android-project/app/src/main/java/nl/voetbalhub/app/MainActivity.java';
const feedPath='android-project/app/src/main/java/nl/voetbalhub/app/FeedRepository.java';

test('Android news API base URL points at the actual Render production service',()=>{
 const activity=read(activityPath);
 assert.match(activity,/EDITORIAL_API_URL\s*=\s*"https:\/\/voetbalhub-redactie\.onrender\.com"/);
 assert.doesNotMatch(activity,/voetbalhub-redactie-api\.onrender\.com/);
});

test('FeedRepository normalizes API base URL to public GET /articles',()=>{
 const feed=read(feedPath);
 assert.match(feed,/endpoint=root\.endsWith\("\/articles"\)\?root:root\+"\/articles"/);
 assert.match(feed,/DeadlineHttp\.get\(address,/);
 assert.match(feed,/endpoint="https:\/\/voetbalhub-redactie\.onrender\.com\/articles"/);
});

test('Signed Android build version and source checksums match current package',()=>{
 const source=JSON.parse(read('android-project/source-provenance.json'));
 const gradle=read('android-project/app/build.gradle.kts');
 const workflow=read('.github/workflows/build.yml');
 for(const file of [activityPath,feedPath]){
  const name=file.replace(/^android-project\//,'');
  const actual=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');
  assert.equal(source.files[name],actual, file+' provenance hash');
 }
 assert.match(gradle,/versionCode\s*=\s*116/);
 assert.match(gradle,/versionName\s*=\s*"4\.76"/);
 assert.match(workflow,/versionCode='116'\.\*versionName='4\.76'/);
 assert.match(workflow,/name: Veldio-76/);
});

test('Nieuws is de startpagina en behoudt alle redactionele artikelen',()=>{
 const activity=read(activityPath);
 const panel=read('android-project/app/src/main/java/nl/voetbalhub/app/FeedPanel.java');
 assert.ok(activity.includes('private void showHome39(){active="Voor jou";articleDisplayLimit=20;buildChips();showNews();}'));
 assert.ok(activity.includes('new FeedPanel(this,active,false,this::showEditorialArticle,0,3)'));
 assert.ok(activity.includes('new FeedPanel(this,active,false,this::showEditorialArticle,3,60)'));
 assert.ok(activity.includes('new MatchStrip40(this'));
 assert.ok(panel.includes('presentationIndex<startIndex'));
 assert.ok(activity.includes('addMoreFeature(list,"Video"'));
 assert.ok(activity.includes('addMoreFeature(list,"Column"'));
 assert.ok(activity.includes('addMoreFeature(list,"Clubquiz"'));
});


test('Veldio bundles the approved compact competition and match UI',()=>{
 const fixtures=read('android-project/app/src/main/assets/destinations39.html');
 const predictions=read('android-project/app/src/main/assets/predictions49.html');
 const style=read('android-project/app/src/main/assets/veldio-ui86.css');
 assert.match(fixtures,/\['championsleague','CL','Champions League'\]/);
 assert.match(fixtures,/\['europaleague','EL','Europa League'\]/);
 assert.match(fixtures,/\['conferenceleague','UCL','UEFA Conference League'\]/);
 assert.match(fixtures,/match-filter86/);
 assert.match(fixtures,/team87-home/);
 assert.doesNotMatch(fixtures,/Veldio versie 4\.71/);
 assert.match(fixtures,/href="magazine165\.css"/);
 assert.doesNotMatch(predictions,/Veldio versie 4\.71/);
 assert.match(predictions,/href="magazine165\.css"/);
 assert.match(style,/grid-template-columns:minmax\(0,1fr\) minmax\(72px,80px\) minmax\(0,1fr\)/);
});

test('Feed startup reuses only a bounded approved snapshot, keeping rows through network outages',()=>{
 const feed=read(feedPath);
 const panel=read('android-project/app/src/main/java/nl/voetbalhub/app/FeedPanel.java');
 assert.match(feed,/CACHE_MAX_AGE_MS=12L\*60\*60\*1000/);
 assert.match(feed,/restoreApprovedSnapshot\(\)/);
 assert.match(feed,/ArticleArtwork\.feedApproved\(stored\)/);
 assert.match(feed,/\.putString\(CACHE_KEY,snapshot\.toString\(\)\)/);
 assert.match(feed,/DeadlineHttp\.get\(address,45000,3000000,45000\)/);
 assert.doesNotMatch(feed,/snapshot=null;if\(pending!=null\)/);
 assert.doesNotMatch(feed,/snapshot=data==null\?new JSONObject\(\)/);
 assert.match(panel,/Verbinding tijdelijk onderbroken/);
});

test('Magazine launcher, offline screens and native profile use the same brand',()=>{
 const base='android-project/app/src/main/';
 const activity=read(activityPath);
 assert.match(read(base+'AndroidManifest.xml'),/android:icon="@mipmap\/ic_launcher"/);
 assert.match(read(base+'res/values/colors.xml'),/vh_green">#69F9AF/);
 assert.match(read(base+'res/values-v31/themes.xml'),/android:windowSplashScreenAnimatedIcon.*ic_launcher_foreground/);
 assert.doesNotMatch(activity,/intro_veldio_portrait|R\.drawable\.veldio_logo/);
 assert.match(activity,/Magazine\.Mark\("logo",C.GREEN\)/);
 for(const page of ['destinations39','match-strip50','predictions49','personal-hub','clubquiz']){
  assert.ok(read(base+'assets/'+page+'.html').includes('href="magazine165.css"'),page);
 }
 const css=read(base+'assets/magazine165.css');
 assert.ok(css.includes('#080f1f')&&css.includes('#69f9af'));
});
