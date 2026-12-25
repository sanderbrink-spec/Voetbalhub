'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {explicitDate,researchOfficial}=require('./editorial-news-research143');
const url='https://www.fcgroningen.nl/nieuws/voorbeeld/';
const now=Date.parse('2026-12-21T14:00:00Z');
const stamp='2026-12-21T13:00:00Z';
const meta='<meta property="article:published_time" content="'+stamp+'">';
const link='<link rel="canonical" href="/nieuws/voorbeeld/">';
const social='<meta property="og:url" content="'+url+'">';
const json=(props={})=>'<script type="application/ld+json">'+JSON.stringify({
 '@type':'NewsArticle',url,datePublished:stamp,...props
})+'</script>';
const check=html=>explicitDate({html,url},url,now);
test('root relative canonical is bound only on the retrieved site',()=>{
 assert.equal(check(link+meta).status,'current');
 assert.equal(check('<base href="https://example.org/">'+link+meta).reason,'canonical_invalid');
 assert.equal(check(link.replace('/nieuws','//example.org/nieuws')+meta).status,'unbound_date');
 assert.equal(check(link+link.replace('voorbeeld','ander')+meta).reason,'canonical_conflict');
});
test('fallback needs both publisher identifiers and dated article',()=>{
 assert.equal(check(social+json()).publishedAt,stamp.replace('Z','.000Z'));
 for(const html of [json(),social+meta,social+json({url:url+'ander/'}),social+json({datePublished:null}),social+json({'@type':'Event'})]){
  assert.equal(check(html).status,'unbound_date');
 }
});
test('never override conflicts, future dates or expired dates',()=>{
 assert.equal(check(link.replace('voorbeeld','ander')+social+json()).reason,'canonical_mismatch');
 assert.equal(check(link+social.replace('voorbeeld','ander')+json()).reason,'social_mismatch');
 assert.equal(check(social+json()+meta.replace('13:','12:')).status,'conflicting_dates');
 assert.equal(check(social+json({datePublished:'2026-12-22T13:00:00Z'})).status,'future_date');
 assert.equal(check(social+json({datePublished:'2026-12-10T13:00:00Z'})).status,'stale');
});
test('audit includes rejects and excludes page bodies',async()=>{
 const result=await researchOfficial([{url},{url:url.replace('voorbeeld','ander')}],{
  now,reader:async u=>({url:u,html:u===url?link+meta:meta,title:'Nieuws',text:'PRIVATE '.repeat(20)})
 });
 assert.deepEqual(result.audit.map(x=>[x.reason,x.partnerCount]),[[null,0],['canonical_missing',null]]);
 assert.equal(result.candidates[0].publicationAllowed,false);
 assert.ok(!JSON.stringify(result).includes('PRIVATE'));
});
test('Ajax accepts a single trailing slash difference only for identical articles',()=>{
 const u='https://www.ajax.nl/artikelen/voorbeeld/';
 const read=canonical=>explicitDate({url:u,html:'<link rel="canonical" href="'+canonical+'">'+meta},u,now);
 assert.equal(read(u.slice(0,-1)).status,'current');
 assert.equal(read(u.replace('voorbeeld','ander')).status,'unbound_date');
 assert.equal(read(u.replace('ajax.nl','ajax.nl.example')).status,'unbound_date');
 assert.equal(check(link.replace('voorbeeld/','voorbeeld')+meta).status,'unbound_date');
});
test('Ajax editions never corroborate each other, even with different texts',async()=>{
 const u='https://www.ajax.nl/artikelen/voorbeeld/';
 const v='https://english.ajax.nl/articles/example';
 const r=await researchOfficial([u,u.slice(0,-1),v].map(url=>({url})),{
  now,reader:async url=>({url,html:'<link rel="canonical" href="'+url+'">'+meta,title:'Nieuws',text:(url===u?'origineel ':'translation ').repeat(20)}),
  partnerFinder:(_,docs)=>docs
 });
 assert.equal(r.counts.current,2);
 assert.equal(r.counts.withPartnerCandidates,0);
});
test('page metadata is distinct from related dates and modification times',()=>{
 const field='<meta itemprop="datePublished" content="'+stamp+'">';
 assert.equal(check('<head>'+link+field+'</head>').status,'current');
 assert.equal(check('<head>'+link+'</head><body>'+field+'</body>').status,'missing_date_evidence');
 assert.equal(check('<head>'+link+field.replace('datePublished','dateModified')+'</head>').status,'missing_date_evidence');
 assert.equal(check('<head>'+link+field+meta.replace('13:','11:')+'</head>').status,'conflicting_dates');
});
test('schema.org article URL and main page must agree',()=>{
 assert.equal(check(link+json({'@type':'https://schema.org/NewsArticle'}).replace('type=', 'type = ')).status,'current');
 assert.equal(check(link+json({mainEntityOfPage:{url:url+'other/'}})).reason,'article_identity_conflict');
 assert.equal(check(link+json({url:'https://example.org/'})).reason,'article_identity_unconfirmed');
 assert.equal(check(link+'<time datetime="'+stamp+'"></time>').reason,'unlabelled_time');
});
test('dated WebPage needs matching URL and canonical, nested article retains its own checks',()=>{
 const page={'@type':'WebPage'};
 assert.equal(check(link+json(page)).status,'current');
 assert.equal(check(social+json(page)).status,'unbound_date');
 assert.equal(check(link+json({...page,url:'https://example.org/'})).status,'missing_date_evidence');
 assert.equal(check(link+json({...page,'@id':'https://example.org/'})).status,'missing_date_evidence');
 const mainEntity={'@type':'NewsArticle',url,datePublished:stamp};
 assert.equal(check(link+json({...page,datePublished:null,mainEntity})).status,'current');
 assert.equal(check(link+json({...page,datePublished:null,mainEntity:{...mainEntity,url:'https://example.org/'}})).status,'missing_date_evidence');
 assert.equal(check(link+json({...page,datePublished:stamp.replace('13:','11:'),mainEntity})).status,'conflicting_dates');
});
