'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {selectResearch,strictDate,explicitDate,researchOfficial}=require('./editorial-news-research143');
const {classifyHeadline}=require('./editorial-news-shadow143');
const now=Date.parse('2026-12-14T18:00:00Z');
const url='https://www.fcgroningen.nl/nieuws/voorbeeld/';
const second='https://www.ajax.nl/artikelen/voorbeeld/';
const date='2026-12-14T12:00:00+01:00';
const doc=(u=url,stamp=date)=>({url:u,title:'Hoofdtrainer reageert op blessure',text:'Voorbeeldtekst '.repeat(20)+' Redactionele bijdrage '+u,html:'<link rel="canonical" href="'+u+'"><meta property="article:published_time" content="'+stamp+'">'});
test('extended taxonomy recognizes actual news forms without guessing unknown',()=>{assert.deepEqual(classifyHeadline('Hoofdtrainer reageert op blessure'),['injury','coach','interview']);assert.deepEqual(classifyHeadline('Selectie bekend voor loting'),['selection','competition']);assert.deepEqual(classifyHeadline('Een opvallend moment'),[]);});
test('source-bound publication metadata only',()=>{assert.equal(explicitDate(doc(),url,now).status,'current');assert.equal(explicitDate(doc(second),url,now).status,'unbound_date');assert.equal(explicitDate({...doc(),html:'<link rel="canonical" href="'+url+'"><meta property="article:modified_time" content="'+date+'">'},url,now).status,'missing_date_evidence');});
test('strict freshness and calendar guard',()=>{assert.equal(strictDate('2026-12-14',now).status,'ambiguous_date');assert.equal(strictDate('2026-02-30T12:00:00Z',now).status,'invalid_date');assert.equal(strictDate('2026-12-15T12:00:00Z',now).status,'future_date');assert.equal(strictDate('2026-12-10T12:00:00Z',now).status,'stale');});
test('conflicting explicit publication dates are not accepted',()=>{assert.equal(explicitDate({...doc(),html:doc().html+'<meta property="article:published_time" content="2026-12-13T12:00:00Z">'},url,now).status,'conflicting_dates');});
test('select only canonical existing official article URLs; bounded per host',()=>{const r=selectResearch([{url:'https://evil.example/nieuws/x'},{url},{url:url+'?utm_source=x'},{url:second},...Array.from({length:10},(_,i)=>({url:'https://www.fcgroningen.nl/nieuws/test-'+i+'/'}))]);assert.equal(r.length,7);assert.equal(r[0].url,url);assert.equal(r[1].url,second);});
test('partner candidates do not grant publication or evidence',async()=>{const r=await researchOfficial([{url},{url:second}],{now,reader:async u=>u===url?doc(u):{...doc(u),text:"Eigen onafhankelijk verslag ".repeat(10)},partnerFinder:(d,docs)=>docs.filter(x=>x.url!==d.url)});assert.equal(r.counts.current,2);assert.equal(r.counts.withPartnerCandidates,2);assert.ok(r.candidates.every(x=>!x.evidence&&!x.publicationAllowed));});
test('unreadable and failed pages cannot become research candidates',async()=>{const r=await researchOfficial([{url},{url:second}],{now,reader:async u=>{if(u===second)throw Error('403');return {...doc(u),text:'too short'};}});assert.equal(r.counts.current,0);assert.deepEqual(r.statusCounts,{unreadable:1,unavailable:1});});

