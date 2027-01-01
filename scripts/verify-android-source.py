"""Verify the versioned recovery source and the assets inside its compiled APK."""
from pathlib import Path
import hashlib,json,os,sys,zipfile
root=Path('android-project')
p=json.loads((root/'source-provenance.json').read_text())
def digest(data):return hashlib.sha256(data).hexdigest()
expected=set(p['files'])
actual={str(f.relative_to(root)) for f in root.rglob('*') if f.is_file() and not any(x in f.relative_to(root).parts for x in ('build','.gradle')) and f.name not in ('source-provenance.json','local.properties')}
assert actual==expected, f'Android source file set changed: {actual ^ expected}'
for name,sha in p['files'].items():
 assert digest((root/name).read_bytes())==sha, f'Android source differs from approved recovery: {name}'
assert p['asset_count']==len(p['assets'])
updated165={'assets/contact.html','assets/home-features.html','assets/match-preview.html','assets/stadium.html'}
assert set(p['phase165_restyled_legacy'])==updated165
for name,sha in p.get('phase45_assets',{}).items():
 if name in updated165:
  assert p['phase165_restyled_legacy'][name]==p['assets'][name]
  continue
 if name not in p.get('phase46_changed_assets',[])+p.get('phase49_changed_assets',[])+p.get('phase50_changed_assets',[])+p.get('phase51_changed_assets',[])+p.get('phase52_changed_assets',[]):assert p['assets'].get(name)==sha, f'Unplanned premium asset change: {name}'
for name,sha in p['assets'].items():
 assert digest((root/'app/src/main'/name).read_bytes())==sha, f'Phase43 asset mismatch: {name}'
generated=p.get('phase140_generated_assets',{})
assert len(generated)==13
catalog=json.loads(Path('stadium-catalog116.json').read_text())['assets']
reviewed={a['file'].replace('public/','assets/',1):a['sha256'] for a in catalog if a['approval']=='approved' and a.get('brandingAudit115',{}).get('status')=='passed' and a['brandingAudit115']['assetSha256']==a['sha256']}
assert generated==reviewed, 'Generated covers must equal the exact reviewed catalogue'
for name,sha in generated.items():
 assert digest(Path(name.replace('assets/','public/',1)).read_bytes())==sha, f'Generated cover source mismatch: {name}'
main=(root/'app/src/main/java/nl/voetbalhub/app/MainActivity.java').read_text()
assert 'VeldioChrome.install(this)' in main
assert 'PremiumDesign40.polish' in main
if len(sys.argv)>1:
 apk=Path(sys.argv[1])
 with zipfile.ZipFile(apk) as z:
  apk_assets=set(n for n in z.namelist() if n.startswith('assets/') and not n.endswith('/'))
  expected_assets=set(p['assets'])|set(generated)
  additional_assets=apk_assets-expected_assets
  missing_assets=expected_assets-apk_assets
  # AGP inserts dexopt baseline profiles in signed release APKs; they are generated
  # Android metadata, not user-controlled premium assets. All premium assets must
  # still match the approved provenance byte-for-byte.
  allowed_generated={'assets/dexopt/baseline.prof','assets/dexopt/baseline.profm'}
  if missing_assets or additional_assets-allowed_generated:
   raise AssertionError(f'APK asset set changed; missing={sorted(missing_assets)}, extra={sorted(additional_assets)}')
  for name,sha in {**p['assets'],**generated}.items():assert digest(z.read(name))==sha, f'APK asset mismatch: {name}'
 p.update(source_commit=os.environ.get('GITHUB_SHA','local'),apk_sha256=digest(apk.read_bytes()),legacy_archive_fallback=False)
 Path('Veldio-build-provenance.json').write_text(json.dumps(p,indent=2)+'\n')
print('PASS: versioned premium Android source and all versioned premium assets' + ('; compiled APK verified' if len(sys.argv)>1 else ''))
