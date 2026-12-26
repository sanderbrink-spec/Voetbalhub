'use strict';

// Read-only. A production brief is never an image approval or a publication.
function plan(articles) {
 const groups = new Map(), verify = [], seen = new Set();
 let current = 0, neutral = 0;
 for (const article of articles) {
  if (article.status !== 'published' || article.feedState === 'archived' || seen.has(article.id)) continue;
  seen.add(article.id);
  current++;
  if (article.imageRotation?.reason !== 'approved-neutral-football' &&
      article.imageAssetId !== 'stadium116-neutral-football') continue;
  neutral++;
  const ctx = article.imageRotation?.context || {};
  const home = ctx.clubs?.[0];
  const kind = ctx.imageKind;
  const occupancy = {preview:'empty', report:'full'}[kind];
  const venue = ctx.venueName?.trim();
  const id = ctx.venueId;
  if (!home || !venue || !Number.isSafeInteger(id) || id <= 0 ||
      !['day','night'].includes(ctx.lighting) || !['preview','report'].includes(kind) ||
      ctx.stadiumOccupancy !== occupancy || !ctx.fixtureId ||
      (article.matchId && ctx.fixtureId !== article.matchId) ||
      (article.match?.venue?.id && article.match.venue.id !== id)) {
   verify.push(article.id);
   continue;
  }
  const key = JSON.stringify([home,id,venue,kind,ctx.lighting]);
  if (!groups.has(key)) groups.set(key, {
   home,venue,venueId:id,kind,occupancy,lighting:ctx.lighting,
   instructions:'Veldio-bal, geen logo’s. Controleer stadion, licht, bezetting en rechten vóór gebruik.',
   articles:[]
  });
  const group = groups.get(key);
  group.articles.push({id:article.id,fixtureId:ctx.fixtureId,publishedAt:article.publishedAt});
 }
 const recent = (a,b) => Date.parse(b.publishedAt)-Date.parse(a.publishedAt);
 const briefs = [...groups.values()];
 for (const row of briefs) row.articles.sort(recent);
 briefs.sort((a,b)=>b.articles.length-a.articles.length || recent(a.articles[0],b.articles[0]));
 return {current,neutral,verify,briefs};
}

function report(articles) {
 const fs = require('node:fs');
 const result = plan(articles);
 fs.mkdirSync('.automatic-output',{recursive:true});
 fs.writeFileSync('.automatic-output/stadium-briefs.json',JSON.stringify(result,null,2)+'\n');
 console.log('Beeldcontrole: %d van %d neutraal, %d opdrachten, %d te verifiëren.',
  result.neutral,result.current,result.briefs.length,result.verify.length);
}

module.exports={plan,report};