test('nonresearchable media leads activate official supplement',async()=>{const {supplementResearch}=require('./editorial-news-research143');const r=await supplementResearch({results:[{url:'https://www.vi.nl/nieuws/voorbeeld'}],attempts:[{source:'gal_rss'}]},{now,officialScanner:async()=>({source:'official_indexes',status:'shadow_only',requests:1,results:[{url}],counts:{accepted:1}})});assert.equal(r.before,0);assert.equal(r.after,1);assert.equal(r.hints.length,2);});
test('already used official route is never repeated',async()=>{const {supplementResearch}=require('./editorial-news-research143');const r=await supplementResearch({results:[{url}],attempts:[{source:'official_indexes'}]},{now,officialScanner:()=>{throw Error('repeated call')}});assert.equal(r.supplement,null);assert.equal(r.after,1);});
test('ten beats receive explicit research ownership or support, without conferring approval',()=>{
 const {researchAssignment}=require('./editorial-news-research143');
 const scenarios=[
  ['eredivisie.nl','Competitieprogramma',[],'eredivisie'],
  ['keukenkampioendivisie.nl','Speelronde',[],'keuken-kampioen-divisie'],
  ['uefa.com','Draw',[],'internationaal'],
  ['liverpoolfc.com','Dutch midfielder returns',[],'nederlanders-in-het-buitenland'],
  ['psv.nl','Nieuwe speler',['transfer'],'transfers'],
  ['fcgroningen.nl','Clubnieuws',[],'regionaal'],
  ['ajax.nl','Wedstrijdverslag',['match'],'wedstrijd'],
  ['uefa.com','Analyse',['analysis'],'tactiek-en-data'],
  ['fctwente.nl','Persconferentie',['interview'],'achtergrond-en-interviews'],
  ['onsoranje.nl','Nieuwe ontwikkeling',[],'onderzoeksjournalistiek']
 ];
 for(const [domain,title,categories,expected] of scenarios){
  const job=researchAssignment({url:'https://'+domain+'/',title},categories);
  assert.equal(job.leadBeat,expected);
  assert.equal(job.publicationAllowed,false);
  assert.deepEqual(job.reviewRoute,['check-evidence','check-quality']);
 }
});

test('partner proposals must have passed the same audit and be from a different host',async()=>{
 const stale='https://www.ajax.nl/artikelen/oud/';
 const unselected='https://www.ajax.nl/artikelen/niet-gelezen/';
 const unreadable='https://www.ajax.nl/artikelen/onleesbaar/';
 const sameHost='https://www.fcgroningen.nl/nieuws/ander/';
 const r=await researchOfficial([{url},{url:second},{url:stale},{url:unreadable},{url:sameHost}],{
  now,
  reader:async u=>u===stale?doc(u,'2026-12-10T12:00:00Z'):u===unreadable?{...doc(u),text:'too short'}:doc(u),
  partnerFinder:()=>[{url:stale},{url:unselected},{url:unreadable},{url:sameHost},{url:second},{url:second+'?utm_source=x'}]
 });
 const lead=r.candidates.find(c=>c.url===url);
 assert.deepEqual(lead.partnerCandidates,[second]);
 assert.equal(lead.evidence,false);
 assert.equal(lead.publicationAllowed,false);
});
test('non-array partner proposal fails closed without blocking the current dossier',async()=>{
 const r=await researchOfficial([{url}],{now,reader:async u=>doc(u),partnerFinder:()=>null});
 assert.equal(r.counts.current,1);
 assert.deepEqual(r.candidates[0].partnerCandidates,[]);
 assert.equal(r.candidates[0].publicationAllowed,false);
});

test('Dutch and English Ajax editions cannot corroborate each other',async()=>{
 const english='https://english.ajax.nl/articles/example/';
 const r=await researchOfficial([{url:second},{url:english},{url}],{
  now,reader:async u=>doc(u),partnerFinder:(d,docs)=>docs.filter(x=>x.url!==d.url)
 });
 assert.equal(r.counts.current,3);
 assert.deepEqual(r.candidates.find(c=>c.url===second).partnerCandidates,[url]);
 assert.deepEqual(r.candidates.find(c=>c.url===english).partnerCandidates,[url]);
});

test('two articles from one publisher cannot occupy both partner slots',async()=>{
 const english='https://english.ajax.nl/articles/example/';
 const third='https://www.psv.nl/media/artikel/voorbeeld';
 const r=await researchOfficial([{url},{url:second},{url:english},{url:third}],{
  now,reader:async u=>doc(u),partnerFinder:(d,docs)=>docs.filter(x=>x.url!==d.url)
 });
 const lead=r.candidates.find(c=>c.url===url);
 assert.deepEqual(lead.partnerCandidates,[second,third]);
 assert.equal(lead.partnerStatus,'candidate_only');
 assert.equal(lead.publicationAllowed,false);
});
test('partner lookup failure is isolated, recorded and never grants evidence',async()=>{
 const r=await researchOfficial([{url},{url:second}],{
  now,reader:async u=>doc(u),partnerFinder:(d,docs)=>{
   if(d.url===url)throw Error('lookup failure');
   return docs.filter(x=>x.url!==d.url);
  }
 });
 assert.equal(r.counts.current,2);
 assert.equal(r.counts.partnerLookupFailures,1);
 assert.equal(r.counts.withPartnerCandidates,1);
 const failed=r.candidates.find(c=>c.url===url);
 assert.equal(failed.partnerStatus,'partner_lookup_failed');
 assert.deepEqual(failed.partnerCandidates,[]);
 assert.equal(failed.evidence,false);
 assert.equal(failed.publicationAllowed,false);
});

