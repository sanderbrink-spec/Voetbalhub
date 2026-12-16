'use strict';
// Read-only editorial coverage audit. No artwork is promoted or generated here.
const images=require('./image-rotation65');
const library=require('./image-library49');
const premium=require('./premium-match-images72');
const stadium=require('./stadium-venue74');
const selection=require('./stadium-selection116');
const CATALOG=require('./football-data47').CATALOG;
const active=new Set(['eredivisie','kkd','premierleague','knvbbeker','eredivisieplayoffs']);
const baseRows=()=>[...require('./image-library49.json').assets,...require('./stadium-catalog116.json').assets];
function audit({articles=[],fixtures=[],rows=baseRows(),now=Date.now()}={}){
 const safe=rows.filter(premium.accepted);
 const clubs=new Map(),urgent=[];
 const add=(name,competition)=>{
  if(typeof name!=='string'||!name.trim()||name==='*')return;
  const key=stadium.norm(name);
  if(!clubs.has(key))clubs.set(key,{club:name,competitions:new Set(),currentMissing:0});
  if(competition)clubs.get(key).competitions.add(competition);
  return clubs.get(key);
 };
 const verified=fixtures.filter(f=>f.resultSource==='Sportmonks Football API'&&f.resultExpiresAt>now&&active.has(f.competition));
 for(const f of verified){
  const comp=CATALOG[f.competition]?.name;
  add(f.home?.name,comp);add(f.away?.name,comp);
 }
 for(const a of require('./feed-policy').selectFeed(articles,{view:'current',now})){
  if(a.status!=='published')continue;
  const ctx=images.context(a);
  if(!['preview','report'].includes(ctx.category)||ctx.clubs.length!==2)continue;
  const club=add(ctx.clubs[0],ctx.competition);
  add(ctx.clubs[1],ctx.competition);
  const repaired=images.recoverReportContext(a,verified,now);
  const result=images.resolve(repaired,{rows:safe});
  if(result.assignment.reason==='ordered-fixture')continue;
  if(club)club.currentMissing++;
  urgent.push({id:a.id,headline:a.headline,home:ctx.clubs[0],away:ctx.clubs[1],
   competition:ctx.competition,kind:ctx.category,lighting:images.context(repaired).lighting,
   fallback:result.assignment.reason==='approved-neutral-football',publishedAt:a.publishedAt,
   reason:images.context(repaired).lighting==='neutral'?'verified-lighting-missing':'approved-matching-cover-missing'});
 }
 const inventory=[...clubs.values()].map(({club,competitions,currentMissing})=>{
  const key=stadium.norm(club);
  const slots=[];
  for(const kind of ['preview','report'])for(const light of ['day','night']){
   const candidates=rows.filter(a=>a.homeClubReusable===true&&stadium.norm(a.clubs?.[0])===key&&
    a.imageKind===kind&&library.daypartMatches(a,light,light));
   const approved=candidates.filter(a=>premium.accepted(a)&&stadium.allowedForMatch(a,{
    category:kind,clubs:[club,'__audit_opponent__'],stadiumIdentity:'home:'+key}));
   slots.push({kind,lighting:light,occupancy:kind==='report'?'full':'empty',
    approved:approved.map(a=>a.id),blocked:candidates.filter(a=>!approved.includes(a)).map(a=>({
     id:a.id,status:a.approval,branding:a.brandingAudit115?.status||null})),
    state:approved.length?'covered':candidates.length?'review-or-replace':'new-artwork-required'});
  }
  return {club,competitions:[...competitions].sort(),currentMissing,slots};
 }).sort((a,b)=>b.currentMissing-a.currentMissing||a.club.localeCompare(b.club));
 return {generatedAt:new Date(now).toISOString(),scope:'current published reports and previews plus cached licensed fixtures; not a complete league roster if cache is cold',
  verifiedFixtures:verified.length,observedClubs:inventory.length,missingCurrentArticles:urgent.length,
  neutralCurrentArticles:urgent.filter(a=>a.fallback).length,urgent,inventory,
  missingSlots:inventory.reduce((n,r)=>n+r.slots.filter(s=>s.state!=='covered').length,0)};
}
module.exports={audit};
