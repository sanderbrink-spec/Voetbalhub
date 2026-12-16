'use strict';

const library = require('./image-library49');
const selection116 = require('./stadium-selection116');
const premium = require('./premium-match-images72');
const stadium74 = require('./stadium-venue74');
const reviewed = require('./article-image-migration69.json');
const {contentHash} = require('./article-covers');
const {matchImageContext} = require('./match-image-context');
const {archived} = require('./feed-policy.json');
const reviewFor = article => reviewed[article.id] || reviewed[contentHash(article)];
const METHOD = 'approved-article-v69';
const MATCH_CATEGORIES = ['report','preview','match-analysis','recap'];
const normalize = value => {
  const key = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return key === 'azalkmaar' ? 'az' : key;
};

function context(article) {
  const legacy = reviewFor(article);
  const source = article.fixture || article.match || {};
  const home = source.homeTeam || source.home?.name;
  const away = source.awayTeam || source.away?.name;
  const clubs = home && away ? [home, away] : legacy?.clubs || [];
  const requested = article.imageCategory || article.articleKind || article.feedLifecycle?.kind;
  const explicit = requested === 'analysis' && clubs.length === 2 ? 'match_analysis' : requested;
  const fixtureAnnouncement = /\b(?:bekerduel|competitieduel|wedstrijd|duel)\b.*\b(?:datum|verplaatst|aftrap|speelschema)\b/i.test(article.headline || '');
  let category = legacy?.category || (article.type === 'column' ? 'column' :
    ({match_report:'report', score_update:'report', match_preview:'preview', match_analysis:'match-analysis', recap:'recap'})[explicit] ||
    (library.categories.includes(explicit) ? explicit : clubs.length === 2 ? 'report' : fixtureAnnouncement ? 'preview' : library.context(article).category));
  const fixtureId = article.matchId || source.id || '';
  // Scheduling announcements are not fixture previews; contract news is not
  // a generic club/community activity. Preserve explicit reviewed mappings.
  const headline=String(article.headline||article.draft?.headline||'');
  if(!legacy&&!fixtureId&&article.type!=='column'){
    if(/\b(?:afgelast\w*|verplaatst\w*|opnieuw ingepland|speelschema)\b/i.test(headline)&&
       /\b(?:wedstrijd\w*|duel\w*|speelschema)\b/i.test(headline))category='competition';
    else if(['club','transfer'].includes(category)&&article.transferStatus!=='confirmed'&&/\b(?:contract\w*|overeenkomst)\b/i.test(headline)&&
       !/\b(?:transfer|overstap|huurt|overgenomen|vertrekt|aangetrokken)\b/i.test(headline))category='contract';
  }
  const kickoff = legacy?.kickoff && (!legacy.matchId || legacy.matchId === fixtureId) ? legacy.kickoff : source;
  const venueId = source.venueId || source.venue?.id || legacy?.venueId;
  return {category, clubs:MATCH_CATEGORIES.includes(category) ? clubs : [], fixtureId, competition:article.category || '',
    homeClubId:source.home?.id||source.homeTeamId,awayClubId:source.away?.id||source.awayTeamId,
    fixtureStatus:source.status, lighting:selection116.lighting(kickoff), daypart:library.daypart(kickoff), venueName:source.venue?.name||source.venueName||'', ...(venueId ? {venueId} : {}),
    ...matchImageContext({...article, fixture:{...source, venueId}}, category, clubs, kickoff)};
}