test('top-two ranking retries a duplicate family without refetching pages',async()=>{
 const english='https://english.ajax.nl/articles/example/';
 const third='https://www.psv.nl/media/artikel/voorbeeld';
 let reads=0,calls=0;
 const r=await researchOfficial([url,second,english,third].map(url=>({url})),{
  now,reader:async u=>{reads++;return doc(u);},partnerFinder:(d,pool)=>{
   if(d.url!==url)return [];
   calls++;
   assert.equal(d.publishedAt,new Date(date).toISOString());
   // Force both Ajax editions to rank first, regardless of intake ordering.
   const order=[second,english,third];
   return [...pool].sort((a,b)=>order.indexOf(a.url)-order.indexOf(b.url)).slice(0,2);
  }
 });
 assert.equal(reads,4);
 assert.equal(calls,2);
 assert.deepEqual(r.candidates[0].partnerCandidates,[second,third]);
 assert.equal(r.byCategory.interview.withPartnerCandidates,1);
 assert.equal(r.byCategory.coach.current,4);
 assert.equal(r.candidates[0].publicationAllowed,false);
});
test('KNVB publications share a family; withheld pages stay in the category audit',async()=>{
 const a='https://www.onsoranje.nl/nieuws/nederlands-elftal-mannen/123/test';
 const b='https://www.eurojackpotknvbbeker.nl/nieuws/eurojackpot-knvb-beker/test';
 const r=await researchOfficial([a,b,url,second].map(url=>({url})),{
  now,reader:async u=>u===url?doc(u,'2026-12-01T10:00:00Z'):u===second?null:doc(u),
  partnerFinder:(d,pool)=>pool
 });
 assert.equal(r.counts.current,2);
 assert.equal(r.counts.withPartnerCandidates,0);
 assert.deepEqual(r.byCategory.injury.withheld,{stale:1});
 assert.deepEqual(r.byCategory.unclassified.withheld,{unreadable:1});
});

test('an exact copy on another domain cannot confirm the source, even if proposed explicitly',async()=>{
 const r=await researchOfficial([{url},{url:second}],{now,
  reader:async u=>({...doc(u),text:u===url?'Dit is hetzelfde bericht. '.repeat(12):'DIT IS   HETZELFDE BERICHT.\n'.repeat(12)}),
  partnerFinder:()=>[{url},{url:second}]});
 assert.equal(r.counts.current,2);
 assert.equal(r.counts.duplicateCurrentTexts,1);
 assert.equal(r.counts.withPartnerCandidates,0);
 assert.ok(r.candidates.every(c=>!c.evidence&&!c.publicationAllowed));
});
test('a repeated partner text leaves room for a different account',async()=>{
 const third='https://www.psv.nl/media/artikel/voorbeeld';
 const fourth='https://www.az.nl/inside-az/nieuws/2026/december/voorbeeld';
 const urls=[url,second,third,fourth];
 const r=await researchOfficial(urls.map(url=>({url})),{now,
  reader:async u=>({...doc(u),text:u===third?doc(second).text:doc(u).text}),
  partnerFinder:(d,pool)=>pool.slice(0,2)});
 assert.equal(r.counts.current,4);
 assert.deepEqual(r.candidates[0].partnerCandidates,[second,fourth]);
 assert.equal(r.counts.duplicateCurrentTexts,1);
});

test('Syndication across two official domains counts once and yields no partner',async()=>{
 const original=Array.from({length:65},(_,i)=>'woord'+i).join(' ');
 for(const copy of [original.toUpperCase()+'!', 'Extra intro '+original.replace('woord20 ','ander ')+' einde']){
  const r=await researchOfficial([{url},{url:second}],{now,reader:async u=>({...doc(u),text:u===url?original:copy}),partnerFinder:(_,docs)=>docs});
  assert.equal(r.counts.syndicatedPairs,1);
  assert.equal(r.counts.withPartnerCandidates,0);
  assert.equal(r.counts.current,2);
 }
});
test('Unknown partner outside the dated batch is ignored',async()=>{
 const r=await researchOfficial([{url}],{now,reader:async u=>doc(u),partnerFinder:()=>[doc(second)]});
 assert.equal(r.counts.withPartnerCandidates,0);
});
