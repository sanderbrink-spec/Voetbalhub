'use strict';
const media=require('./editorial-media152');
const sources=require('./editorial-sources149');
const additional=[
 ['fcu','FCUpdate','fcupdate.nl','/rss','Realtimes',/^\/voetbalnieuws\/\d{4}\/\d{2}\/[\w-]+\/?$/],
 ['sn','SoccerNews','soccernews.nl','/feed/','BetterCollective',/^\/nieuws\/[\w-]+\/?$/],
 ['vn','VoetbalNieuws','voetbalnieuws.nl','/feed/news.xml','PXR',/^\/(?:nieuws|videos)\/\d+\/[\w.-]+\/?$/],
 ['fr','FR12','fr12.nl','/feed/rss','clubfeeds',/^\/(?:nieuws|transfers)\/[\w-]+\/?$/],
 ['as','Ajax Showtime','ajaxshowtime.com','/feed/rss','clubfeeds',/^\/(?:hoofdnieuws|bijzaken-en-geruchten|opinie|voetbalnieuws)\/[\w-]+\/?$/],
 ['ti','Twente Insite','twenteinsite.nl','/feed/rss','clubfeeds',/^\/fc-twente-nieuws\/[\w-]+\/?$/]
].map(([publisher,name,host,path,owner,articlePath])=>({publisher,name,host,url:'https://www.'+host+path,owner,articlePath}));
const agency={nu:['NU.nl','DPG'],nos:['NOS','NOS'],sky:['Sky Sports','Sky'],bbc:['BBC Sport','BBC'],guardian:['The Guardian','Guardian']};
// Reuse already downloaded public RSS. Only descriptions on exact article
// paths may enter the media route. Never give search snippets to the writer.
async function scan(fetcher,read,now){
 const reports=[];
 const extraScan=media.scan(fetcher,read,now,additional);
 const tips=await sources.scout(fetcher,async response=>{
  const xml=await read(response);
  const feed=sources.feeds.find(s=>s.url===response.url);
  if(feed&&agency[feed.id]){
   const [name,owner]=agency[feed.id];
   const rows=media.parse(xml,{publisher:feed.id,name,owner,articleHost:feed.host,articlePath:feed.path},now);
   reports.push({id:feed.id,rows,status:rows.length?'ok':'empty'});
  }
  return xml;
 },now);
 const extra=await extraScan;
 const items=[...extra.items,...reports.flatMap(r=>r.rows)];
 return {tips,items,stats:extra.stats.concat(reports.map(({id,status,rows})=>({id,status,signals:rows.length,descriptions:rows.filter(r=>r.text).length})))};
}
const transfer=/\b(?:transfer\w*|huur\w*|verhuur\w*|interesse|belangstelling|overstap|bieding|bod|aast op|in beeld|op het oog|vastleggen|onderhandel\w*|strijdt om|wil (?:[a-zÀ-ÿ]+ ){0,5}(?:halen|huren|kopen|inlijven)|op de radar|concreet voor|keen on|set to join|loan|bid|talks|target|interested|interest|signing|approach|move for|linked with|signs|wants to sign)\b/i;
const interest=/\b(?:zou|zouden|mogelijk|belangstelling|interesse|aast op|in beeld|huurbod|op het oog|interested|linked with|reportedly|talks|target|keen on)\b/i;
function priority(pair){
 const text=pair.map(d=>d.title+' '+d.text).join(' ');
 if(!transfer.test(text))return 0;
 const named=pair.every(d=>/\b\p{Lu}[\p{Ll}’'-]+ (?:van |de )?\p{Lu}[\p{Ll}’'-]{2,}/u.test(d.text));
 return 1+Number(named)+Number(interest.test(text))*2+4*Number(/\b(?:ajax|psv|feyenoord|eredivisie|fc groningen|twente|alkmaar|utrecht|heerenveen|go ahead eagles)\b/i.test(text));
}
// Prefer two substantive descriptions over one long text and a teaser.
// This is only a scheduling signal, never proof for publication.
function depth(pair){
 return Math.min(...pair.map(d=>new Set(String(d.text||'').toLowerCase().match(/[\p{L}\d]+/gu)).size),60);
}
function ranked(pairs){
 return pairs.slice().sort((a,b)=>priority(b)-priority(a)||depth(b)-depth(a));
}
function available(docs,tried,published,queue,now){
 if(docs.some(d=>tried.has(d.url)||published.some(a=>a.sources?.some(s=>s.url===d.url))))return false;
 return !queue.records.some(j=>j.press152&&!j.single152&&
  !(docs.pitch?.revises&&j.id===docs.pitch.revises&&j.status==='review'&&j.reason==='press_review_required')&&
  (docs.every(d=>j.urls.includes(d.url))||j.status==='retry'&&docs.some(d=>j.urls.includes(d.url)))&&!queue.due(j,now));
}
// Only reconsider an overlapping source after extraction lacked evidence.
// Keep unrelated pairs first and never reuse a generated draft or a pitch.
function nextPair(pairs,tried,published,queue,now,failedEvidence){
 const fresh=pairs.find(d=>available(d,tried,published,queue,now));
 if(fresh||!failedEvidence)return fresh;
 const remaining=new Set(tried);
 for(const d of failedEvidence)remaining.delete(d.url);
 return pairs.find(d=>!d.pitch&&d.some(x=>!tried.has(x.url))&&available(d,remaining,published,queue,now));
}
module.exports={nextPair,scan,additional,transfer,priority,ranked,available};
