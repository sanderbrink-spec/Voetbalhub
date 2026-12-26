'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const root=path.join(__dirname,'../android-project/app/src/main/java/nl/voetbalhub/app');
const read=name=>fs.readFileSync(path.join(root,name+'.java'),'utf8');

test('Android cache clock and preview deadlines use absolute time',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'veldio-clock-'));
 try {
  const file=path.join(dir,'nl/voetbalhub/app/ClockCheck.java');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,read('FeedExpiry').replace('final class FeedExpiry',`
class ClockCheck {
 public static void main(String[] args) {
  long now=java.time.Instant.parse("2026-12-26T19:00:00Z").toEpochMilli();
  long limit=12L*3600000;
  assert FeedExpiry.fresh(now-limit+1,now,limit);
  assert !FeedExpiry.fresh(now-limit,now,limit);
  assert !FeedExpiry.fresh(now+1,now,limit);
  assert !FeedExpiry.fresh(0,now,limit);
  assert FeedExpiry.deadline("2026-12-26T20:00:00+01:00")==now;
  assert FeedExpiry.deadline("2026-12-26T19:00:00.001Z")==now+1;
  assert FeedExpiry.deadline("2026-02-30T19:00:00Z")==0;
  assert FeedExpiry.deadline("2026-12-26T19:00:00")==0;
  assert FeedExpiry.deadline(null)==0;
 }
}
final class FeedExpiry`));
  execFileSync('java',['-ea','-Duser.timezone=America/New_York',file],{timeout:30000});
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('Android revalidates stored articles and keeps original cache age when a preview expires',()=>{
 const repo=read('FeedRepository');
 assert.match(repo,/PublicationPolicy\.articleFeed\(stored\)/);
 assert.match(repo,/install\(FeedVisibility\.filter\(approved\),cachedAt\)/);
 assert.match(repo,/install\(FeedVisibility\.filter\(previous\),snapshotAt\)/);
 assert.match(repo,/result\.put\("imagePolicyVersion",raw\.getInt\("imagePolicyVersion"\)\)/);
 assert.match(read('FeedVisibility'),/deadline\(a\)>System\.currentTimeMillis\(\)/);
});
