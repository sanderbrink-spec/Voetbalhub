'use strict';
const crypto=require('node:crypto');
const {publicationIssues}=require('./editorial-desk-model');
const {headlineContradictions}=require('./editorial-quality');
const {registeredReportVenue,registeredPreviewVenue}=require('./match-image-context');
const PREFIX='editorial-draft:';
const validId=id=>/^\d{13}-[0-9a-f-]{36}$/.test(String(id||''));
const CAS=`local current = redis.call('GET', KEYS[1])
local expected = tonumber(ARGV[1])
if current then
  local record = cjson.decode(current)
  if tonumber(record.revision) ~= expected then return 0 end
elseif expected ~= 0 then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
return 1`;
function problem(status,message){const e=new Error(message);e.status=status;return e;}
function cleanPayload(value={}){
 const d=value.draft||{};
 const evidence=value.matchEvidence;
 const officialFinal=value.officialFinalProof;
 const incomingFixture=value.fixture;
 const uefaPreview=value.articleKind==='preview'&&/^uefa-\d+$/.test(incomingFixture?.id||'');
 // The newsroom verifies the fixture before writing; do not erase an NS
 // Eredivisie fixture when saving its approved preview. Without this record,
 // the shared fact gate mistakes historical winning streaks for the *future*
 // final score and demands match-report fields.
 const clubPreview=value.articleKind==='preview'&&/^sm-\d+$/.test(incomingFixture?.id||'')&&
  incomingFixture.competition==='eredivisie'&&incomingFixture.status==='NS'&&
  typeof incomingFixture.home?.name==='string'&&incomingFixture.home.name.trim()&&
  typeof incomingFixture.away?.name==='string'&&incomingFixture.away.name.trim()&&
  /^20\d\d-\d\d-\d\dT/.test(String(incomingFixture.date||''))&&
  Number.isFinite(Date.parse(incomingFixture.date));
 const fixture=(uefaPreview||clubPreview)?incomingFixture:null;
 return {
  ...(require('./editorial-journalists154').validWriter(value.writer155)?{writer155:value.writer155}:{}),
  draft:{headline:String(d.headline||'').trim().slice(0,200),standfirst:String(d.standfirst||'').trim().slice(0,700),body:Array.isArray(d.body)?d.body.filter(x=>typeof x==='string').map(x=>x.trim().slice(0,6000)).filter(Boolean).slice(0,5):[],why_it_matters:String(d.why_it_matters||'').slice(0,1000)},
  ...(fixture ? {fixture:clubPreview?{
   id:fixture.id,competition:'eredivisie',status:'NS',
   date:String(fixture.date).slice(0,35),
   home:{name:String(fixture.home.name).trim().slice(0,100)},
   away:{name:String(fixture.away.name).trim().slice(0,100)},
   round:String(fixture.round||'').slice(0,60),
   ...registeredPreviewVenue(fixture)
  }:{
   id:fixture.id,homeTeam:String(fixture.homeTeam||'').trim().slice(0,100),
   awayTeam:String(fixture.awayTeam||'').trim().slice(0,100),
   date:String(fixture.date||'').slice(0,30),venueName:String(fixture.venueName||'').trim().slice(0,150)
  }} : {}),
  ...(value.replacePreviewId ? {replacePreviewId:String(value.replacePreviewId).slice(0,80)} : {}),
  ...(officialFinal ? {officialFinalProof:{
   knvbResultsUrl:String(officialFinal.knvbResultsUrl||'').slice(0,1500),
   ...(officialFinal.uefaResultsUrl ? {uefaResultsUrl:String(officialFinal.uefaResultsUrl).slice(0,1500)} : {}),
   ...(officialFinal.dfbResultsUrl ? {dfbResultsUrl:String(officialFinal.dfbResultsUrl).slice(0,1500)} : {}),
   sourceNewsUrl:String(officialFinal.sourceNewsUrl||'').slice(0,1500),
   match:officialFinal.match ? {
    homeTeam:officialFinal.match.homeTeam,awayTeam:officialFinal.match.awayTeam,
    homeScore:officialFinal.match.homeScore,awayScore:officialFinal.match.awayScore,playedAt:officialFinal.match.playedAt
   } : null
  }} : {}),
  ...(value.matchId ? {matchId:String(value.matchId).slice(0,150)} : {}),
  ...(value.imageCategory ? {imageCategory:String(value.imageCategory).slice(0,30)} : {}),
  ...(value.articleKind ? {articleKind:String(value.articleKind).slice(0,30)} : {}),
  ...(Number.isInteger(value.editorialScore) ? {editorialScore:value.editorialScore} : {}),
  ...(Number.isInteger(value.journalismScore) ? {journalismScore:value.journalismScore} : {}),
  ...(Number.isInteger(value.reliabilityScore) ? {reliabilityScore:value.reliabilityScore} : {}),
  ...(value.primaryAuthority ? {primaryAuthority:String(value.primaryAuthority).slice(0,30)} : {}),
  // Re-evaluated by the desk after cleaning and again at /publish.
  ...(value.verifiedDrawBrief===true ? {verifiedDrawBrief:true} : {}),
  ...(value.feedLifecycle ? {feedLifecycle:require('./feed-policy').publicationLifecycle(value.feedLifecycle)} : {}),
  ...(evidence && typeof evidence.url==='string' && typeof evidence.text==='string' ? {matchEvidence:{
   url:evidence.url.slice(0,1500),publishedAt:String(evidence.publishedAt||'').slice(0,100),
   text:evidence.text,title:String(evidence.title||'').slice(0,300)
  }} : {}),
  match:value.match?{homeTeam:String(value.match.homeTeam||'').trim().slice(0,100),awayTeam:String(value.match.awayTeam||'').trim().slice(0,100),homeScore:Number.isInteger(value.match.homeScore)?value.match.homeScore:null,awayScore:Number.isInteger(value.match.awayScore)?value.match.awayScore:null,playedAt:String(value.match.playedAt||'').slice(0,10), ...(/^sm-\d+$/.test(value.matchId||'') && ['match_report','score_update'].includes(value.articleKind) ? registeredReportVenue(value.match) : {})}:null,
  factChecks:Object.fromEntries(['resultVerified','namesVerified','dateVerified','timelineVerified'].map(k=>[k,value.factChecks?.[k]===true])),
  reviewNotes:String(value.reviewNotes||'').trim().slice(0,3000),
  category:String(value.category||'Voetbal').slice(0,80),
  ...(Array.isArray(value.factSourceIndexes)&&value.factSourceIndexes.length===value.verifiedFacts?.length&&value.factSourceIndexes.length<=20&&
    value.factSourceIndexes.every(row=>Array.isArray(row)&&row.length&&row.length<=10&&row.every(i=>Number.isInteger(i)&&i>=0&&i<Math.min(value.sources?.length,10)))
    ?{factSourceIndexes:value.factSourceIndexes}:{}),
  verifiedFacts:Array.isArray(value.verifiedFacts)?value.verifiedFacts.filter(x=>typeof x==='string').map(x=>x.trim().slice(0,5000)).filter(Boolean).slice(0,20):[],
  sources:Array.isArray(value.sources)?value.sources.filter(x=>x&&typeof x.url==='string').map(x=>({url:x.url.trim().slice(0,1500)})).slice(0,10):[],
  editorialChecks:Object.fromEntries(['originalSourceReviewed','claimsIndependentlyChecked','duplicateChecked','languageChecked'].map(k=>[k,value.editorialChecks?.[k]===true])),
  imageUrl:String(value.imageUrl||'').slice(0,1000),imageSource:String(value.imageSource||'').slice(0,300),imageCredit:String(value.imageCredit||'').slice(0,200),imageRights:String(value.imageRights||'not_needed'),
  imageReview:Object.fromEntries(['kitVerified','playerIdentityVerified','aiDisclosureVerified'].map(k=>[k,value.imageReview?.[k]===true]))
 };
}
const fingerprint=value=>crypto.createHash('sha256').update(JSON.stringify(cleanPayload(value))).digest('hex');
async function getDraft(client,id){if(!validId(id))throw problem(400,'Ongeldig concept-ID.');const raw=await client.get(PREFIX+id);if(!raw)throw problem(404,'Concept niet gevonden.');return JSON.parse(raw);}
async function saveDraft(client,{id,expectedRevision,payload,approve=false}){
 const p=cleanPayload(payload);
 if(!p.draft.headline)throw problem(400,'Vul eerst een kop of onderwerp in.');
 let previous=null;
 if(id){previous=await getDraft(client,id);if(previous.status==='published')throw problem(409,'Dit artikel is al gepubliceerd. Maak een nieuw concept voor een nieuwe versie.');if(expectedRevision!==previous.revision)throw problem(409,'Dit concept is elders gewijzigd. Laad de nieuwste versie voordat je opslaat of goedkeurt.');}
 if(approve){
  const issues=publicationIssues(p);if(headlineContradictions(p.draft))issues.push('Controleer de tegenstrijdige uitslag in de kop.');
  if(issues.length)throw problem(400,'Goedkeuren geblokkeerd: '+issues.join(' '));
 }
 const now=new Date().toISOString();
 const record={id:id||Date.now()+'-'+crypto.randomUUID(),revision:(previous?.revision||0)+1,status:approve?'approved':'draft',createdAt:previous?.createdAt||now,updatedAt:now,payload:p,contentHash:fingerprint(p),...(approve?{approvedAt:now}:{}),autoPublish:false};
 const stored=await client.eval(CAS,{keys:[PREFIX+record.id],arguments:[String(previous?.revision||0),JSON.stringify(record)]});
 if(Number(stored)!==1)throw problem(409,'Dit concept is ondertussen gewijzigd. Laad de nieuwste versie.');
 return record;
}
async function listDrafts(client){
 const keys=(await client.keys(PREFIX+'*')).sort().reverse().slice(0,200);
 const rows=[];
 for(const key of keys){try{const raw=await client.get(key);if(raw)rows.push(JSON.parse(raw));}catch(error){if(error instanceof SyntaxError)continue;throw error;}}
 return rows.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
}
async function markPublished(client,record,articleId){
 const next={...record,revision:record.revision+1,status:'published',articleId,publishedAt:new Date().toISOString()};
 await client.eval(CAS,{keys:[PREFIX+record.id],arguments:[String(record.revision),JSON.stringify(next)]});
}
module.exports={getDraft,saveDraft,listDrafts,markPublished,fingerprint,cleanPayload};
