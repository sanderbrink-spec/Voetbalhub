'use strict';
const {summarize,media}=require('./editorial-transfer-rumours143');
const desk=require('../transfer-desk143');
const {topic,issue}=desk;
const {scanGdelt}=require('./editorial-gdelt-shadow143');

// Publication always consumes an independently approved revision, never an index entry.
async function processTransfers({api,verifyRevision,published,now,fetcher,documents=[],scan=scanGdelt}){
 const result={queued:0,disputed:0,blocked:[],published:null};
 const {items}=await api('/editorial-drafts');
 const records=items.filter(r=>r.payload?.articleKind==='transfer_news');
 const pending=new Set(records.filter(r=>r.status!=='published'&&now-Date.parse(r.updatedAt)<86400000)
  .map(r=>topic(r.payload.transfer)));
 const live=new Map(published.filter(a=>a.articleKind==='transfer_news').map(a=>[a.id,a]));
 let groups=[];
 try{
  groups=summarize((await scan(media,{now,fetcher})).results,now);
  result.scanned=true;
 }catch(error){
  result.scanned=false;
  result.providerStatus=error.status||'unavailable';
 }
 const disputed=new Set(groups.filter(g=>g.status==='tegenbericht').map(topic));
 const reactions=new Map();
 for(const previous of live.values()){
  if(previous.transferStatus!=='rumour')continue;
  const statement=desk.statement(previous,documents,now);
  if(statement)reactions.set(previous.id,statement);
 }
 for(const item of groups){
  if(item.status==='veelbesproken'&&desk.statement({transfer:item,publishedAt:new Date(now-86400000).toISOString()},documents,now))
   disputed.add(topic(item));
 }
 result.clubStatements=reactions.size;
 result.disputed=disputed.size;
 for(const record of records.filter(r=>r.status==='approved').sort((a,b)=>Number(a.payload.transferStatus==='rumour')-Number(b.payload.transferStatus==='rumour'))){
  const p=record.payload,id=topic(p.transfer),previous=live.get(id);
  const reason=issue(p,now);
  if(reason){result.blocked.push({id,reason});continue;}
  if(p.transferStatus==='rumour'){
   if(previous||!result.scanned||disputed.has(id))continue;
  }else if((reactions.has(id)&&reactions.get(id).status!==p.transferStatus)||previous?.transferStatus!=='rumour'||previous.editorialDraftId!==p.transfer.previousDraft)continue;
  await verifyRevision();
  const response=await api('/publish',{...p,approved:true,editorialDraftId:record.id,expectedRevision:record.revision});
  if(response.status!=='published'||response.article?.id!==id)throw Error('Transferpublicatie niet bevestigd');
  const matches=(await api('/articles')).articles.filter(a=>a.id===id);
  if(matches.length!==1||matches[0].transferStatus!==p.transferStatus||!matches[0].imageVariants?.length||
   !p.sources.every(s=>matches[0].sources.some(x=>x.url===s.url)))throw Error('Transfer ontbreekt in app-feed');
  result.published={id,headline:matches[0].headline,score:p.editorialScore,journalism:p.journalismScore,
    reliability:p.reliabilityScore,imageUrl:matches[0].imageUrl,route:'news'};
  return result;
 }
 for(const [id,event] of reactions){
  if(pending.has(id))continue;
  const previous=live.get(id),{player,club}=previous.transfer;
  const headline=event.status==='denied'?club+' ontkent gerucht over '+player:club+' bevestigt komst van '+player;
  const payload={articleKind:'transfer_news',transferStatus:event.status,category:'Transfers',
   transfer:{player,club,previousDraft:previous.editorialDraftId,cover:'radar',
    sourceChecks:[{url:event.url,publishedAt:event.publishedAt,original:event.url}]},
   sources:[{url:event.url}],draft:{headline,standfirst:'',body:[]},
   reviewNotes:'Mogelijke clubreactie. Controleer de strekking en voeg onafhankelijke berichtgeving toe.'};
  await verifyRevision();
  await api('/editorial-drafts',{payload,approve:false});
  pending.add(id);
  if(++result.queued===3)return result;
 }
 for(const item of groups){
  const id=topic(item),previous=live.get(id);
  if(disputed.has(id)||pending.has(id)||previous||!item.draft||item.status!=='veelbesproken')continue;
  const sources=item.sources.filter(s=>s.counted);
  const payload={articleKind:'transfer_news',category:'Transfers',transferStatus:'rumour',
   transfer:{player:item.player,club:item.club,cover:item.draft.cover.id,
    sourceChecks:sources.map(s=>({url:s.url,subject:s.subject}))},
   draft:{headline:item.draft.headline,standfirst:item.draft.intro,body:[]},
   sources:sources.map(s=>({url:s.url})),reviewNotes:'Verifieer oorspronkelijke bronnen, publicatiedata en tegenberichten. Indexering is geen bevestiging.'};
  await verifyRevision();
  await api('/editorial-drafts',{payload,approve:false});
  pending.add(id);
  if(++result.queued===3)break;
 }
 return result;
}
module.exports={processTransfers};
