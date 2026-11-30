'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {extractPage,primaryAuthority,nationallyRelevant,verifiedOfficialCoachDecision,validateEvidence}=require('../scripts/automatic-publication');
const {linkedOfficialArticles}=require('../scripts/editorial-discovery53');
const {newsIndexes}=require('../automatic-editorial.json');

test('appointment body survives a nested article and excludes related posts',()=>{
 const url='https://ohleuven.com/news/nieuwe-trainer/';
 const html='<meta property="article:published_time" content="2026-11-30T10:00:00Z"><article><article><h2 class="hero__title">Nieuwe trainer bij OH Leuven</h2><p class="hero__intro">OH Leuven heeft Jan Jansen aangesteld als nieuwe trainer.</p></article><div class="wysiwyg"><p>De trainer tekent een contract tot juni 2028.</p></div><article>Onbevestigd gerucht</article></article>';
 const doc=extractPage(html,url);
 assert.equal(primaryAuthority(doc),'club_decision');
 assert.equal(nationallyRelevant(doc),true);
 assert.doesNotMatch(doc.text,/gerucht/);
 assert.match(doc.text,/juni 2028/);
 const packet=verifiedOfficialCoachDecision(doc);
 assert.deepEqual(validateEvidence(packet,[doc],Date.parse('2026-11-30T12:00Z')),[]);
 assert.equal(primaryAuthority({...doc,text:'Mogelijk komt er een andere trainer.'}),'');
});

test('league bulletin reads only the matching post and its Amsterdam publication date',()=>{
 const url='https://keukenkampioendivisie.nl/nieuws/nieuwe-speeldata';
 const post={slug:'nieuwe-speeldata',title:'Afgelaste wedstrijden Keuken Kampioen Divisie opnieuw ingepland',content:'Het competitiebestuur betaald voetbal heeft de nieuwe speeldata vastgesteld.',date:'2026-11-30T12:56:06'};
 const html='<script id="__NEXT_DATA__">'+JSON.stringify({props:{pageProps:{post,posts:[{date:'2026-12-01',content:'Ander bericht'}]}}})+'</script>';
 const doc=extractPage(html,url);
 assert.equal(doc.publishedAt,'2026-11-30T11:56:00.000Z');
 assert.equal(primaryAuthority(doc),'association_decision');
 assert.equal(nationallyRelevant(doc),true);
 assert.doesNotMatch(doc.text,/Ander bericht/);
 assert.equal(extractPage(html,url+'-verkeerd').text,'');
});

test('cup publication byline excludes dates in related articles',()=>{
 const url='https://www.eurojackpotknvbbeker.nl/nieuws/eurojackpot-knvb-beker/besluit';
 const body='<main><p>Een nieuw besluit.</p></main><aside>30 november 2026, 12:00</aside>';
 assert.equal(extractPage(body,url).publishedAt,'');
 assert.equal(extractPage('<div class="HeroCover-authorDate"><span>23 november 2026, 16:00</span></div>'+body,url).publishedAt,'2026-11-23T15:00:00.000Z');
});

test('outage fallback supplies canonical article links, never publishers’ claims',async()=>{
 const doc={url:'https://www.vi.nl/nieuws/voorbeeld',discoveryOnly:true};
 const html='<a href="https://ohleuven.com/news/besluit/?tracking=yes">Tip</a><a href="https://example.org/news/besluit/">Kopie</a>';
 assert.deepEqual(await linkedOfficialArticles(doc,newsIndexes,async()=>new Response(html),r=>r.text()),['https://ohleuven.com/news/besluit/']);
 assert.deepEqual(await linkedOfficialArticles({...doc,url:'https://example.org/'},newsIndexes,()=>assert.fail('unexpected fetch')),[]);
});
