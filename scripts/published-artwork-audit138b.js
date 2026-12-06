'use strict';
// A separate, read-only view of the actual public feed. Do not equate neutral
// fallback with exact stadium coverage or confuse published articles with retries.
const rotation=require('../image-rotation65');
const library=require('../image-library49');
const stadium=require('../stadium-venue74');
const selection=require('../stadium-selection116');
const premium=require('../premium-match-images72');
const fs=require('node:fs');
function auditPublished(feed,{rows=library.catalog(),inventory=[...require('../image-library49.json').assets,...require('../stadium-catalog116.json').assets],now=Date.now()}={}){
 if(!Array.isArray(feed?.articles)||!Number.isInteger(feed.count)||feed.count!==feed.articles.length||feed.count>5000)
  throw Error('Onvolledige of ongeldige nieuwsfeed');
 const seen=new Set(),gaps=[];
 let total=0,exact=0,duplicates=0;
 for(const article of feed.articles){
  if(article?.status!=='published'||!['match_report','score_update','preview','match_preview'].includes(article.articleKind))continue;
  if(typeof article.id!=='string'||!article.id||article.id.length>150)throw Error('Ongeldige artikelidentiteit');
  if(seen.has(article.id)){duplicates++;continue;}seen.add(article.id);total++;
  const ctx=rotation.context(article);
  const approved=rotation.eligible(article,rows,ctx).filter(a=>!selection.approvedNeutral(a));
  const shown=approved.find(a=>a.id===article.imageAssetId&&a.sha256===article.imageReview?.assetSha256&&library.fields(a,ctx).imageUrl===article.imageUrl);
  if(shown){exact++;continue;}
  const source=article.fixture||article.match||{};
  const home=ctx.clubs?.[0]||null,away=ctx.clubs?.[1]||null;
  const candidates=inventory.filter(a=>a.homeClubReusable===true&&stadium.norm(a.clubs?.[0])===stadium.norm(home)&&
   a.imageKind===ctx.imageKind&&stadium.allowedForMatch(a,{...ctx,category:ctx.imageKind})&&library.daypartMatches(a,ctx.daypart,ctx.lighting));
  const pending=candidates.filter(a=>!premium.accepted(a)&&a.approval!=='rejected').map(a=>a.id).sort();
  const action=approved.length?'reselect_approved_stadium':!ctx.fixtureId||!home||!away||!source.venue?.name||ctx.lighting==='neutral'?'verify_fixture_venue_and_kickoff':
   pending.length?'review_or_repair_existing':'prepare_missing_stadium_variant';
  gaps.push({articleId:article.id,fixtureId:ctx.fixtureId||null,home,away,competition:ctx.competition||null,
   imageKind:ctx.imageKind||null,lighting:ctx.lighting,shownAssetId:article.imageAssetId||null,
   missingSlot:home&&ctx.imageKind&&ctx.lighting!=='neutral'?stadium.norm(home)+':'+ctx.imageKind+'-'+ctx.lighting:null,
   approvedAlternatives:approved.map(a=>a.id),existingReviewCandidates:pending,action});
 }
 const counts=gaps.reduce((out,g)=>(out[g.action]=(out[g.action]||0)+1,out),{});
 // Deduplicate production briefs per reusable home stadium and scene.
 const slots=new Map();
 for(const g of gaps)if(g.missingSlot&&['review_or_repair_existing','prepare_missing_stadium_variant'].includes(g.action)){
  const s=slots.get(g.missingSlot)||{slot:g.missingSlot,home:g.home,imageKind:g.imageKind,lighting:g.lighting,
   action:g.action,articleIds:[],existingReviewCandidates:[]};
  if(g.action==='review_or_repair_existing')s.action=g.action;
  s.articleIds.push(g.articleId);
  s.existingReviewCandidates=[...new Set([...s.existingReviewCandidates,...g.existingReviewCandidates])];
  slots.set(g.missingSlot,s);
 }
 return {generatedAt:new Date(now).toISOString(),scope:'visible_current_feed',total,exact,gaps:gaps.length,duplicates,counts,
  prioritySlots:[...slots.values()].sort((a,b)=>b.articleIds.length-a.articleIds.length||a.slot.localeCompare(b.slot)),
  rows:gaps,safety:{readOnly:true,createsImage:false,approvesImage:false,publishesArticle:false}};
}
if(require.main===module){
 try{const [input,output]=process.argv.slice(2);if(!input||!output)throw Error('Gebruik input output');const result=auditPublished(JSON.parse(fs.readFileSync(input,'utf8')));
 fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({total:result.total,exact:result.exact,gaps:result.gaps,counts:result.counts}));}
 catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={auditPublished};
