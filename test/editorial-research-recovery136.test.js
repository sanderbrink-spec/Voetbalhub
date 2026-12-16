'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {repairPrimarySentenceBoundaries,reopenPrimaryEvidence136}=require('../scripts/automatic-publication');
const images=require('../image-rotation65');
const now=Date.parse('2026-12-02T18:00:00Z');
const sentence='AZ heeft het contract van de speler verlengd tot de zomer van 2029.';
const doc={url:'https://www.az.nl/inside-az/nieuws/2026/december/simons-verlengt-bij-az',title:'Simons verlengt bij AZ',publishedAt:'2026-12-02T12:00:00Z',text:sentence};
const candidate=text=>({kind:'announcement',primaryAuthority:'club_decision',facts:[{text,evidence:[{source:0,quote:sentence}]}]});
test('136: complete source sentence restores a literal clipped claim, not an invented number',()=>{
 const clipped=candidate('het contract van de speler verlengd tot de zomer van 2029');
 assert.equal(repairPrimarySentenceBoundaries(clipped,[doc],now).facts[0].text,sentence);
 const invented=candidate('het contract van de speler verlengd tot de zomer van 2030');
 assert.deepEqual(repairPrimarySentenceBoundaries(invented,[doc],now),invented);
});
test('136: current official evidence rejection gets one retry, never a published or stale dossier',()=>{
 const job={status:'review',failureStage:'verification',failureCategory:'journalistic_rejection',reason:'claim_evidence_mismatch',urls:[doc.url],attempts:2,checkpoint:'old'};
 const stale={...doc,publishedAt:'2026-11-26T12:00:00Z'};
 assert.equal(reopenPrimaryEvidence136({...job},[stale],now),false);
 assert.equal(reopenPrimaryEvidence136({...job,status:'published'},[doc],now),false);
 assert.equal(reopenPrimaryEvidence136({...job,urls:['https://example.com']},[doc],now),false);
 assert.equal(reopenPrimaryEvidence136(job,[doc],now),true);
 assert.equal(job.status,'pending');
 assert.equal(job.checkpoint,undefined);
 job.status='review';
 assert.equal(reopenPrimaryEvidence136(job,[doc],now),false);
});
test('136: fixture rescheduling is competition news, not an invented preview',()=>{
 const article={headline:'Afgelaste wedstrijden Keuken Kampioen Divisie opnieuw ingepland',standfirst:'De competitie heeft nieuwe speeldata bekendgemaakt.',articleKind:'announcement'};
 assert.equal(images.context(article).category,'competition');
});
test('136: contract signing is assigned contract artwork',()=>{
 const article={headline:'Jonge speler tekent contract bij AZ',standfirst:'De club heeft een overeenkomst gesloten.',articleKind:'announcement'};
 assert.equal(images.context(article).category,'contract');
});

test('136: targeted search falls back to independent official links on empty response or 429',async()=>{
 const {discoverCorroboration}=require('../scripts/editorial-discovery53');
 const indexes=[{url:'https://www.az.nl/inside-az/nieuws/',articlePath:'^/inside-az/nieuws/[0-9]{4}/[^/]+/[^/]+/?$'}];
 const lead={title:'Simons verlengt bij AZ',url:'https://www.vi.nl/nieuws/simons',html:'<a href="https://www.az.nl/inside-az/nieuws/2026/december/simons-verlengt-bij-az">AZ</a><a href="https://example.com/fake">fake</a>'};
 for(const ok of [true,false]){
  const fetcher=async()=>({ok,status:ok?200:429,body:{cancel:async()=>{}}});
  const found=await discoverCorroboration(lead,indexes,fetcher,async()=>JSON.stringify({articles:[]}));
  assert.deepEqual(found,[doc.url]);
 }
});

test('136: official evidence recovery uses the same 72-hour freshness policy as news selection',()=>{
 const job={status:'review',failureStage:'verification',failureCategory:'journalistic_rejection',reason:'claim_evidence_mismatch',urls:[doc.url],attempts:2};
 const at=hours=>({...doc,publishedAt:new Date(now-hours*3600000).toISOString()});
 assert.equal(reopenPrimaryEvidence136({...job},[at(59)],now),true);
 assert.equal(reopenPrimaryEvidence136({...job},[at(73)],now),false);
});
