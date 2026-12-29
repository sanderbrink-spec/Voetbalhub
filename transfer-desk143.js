'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {media}=require('./scripts/editorial-transfer-rumours143');
const {covers}=require('./scripts/editorial-rumour-art143');
const clubs=new Map(Object.entries({
 'PSV':'psv.nl','Ajax':'ajax.nl','Feyenoord':'feyenoord.com','FC Groningen':'fcgroningen.nl',
 'AZ':'az.nl','FC Utrecht':'fcutrecht.nl','FC Twente':'fctwente.nl','SC Heerenveen':'sc-heerenveen.nl',
 'NEC':'nec-nijmegen.nl','FC Volendam':'fcvolendam.nl','Sparta Rotterdam':'sparta-rotterdam.nl',
 'Go Ahead Eagles':'ga-eagles.nl','Fortuna Sittard':'fortunasittard.nl','Heracles Almelo':'heracles.nl',
 'PEC Zwolle':'peczwolle.nl','NAC Breda':'nac.nl','Excelsior':'excelsiorrotterdam.nl','Telstar':'sctelstar.nl'
}));
const short=(v,n=100)=>typeof v==='string'?v.trim().slice(0,n):'';
const normalize=v=>short(v,500).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ');
function topic(t){
 const hex=crypto.createHash('sha256').update(JSON.stringify([normalize(t.player),normalize(t.club)])).digest('hex');
 return hex.slice(0,8)+'-'+hex.slice(8,12)+'-5'+hex.slice(13,16)+'-a'+hex.slice(17,20)+'-'+hex.slice(20,32);
}
function fields(p){
 if(p.articleKind!=='transfer_news')return {};
 const t=p.transfer||{};
 return {transferStatus:short(p.transferStatus,15),transfer:{player:short(t.player),club:short(t.club),
  cover:short(t.cover,16),previousDraft:short(t.previousDraft),reviewedAt:short(t.reviewedAt,40),
  sourceChecks:Array.isArray(t.sourceChecks)?t.sourceChecks.slice(0,10).map(s=>({
   url:short(s?.url,1500),publishedAt:short(s?.publishedAt,40),original:short(s?.original,1500),
   supports:s?.supports===true,subject:short(s?.subject,20)
  })):[]}};
}
function domain(value){
 try{const u=new URL(value);if(u.protocol!=='https:'||u.port||u.username||u.password||u.pathname==='/')return '';
 return u.hostname.replace(/^www\./,'');}catch{return '';}
}
function issue(p,now=Date.now()){
 const {transfer:t,transferStatus:status}=fields(p);
 if(!t)return '';
 if(!t.club||!t.player||!['rumour','denied','confirmed'].includes(status)||p.matchId||p.primaryAuthority||
  p.replacePreviewId||p.feedLifecycle||p.category!=='Transfers')return 'Ongeldig transferdossier.';
 if(![p.journalismScore,p.editorialScore,p.reliabilityScore].every((v,i)=>Number.isInteger(v)&&v>=(i===2?90:85)&&v<=100))return 'Transferbeoordeling onder 85/90.';
 const recent=v=>/(Z|[+-]\d\d:\d\d)$/.test(v)&&Date.parse(v)<=now&&now-Date.parse(v)<=86400000;
 if(!recent(t.reviewedAt))return 'Een actuele redactionele controle ontbreekt.';
 const headline=p.draft?.headline||'';
 if(![t.player,t.club].every(v=>normalize(headline).includes(normalize(v))))return 'Kop en transferdossier verschillen.';
 if(t.sourceChecks.length!==p.sources?.length||t.sourceChecks.some((s,i)=>s.url!==p.sources[i]?.url||
   !domain(s.url)||!domain(s.original)||!s.supports||!recent(s.publishedAt)||Date.parse(s.publishedAt)>Date.parse(t.reviewedAt)))
  return 'Controleer herkomst, inhoud en publicatiedatum per bron.';
 const sources=t.sourceChecks;
 if(status==='rumour'){
  if(t.previousDraft||!/^Transfergerucht:/i.test(headline)||!/niet bevestigd|onbevestigd/i.test(p.draft?.standfirst||''))return 'Label of voorbehoud ontbreekt.';
  const sites=new Set(media.map(m=>m.hostname.replace(/^www\./,'')));
  if(new Set(sources.filter(s=>sites.has(domain(s.url))).map(s=>domain(s.url))).size<3||
    new Set(sources.map(s=>domain(s.original))).size<2)return 'Drie media en twee oorspronkelijke bronnen vereist.';
  if(!Object.hasOwn(covers,t.cover))return 'Onbekend beeld.';
  if(['vertrek','gesprekken'].includes(t.cover)&&new Set(sources.filter(s=>s.subject===t.cover).map(s=>domain(s.original))).size<2)return 'Onvoldoende bronsteun voor dit beeld.';
 }else{
  const official=clubs.get(t.club);
  if(!t.previousDraft||!official||!sources.some(s=>domain(s.url)===official&&s.original===s.url)||
    !new RegExp(status==='denied'?'ontken|spreekt tegen|weerspreekt':'bevestig|tekent|contracteert','i').test(headline))
   return 'Een update vereist een passende clubverklaring en het eerdere dossier.';
 }
 return '';
}
function bytes(id){
 if(!Object.hasOwn(covers,id))return null;
 const data=fs.readFileSync(path.join(__dirname,'public','rumours143',id+'.webp'));
 return crypto.createHash('sha256').update(data).digest('hex')===covers[id][0]?data:null;
}
function serve(req,res,pathname){
 const match=/^\/rumours143\/([a-z]+)\.webp$/.exec(pathname);
 if(!match||req.method!=='GET')return false;
 const data=bytes(match[1]);
 if(!data){res.writeHead(404);res.end();return true;}
 res.writeHead(200,{'Content-Type':'image/webp','Content-Length':data.length,'Cache-Control':'public,max-age=86400'});
 res.end(data);return true;
}
function artwork(article){
 const open=article.transferStatus==='rumour';
 const key=open?article.transfer?.cover:'radar';
 if(!bytes(key))throw Error('Transferbeeld niet verifieerbaar');
 const id='rumours143-'+key,url='https://voetbalhub-redactie.onrender.com/rumours143/'+key+'.webp';
 const caption='AI-illustratie bij '+(open?'een onbevestigd transfergerucht. ':'een transferupdate. ')+covers[key][1];
 const review={generated:true,assetSha256:covers[key][0],method:'approved-library49',kitVerified:true,playerIdentityVerified:true,aiDisclosureVerified:true};
 const variant={id,url,caption,credit:'Veldio',source:'Veldio',rights:'cleared',review};
 return {assignment:{version:69,state:'approved',reason:'transfer-news',assetIds:[id]},article:{...article,
  imageUrl:url,imageSource:'Veldio',imageCredit:'Veldio',imageCaption:caption,imageReview:review,imageAssetId:id,
  imageRights:'cleared',imageVariants:[variant],imageRotation:{method:'approved-article-v69',selectedId:id,count:1,reason:'transfer-news'}}};
}
function statement(article,documents,now){
 const t=article.transfer;
 if(!t?.player||!clubs.has(t.club))return null;
 const valid=documents.filter(doc=>{
  const time=Date.parse(doc.publishedAt);
  return domain(doc.url)===clubs.get(t.club)&&time>Date.parse(article.publishedAt)&&
   time<=now&&now-time<=86400000&&!doc.storedEvidenceSourceRun&&
   typeof doc.text==='string'&&doc.text.length>=300&&
   normalize(doc.title).includes(normalize(t.player));
 });
 for(const doc of valid.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt))){
  const title=doc.title;
  if(/\?|mogelijk|zou |volgens|niet uitgesloten|ontkent niet|geen commentaar/i.test(title))continue;
  const denied=/\b(ontkent|weerspreekt|spreekt .* tegen|geen interesse in)\b/i.test(title);
  const confirmed=/\b(contracteert|verwelkomt|legt .* vast|tekent bij|neemt .* over)\b/i.test(title)&&
   !/\b(geen|niet|vertrek|verlenging|verlengt|verhuurt)\b/i.test(title);
  if(denied===confirmed)continue;
  return {status:denied?'denied':'confirmed',url:doc.url,publishedAt:doc.publishedAt};
 }
 return null;
}
module.exports={statement,fields,issue,artwork,serve,topic};
