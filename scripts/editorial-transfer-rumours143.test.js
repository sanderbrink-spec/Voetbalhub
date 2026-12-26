'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {media,extract,summarize}=require('./editorial-transfer-rumours143');
const {parseGdelt,queryUrl}=require('./editorial-gdelt-shadow143');
const {parseGal}=require('./editorial-gal-shadow143');
const now=Date.parse('2026-12-26T14:00:00Z');
const lead=(domain,title,path='a')=>({url:'https://'+domain+'/'+path,title,seendate:'20261226T120000Z'});
// Synthetic fixtures only, not reports about an actual player.
const sample=[lead('vi.nl','Kevin de Bruyne mogelijk naar PSV'),
 lead('www.fcupdate.nl','PSV denkt aan Kevin de Bruyne'),
 lead('voetbalprimeur.nl','Kevin de Bruyne in beeld bij PSV')];
const scan=articles=>summarize(parseGdelt({articles},media,now).results,now);
test('three media produce a labelled draft with attributable links, never a confirmed transfer',()=>{
 assert.ok(queryUrl(media));
 assert.ok(media.every(r=>!r.publisherFetchAllowed&&!r.articleReuseAllowed));
 const [r]=scan(sample);
 assert.equal(r.label,'Transfergerucht');
 assert.equal(r.status,'veelbesproken');
 assert.equal(r.club,'PSV');
 assert.equal(r.player,'Kevin de Bruyne');
 assert.deepEqual(r.draft.sourceLinks,sample.map(x=>x.url));
 assert.match(r.draft.intro,/niet bevestigd/);
 assert.equal(r.evidence||r.publicationAllowed||r.independenceVerified,false);
});
test('copies, attribution, subdomains, future, stale, and other destinations do not lift the count',()=>{
 const rows=scan([...sample.slice(0,2),lead('www.vi.nl','PSV wil Kevin de Bruyne halen'),
 lead('soccernews.nl',sample[0].title+'!'),lead('voetbalzone.nl','VI: PSV volgt Kevin de Bruyne'),
 lead('fake.vi.nl','PSV volgt Kevin de Bruyne'),lead('voetbalprimeur.nl','Kevin de Bruyne in beeld bij Ajax'),
 {...sample[2],seendate:'20261224T120000Z'},{...sample[2],seendate:'20261226T200000Z'}]);
 assert.deepEqual(rows.map(x=>x.distinctMedia),[2,1]);
 assert.ok(rows.every(x=>!x.draft));
});
test('a denial prevents a draft even when many headlines match',()=>{
 for(const title of ['PSV heeft geen interesse in Kevin de Bruyne','PSV ontkent interesse in Kevin de Bruyne','Kevin de Bruyne niet naar PSV']){
  const [r]=scan([...sample,lead('voetbalzone.nl',title)]);
  assert.equal(r.status,'tegenbericht');assert.equal(r.draft,undefined);
 }
});
test('interviews, completed moves and unrelated stories are excluded',()=>{
 for(const title of ['Interview: PSV wil Kevin de Bruyne halen','PSV wint van Ajax','Ajax naar PSV','PSV haalt Kevin de Bruyne','PSV volgt Ajax','PSV volgt Trainer'])assert.equal(extract(title),null);
 assert.equal(extract('FC Groningen denkt aan Sam Voorbeeld').club,'FC Groningen');
});
test('RSS discovery without an index time cannot establish recent coverage',()=>{
 const rss='<rss><channel>'+sample.map(x=>'<item><title>'+x.title+'</title><link>'+x.url+'</link></item>').join('')+'</channel></rss>';
 const r=parseGal(rss,media,now);
 assert.equal(summarize(r.results,now)[0].distinctMedia,0);
 assert.ok(r.results.every(x=>!x.title&&!x.evidence&&!x.publicationAllowed));
});

test('short discovery query retains all five outlets and rejects unlisted subdomains',()=>{
 const q=new URL(queryUrl(media)).searchParams.get('query');
 assert.equal(q.split(' OR ').length,5);
 assert.ok(q.length<150);
 assert.equal(scan([lead('other.vi.nl','PSV denkt aan Sam Voorbeeld')]).length,0);
});