function eligible(article, rows = library.catalog(), ctx = context(article)) {
  const ids = new Set();
  const legacy = reviewFor(article);
  const matches = MATCH_CATEGORIES.includes(ctx.category);
  // Explicitly archived legacy articles keep their existing editorial artwork.
  const legacyArchive = article.status === 'published' && Object.hasOwn(archived, article.id);
  if (legacy?.exclude || (matches && ctx.clubs.length !== 2)) return [];
  if (!selection116.compatibleStatus(ctx.category,ctx.fixtureStatus)) return [];
  const headline=String(article.headline||article.draft?.headline||'');
  const genericClubNews=!legacy&&ctx.category==='club'&&!/\b(?:maatschappelijk\w*|buurt\w*|vrijwilliger\w*|stichting|goede doel|activiteit\w*|beweeg\w*)\b/i.test(headline);
  const options = rows.filter(asset => premium.accepted(asset) && asset.sha256 &&
    (['original-ai','original-vector'].includes(asset.rights) ||
      (asset.rights === 'licensed' && asset.credit && asset.source && /^https:\/\//.test(asset.licenseUrl))) &&
    ((genericClubNews ? asset.categories.includes('neutral') : asset.categories.includes(ctx.category)) || legacy?.approvedAsset === asset.id) &&
    (!asset.fixtureId || asset.fixtureId === ctx.fixtureId) &&
    (!ctx.imageKind || legacyArchive ||
      stadium74.allowedForMatch(asset,{...ctx,category:ctx.imageKind})) &&
    (!asset.competitions.length || asset.competitions.includes(ctx.competition)) &&
    library.daypartMatches(asset, ctx.daypart, ctx.lighting) &&
    (!asset.venueId || asset.venueId === ctx.venueId) &&
    (matches ? asset.clubs.length === 2 &&
      (asset.homeClubReusable ? (asset.clubs[1] === '*' && normalize(asset.clubs[0]) === normalize(ctx.clubs[0])) :
       asset.clubs.every((club,i) => normalize(club) === normalize(ctx.clubs[i]))) :
      !asset.fixtureId && !asset.clubs.length) &&
    !asset.file.startsWith('public/match-covers64/'))
    .sort((a,b) => Number(Boolean(b.fixtureId)) - Number(Boolean(a.fixtureId)) ||
      (Date.parse(b.approvedAt) || 0) - (Date.parse(a.approvedAt) || 0) || a.id.localeCompare(b.id))
    .filter(asset => { if (ids.has(asset.sha256)) return false; ids.add(asset.sha256); return true; }).slice(0,6);
  if (options.length) return options;
  const neutral = selection116.neutralFor(ctx, rows);
  return neutral ? [neutral] : [];
}

function assetFields(asset, context) {
  const fields = library.fields(asset, context);
  if (context?.imageKind && context.imageKind !== asset.imageKind && !selection116.approvedNeutral(asset)) {
    for (const key of ['imageKind','stadiumOccupancy','stadiumIdentity','imageIdentity']) delete fields.imageReview[key];
  }
  if (asset.rights !== 'licensed') return {...fields, imageCredit:'Veldio'};
  return {...fields, imageRights:'licensed', imageCredit:asset.credit, imageSource:asset.source, imageLicenseUrl:asset.licenseUrl};
}

function resolve(article, {rows} = {}) {
  const ctx = context(article);
  const options = eligible(article, rows, ctx);
  const reason = options.length ? (ctx.clubs.length ? (selection116.approvedNeutral(options[0]) ? 'approved-neutral-football' : 'ordered-fixture') : 'exact-topic') :
    reviewFor(article)?.exclude || 'Geen goedgekeurd passend artikelbeeld';
  const assignment = {version:69, state:options.length ? 'approved' : 'unpublished_image_quality',
    context:ctx, assetIds:options.map(asset => asset.id), reason};
  if (!options.length) return {assignment, article:null};
  const {imageAsset, imageLicenseUrl, imageVariants, imageRotation, ...content} = article;
  const selected = options[0];
  const fields = assetFields(selected, ctx);
  return {assignment, article:{...content, ...fields, imageCaption:selected.caption,
    imageVariants:options.map(asset => {
      const variant = assetFields(asset, ctx);
      return {id:asset.id, url:variant.imageUrl, caption:asset.caption, credit:variant.imageCredit, source:variant.imageSource,
        rights:variant.imageRights, licenseUrl:variant.imageLicenseUrl, review:variant.imageReview};
    }),
    imageRotation:{method:METHOD, count:options.length, maximum:6, selectedId:selected.id, context:ctx, reason}}};
}

// Restore lost stadium context only from a still licensed, exact provider result.
const matchDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam'});
function recoverReportContext(article,fixtures,now=Date.now()){
  const m=article?.match;
  if(article?.status!=='published'||!['match_report','score_update'].includes(article.articleKind)||
     !/^sm-\d+$/.test(article.matchId||'')||!m||article.fixture||!Array.isArray(fixtures))return article;
  // A partial stored registration (e.g. kickoff but no coordinates) may
  // be completed only when every existing venue field agrees with the provider.
  if(m.neutralVenue===true||m.neutralGround===true||m.neutral===true||m.venue?.neutral===true)return article;
  if(require('./match-image-context').registeredReportVenue(m).venue)return article;
  const f=fixtures.find(row=>row.id===article.matchId);
  if(!f||f.resultSource!=='Sportmonks Football API'||!(f.resultExpiresAt>now)||
     f.home?.name!==m.homeTeam||f.away?.name!==m.awayTeam||
     f.goals?.home!==m.homeScore||f.goals?.away!==m.awayScore||
     !Number.isInteger(m.homeScore)||!Number.isInteger(m.awayScore)||
     require('./football-data47').CATALOG[f.competition]?.name!==article.category||
     !Number.isFinite(Date.parse(f.date))||matchDay.format(new Date(f.date))!==m.playedAt||
     f.neutralVenue===true||f.neutralGround===true||f.neutral===true||f.venue?.neutral===true)return article;
  const venue=require('./match-image-context').registeredReportVenue(f);
  if(!venue.venue)return article;
  if((m.date!=null&&(!Number.isFinite(Date.parse(m.date))||Date.parse(m.date)!==Date.parse(venue.date)))||
     (m.status!=null&&m.status!==venue.status)||
     (m.venueId!=null&&m.venueId!==venue.venueId)||
     (m.venueName!=null&&stadium74.norm(m.venueName)!==stadium74.norm(venue.venueName)))return article;
  if(m.venue!=null){
    if(typeof m.venue!=='object'||Array.isArray(m.venue))return article;
    for(const key of ['id','latitude','longitude'])
      if(m.venue[key]!=null&&m.venue[key]!==venue.venue[key])return article;
    if(m.venue.name!=null&&stadium74.norm(m.venue.name)!==stadium74.norm(venue.venue.name))return article;
  }
  return {...article,match:{...m,...venue}};
}
async function migrate(client, articles,{fixtures=[],now=Date.now()}={}) {
  const key = 'editorial:article-image-assignments:v72';
  const retired = require('./image-library49.json').assets.filter(a=>a.approval==='rejected' && premium.isMatch(a));
  const previous = await client.hGetAll(key);
  const changes = Object.create(null);
  const visible = [];
  for (const original of articles) {
    let article=original;
    let result=resolve(article);
    if(result.assignment.reason!=='ordered-fixture'&&fixtures.length){
      const repaired=recoverReportContext(article,fixtures,now);
      if(repaired!==article){
        const improved=resolve(repaired);
        if(improved.assignment.reason==='ordered-fixture'){
          // Save only metadata; never overwrite a concurrent editorial correction.
          try{
            const articleKey='article:'+article.id;
            const raw=await client.get(articleKey);
            if(raw&&JSON.stringify(JSON.parse(raw))===JSON.stringify(article)){
              const saved=await require('./editorial-revisions64').archiveAndReplace(
                client,articleKey,'article-revision:138b-image-context:'+article.id,raw,repaired);
              if(Number(saved)===1){article=repaired;result=improved;}
            }
          }catch(error){console.warn('Stadioncontext herstel uitgesteld:',error.message);}
        }
      }
    }
    const encoded = JSON.stringify(result.assignment);
    if (previous[article.id] !== encoded) changes[article.id] = encoded;
    if (result.article) visible.push(result.article);
    else if (premium.isRetiredReference(article,retired)) {
      // Do not erase an already published, fact-checked report simply because
      // its previously approved image has been withdrawn by the owner.
      const clean={...article,imageQualityStatus:'awaiting-premium-replacement'};
      for(const key of ['imageUrl','imageAssetId','imageReview','imageCaption','imageVariants','imageRotation','imageSource','imageCredit'])delete clean[key];
      visible.push(clean);
    }
  }
  if (Object.keys(changes).length) await client.hSet(key, changes);
  return visible;
}

module.exports = {eligible, resolve, migrate, context, assetFields, recoverReportContext};
