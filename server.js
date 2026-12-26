const http = require("node:http");
const security=require("./production-security");
const failedAuthorization=security.createLimiter();
const runtime = require("./runtime-health");
const { createClient } = require("redis");
const { auditClaims, editorialQuality, headlineContradictions } = require("./editorial-quality");
const { normalizeEditorialResponse } = require("./editorial-response");
const { readCover } = require("./article-covers");

const PORT = Number(process.env.PORT || 10000);
let imageGenerationInProgress = false;
const articleImages = require("./image-rotation65");
const API_SECRET = process.env.HUB_API_SECRET || "";
const GROQ_API_KEY = process.env.GROQ_API_KEY || "";
const editorialRouter=require("./editorial-provider-router").createRouter();
const MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
const client = process.env.REDIS_URL ? createClient({
  url: process.env.REDIS_URL,
  disableOfflineQueue: true,
  socket: { connectTimeout: 5000, reconnectStrategy: retries => Math.min(250 * (2 ** Math.min(retries, 5)), 5000) }
}) : null;
if (client) client.on("error", () => console.error("Redis connection error; reconnect pending."));

function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type"
  });
  res.end(JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", chunk => {
      data += chunk;
      if (data.length > 1_000_000) { reject(new Error("body_too_large")); req.destroy(); }
    });
    req.on("end", () => {
      try { resolve(JSON.parse(data || "{}")); } catch { reject(new Error("invalid_json")); }
    });
    req.on("error", reject);
  });
}
function authorized(req) {
  return security.authorized(req.headers.authorization,API_SECRET);
}
function authorizeRequest(req,res){
  if(authorized(req))return true;
  const allowed=failedAuthorization(req.socket?.remoteAddress||"unknown",30);
  if(!allowed)res.setHeader("Retry-After","60");
  send(res,allowed?401:429,{error:allowed?"Niet geautoriseerd.":"Te veel mislukte autorisatiepogingen. Probeer het later opnieuw."});return false;
}
function cleanExtractedSourceText(value) {
  if (typeof value !== "string") return "";
  const text = value.replace(/\r/g, "").trim();
  // Stop at recognizable reader comments that a scraper may append after the article.
  const contaminationMarkers = [
    /\s+Een gezond mens heeft duizend wensen/i,
    /\s+Poh, wat is deze een partijtje lekker/i,
    /\s+Net zoals bij jou\b/i,
    /\s+Vooral niet speculeren\b/i,
    /\s+Jij mag op zn plekje zitten/i,
    /\s+Zijn jullie bij VP nou helemaal gek geworden/i,
    /\s+Gek in de zin van vasthouden misschien\.?/i,
    /\s+Bayern München is in alle opzichten een heel grote club\b/i,
    /\s+Makkelie was echt dramatisch slecht vandaag\b/i
  ];
  let cut = text.length;
  for (const pattern of contaminationMarkers) {
    const match = pattern.exec(text);
    if (match && match.index < cut) cut = match.index;
  }
  return text.slice(0, cut).trim();
}
function hasLongVerbatimOverlap(source, draft) {
  const normalize = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
  const sourceWords = normalize(source);
  const draftWords = normalize(draft);
  if (sourceWords.length < 8 || draftWords.length < 8) return false;
  const sourcePhrases = new Set();
  for (let i = 0; i <= sourceWords.length - 8; i++) sourcePhrases.add(sourceWords.slice(i, i + 8).join(" "));
  let overlaps = 0;
  for (let i = 0; i <= draftWords.length - 8; i++) {
    if (sourcePhrases.has(draftWords.slice(i, i + 8).join(" "))) overlaps++;
    if (overlaps >= 2) return true;
  }
  return false;
}
const SOURCE_POLICY_VERSION = "2026-10-25";
const SOURCE_POLICY = {
  primary_fact_check_only: {
    label: "Primaire feitenbron — alleen feiten controleren",
    allowedUse: "Gebruik uitsluitend controleerbare feiten als aanleiding voor een zelfstandig geschreven Veldio-artikel. Neem geen artikeltekst, kop, foto, video, logo of vormgeving over zonder afzonderlijke toestemming.",
    domains: ["knvb.nl", "eredivisie.nl", "uefa.com", "fifa.com", "fcgroningen.nl", "ajax.nl", "psv.nl", "feyenoord.nl", "az.nl", "fcutrecht.nl", "sc-heerenveen.nl", "peczwolle.nl", "heracles.nl", "sparta-rotterdam.nl", "fortunasittard.nl", "willem-ii.nl", "nac.nl", "telstar.nl", "excelsiorrotterdam.nl", "goahead-eagles.nl", "fcemmen.nl"]
  },
  link_only: {
    label: "Nieuwsuitgever — alleen doorlinken, tenzij schriftelijke licentie bestaat",
    allowedUse: "Bewaar de link en controleer feiten waar mogelijk onafhankelijk. Kopieer of parafraseer het artikel niet als vervanging voor eigen verslaggeving; publiceer geen tekst of beeld zonder toestemming.",
    domains: ["vi.nl", "voetbalprimeur.nl", "voetbalzone.nl", "voetbalnieuws.nl", "nos.nl", "espn.nl", "espn.com", "ad.nl", "telegraaf.nl", "nu.nl", "rtl.nl", "bbc.com", "bbc.co.uk", "theguardian.com", "goal.com", "skysports.com"]
  },
  data_provider: {
    label: "Dataleverancier — voorwaarden en attributie controleren",
    allowedUse: "Gebruik alleen volgens de actuele API-/abonnementsvoorwaarden. Vereiste attributie, commercieel gebruik, competitie-dekking en logo-/beeldrechten moeten apart zijn gecontroleerd.",
    domains: ["football-data.org"]
  }
};
function hostnameFromUrl(value) {
  try { return new URL(String(value || "")).hostname.toLowerCase().replace(/^www\./, ""); }
  catch { return ""; }
}
function sourcePolicyForUrl(value) {
  const host = hostnameFromUrl(value);
  if (!host || !/^https:\/\//i.test(String(value || ""))) {
    return { status: "unknown", label: "Geen geldige HTTPS-bron", allowedUse: "Niet gebruiken totdat bron en rechten zijn gecontroleerd.", host };
  }
  for (const [status, policy] of Object.entries(SOURCE_POLICY)) {
    if (policy.domains.some(domain => host === domain || host.endsWith("." + domain))) {
      return { status, label: policy.label, allowedUse: policy.allowedUse, host };
    }
  }
  return { status: "unapproved", label: "Bron niet beoordeeld", allowedUse: "Niet automatisch gebruiken. Controleer eigenaar, licentie, commerciële rechten en toegestane hergebruiksvorm handmatig.", host };
}
function sourcePolicyForItem(item) {
  const url = item?.source?.url || item?.sourceUrl || item?.url || "";
  return { ...sourcePolicyForUrl(url), version: SOURCE_POLICY_VERSION };
}
function normalizeHeadline(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function editorialHardStops(item) {
  const reasons = [];
  const headline = String(item?.headline || "").trim();
  const standfirst = String(item?.standfirst || "").trim();
  const body = Array.isArray(item?.body) ? item.body.filter(x => typeof x === "string" && x.trim()) : [];
  const text = [headline, standfirst, ...body].join(" ");
  const source = [item?.sourceEvidence?.title, item?.sourceEvidence?.description, item?.sourceEvidence?.content,
    item?.sourceEvidence?.excerpt, item?.source?.title, item?.source?.description].filter(Boolean).join(" ");
  const policy = sourcePolicyForItem(item);
  if (policy.status === "link_only") reasons.push("Bronbeleid: deze nieuwsuitgever staat uitsluitend doorlinken toe; publiceer geen vervangend artikel op basis van deze bron.");
  if (policy.status === "unapproved" || policy.status === "unknown") reasons.push("Bronrechten zijn niet goedgekeurd; publicatie geblokkeerd.");
  if (!headline) reasons.push("Lege kop: concept kan niet door naar publicatie.");
  if (!standfirst) reasons.push("Intro ontbreekt.");
  if (!body.length) reasons.push("Geen artikeltekst: bronlink/concept mag niet als uitgewerkt artikel worden getoond.");
  if (body.length > 0 && body.length < 3) reasons.push("Te weinig artikelalinea's: minimaal drie inhoudelijke alinea's vereist.");
  if (body.some(p => p.trim().length < 70)) reasons.push("Minstens één artikelalinea is te kort voor een zelfstandig nieuwsverslag.");
  if (body.length >= 3 && new Set(body.map(p => normalizeHeadline(p))).size !== body.length) reasons.push("Dubbele artikelalinea's gevonden; verwijder herhaling.");
  if (source && text && hasLongVerbatimOverlap(source, text)) reasons.push("Mogelijke lange tekstoverlap met de bron; herschrijf op basis van onafhankelijk gecontroleerde feiten.");
  if (!/^https:\/\//i.test(String(item?.source?.url || item?.sourceUrl || ""))) reasons.push("Geen geldige HTTPS-bronlink.");
  if (!source.trim()) reasons.push("Geen opgeslagen bronbewijs; feitelijke controle is onmogelijk.");
  if (headlineContradictions(item)) {
    reasons.push("Tegenstrijdige uitslag in de kop: overwinning en gelijkspel worden tegelijk genoemd. Controleer de officiële eindstand; publicatie geblokkeerd.");
  }
  const matchStatsPattern = /\b(statistiek(?:en)?|balbezit|schoten|schoten op doel|corners|hoekschoppen|doelpuntenmaker|assist(?:s)?|xg|expected goals|reddingen|passes|passnauwkeurigheid|gele kaarten|rode kaarten|wedstrijdcijfers|eindstand|\d+\s*[-–:]\s*\d+)\b/i;
  const flashscoreVerified = item?.flashscoreVerified === true || item?.verification?.flashscoreVerified === true ||
    (item?.statsVerification?.provider === "Flashscore" && item?.statsVerification?.verified === true);
  if (matchStatsPattern.test(text) && !flashscoreVerified) {
    reasons.push("Wedstrijdfeit of score ontbreekt een vastgelegde Flashscore-controle; controleer eindstand en doelpuntenmakers voordat publicatie wordt toegestaan.");
  }
  if (/\b(?:failed_invalid_response|failed)\b/.test(String(item?.languagePolish || ""))) reasons.push("Automatische taalredactie is mislukt; tekst moet opnieuw handmatig worden geredigeerd.");
  if (item?.editorialStatus === "rejected_low_priority" || item?.editorialStatus === "rejected_verbatim_overlap") reasons.push("Concept is eerder redactioneel afgewezen en hoort niet in de publicatieklare selectie.");
  const claims = Array.isArray(item?.claims) ? item.claims : [];
  if (claims.some(c => !c || c.status !== "supported_by_feed")) reasons.push("Een of meer claims zijn niet letterlijk onderbouwd in de opgeslagen brongegevens.");
  if (item?.languagePolish === "ai_edited_source_limited" && !item?.claimsRecheckedAgainstFinalText) reasons.push("Claims zijn niet opnieuw gecontroleerd tegen de definitieve herschreven kop, intro en tekst.");
  return [...new Set(reasons)];
}
function duplicateSimilarity(a, b) {
  const words = value => new Set(normalizeHeadline(value).split(/\s+/).filter(w => w.length > 2));
  const left = words(a), right = words(b);
  if (left.size < 3 || right.size < 3) return false;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared++;
  return shared / Math.min(left.size, right.size) >= 0.72;
}
async function polishIncomingDraft(item) {
  if (!item || typeof item !== "object") return item;
  const src = item.source || {};
  const ev = item.sourceEvidence || {};
  // News publishers marked link_only may be linked and fact-checked, but their
  // article text must not be used as the basis for an AI-written replacement.
  // Apply this gate before checking API credentials or making any model call.
  const policy = sourcePolicyForItem(item);
  if (policy.status === "link_only") {
    return {
      ...item,
      sourcePolicy: { ...policy, version: SOURCE_POLICY_VERSION },
      languagePolish: "skipped_link_only_source",
      languagePolishNote: "AI-herschrijven geblokkeerd voor deze nieuwsuitgever. Bewaar de link; schrijf alleen op basis van onafhankelijk gecontroleerde feiten en geldige gebruiksrechten."
    };
  }
  // A source link or RSS summary is not a report. Do not keep placeholder
  // paragraphs from ingestion as if they were editorial copy.
  const evidenceText = [ev.content, ev.excerpt].find(v => typeof v === "string" && v.trim().length >= 250);
  const hasSufficientEvidence = ev.evidenceLevel !== "rss_title_and_description_only" && !!evidenceText;
  if (!hasSufficientEvidence) {
    return {
      ...item,
      body: [],
      editorialStatus: "source_only",
      reportAvailable: false,
      languagePolish: "skipped_rss_only_source",
      languagePolishNote: "Alleen broninformatie beschikbaar. Geen zelfstandig verslag. Open primaire bronnen, controleer feiten en schrijf daarna een origineel artikel."
    };
  }
  if (!editorialRouter.configured().some(p=>p.enabled)) return { ...item, languagePolish: "not_run", reportAvailable: Array.isArray(item.body) && item.body.length >= 3 };
  // RSS-only input is not enough evidence to safely rewrite an article. Keep the
  // incoming draft unchanged and force editorial review instead of asking AI to expand it.
  const hasArticleText = [ev.content, ev.excerpt].some(v => typeof v === "string" && v.trim().length >= 250);
  if (ev.evidenceLevel === "rss_title_and_description_only" || !hasArticleText) {
    return {
      ...item,
      languagePolish: "skipped_rss_only_source",
      languagePolishNote: "AI-uitbreiding overgeslagen: geen volledige artikeltekst beschikbaar. Controleer de oorspronkelijke bron en herschrijf pas daarna."
    };
  }
  const sourceText = [src.title, src.description, ev.title, ev.description, cleanExtractedSourceText(ev.excerpt), cleanExtractedSourceText(ev.content), item.feedTitle, item.feedDescription].filter(v => typeof v === "string").join("\n").slice(0, 7000);
  if (!sourceText.trim()) return { ...item, languagePolish: "skipped_no_source_text" };
  try {
    const parsed = await editorialRouter.complete([
          { role: "system", content: "Je bent de onafhankelijke eindredacteur en verslaggever van Veldio. Schrijf een zelfstandig journalistiek stuk van Veldio op basis van controleerbare feiten, niet een navertelling of zin-voor-zin-parafrase van het aangeleverde artikel. Gebruik een aangeleverd nieuwsartikel nooit als grondtekst om na te vertellen. Behandel journalistieke tekst van andere media alleen als aanleiding om feiten te controleren; neem geen invalshoek, selectie, opbouw, analyse of formulering daarvan over. Geef voorrang aan primaire en feitelijke bronnen zoals officiële club- en competitie-informatie en controleerbare wedstrijddata. Voor wedstrijdverslagen: baseer het verhaal waar mogelijk op de wedstrijd zelf en afzonderlijk gecontroleerde gegevens zoals uitslag, doelpunten, tijdlijn en statistieken; schrijf een eigen analyse van het wedstrijdbeeld, maar leid conclusies zoals “had het meeste initiatief” of “keeper hield de ploeg op de been” alleen af uit beschikbare feiten en vermeldingen/waarnemingen die daarvoor voldoende basis geven. Als alleen een artikel of RSS-bericht beschikbaar is en er onvoldoende onafhankelijke feiten zijn om een zelfstandig stuk te maken, kies skip in plaats van een parafrase. Bepaal zelf de invalshoek, volgorde en opbouw; schrijf alle zinnen opnieuw vanuit nul in natuurlijk Nederlands. Neem geen zinnen, opvallende formuleringen, creatieve metaforen, tussenkoppen of citaten uit de bron over. Gebruik alleen korte letterlijke citaten wanneer die journalistiek noodzakelijk zijn en zet ze tussen aanhalingstekens met duidelijke bronvermelding; standaard: geen citaten. Verander niet alleen synoniemen: de formulering en structuur moeten zelfstandig zijn. Als het nieuws niet genoeg feiten biedt voor een zelfstandig artikel, kies skip. Gebruik eigen journalistieke structuur en eigen formuleringen, vermeld de bron transparant en behoud de bronlink. Neem alleen feiten op die aantoonbaar in de meegeleverde broninformatie staan; verzin niets en kopieer geen lange passages of quotes. Verander onzekerheid niet in zekerheid. Geen niet-onderbouwde claims over uitslagen, blessures, transfers, ranglijsten, wedstrijdverloop of uitspraken. PRIORITERING: laat een bericht weg als het vooral een losse, kleine update over één speler is (rating, compliment, droom, gerucht of individuele prestatie) en er geen aanwijzing is dat het breed en onafhankelijk door meerdere betrouwbare media als groot nieuws wordt behandeld. Zo’n item krijgt editorialDecision is skip en een korte skipReason; verzin geen breedte van media-aandacht. Geef voorrang aan groot clubnieuws, belangrijke wedstrijden/toernooien, officiële beslissingen, transfers met sterke bevestiging, blessures met grote impact en ontwikkelingen die meerdere clubs of competities raken. Als de broninformatie te mager is om een degelijk origineel stuk te maken, kies skip in plaats van opvullen. Schrijf natuurlijk Nederlands, één onderwerp per stuk, zonder onnodige dramatisering. Retourneer uitsluitend geldige JSON met editorialDecision (keep of skip), skipReason, headline, standfirst en body (array met 3-5 inhoudelijke alinea’s, elk minimaal 70 tekens, zonder opvulling of onbewezen feiten). Dit is geen onafhankelijke factcheck; menselijke broncontrole blijft verplicht. Originaliteitsregel: als twee reeksen van acht opeenvolgende woorden letterlijk overeenkomen met de bron, mag het stuk niet worden opgeslagen als uitgewerkte bijdrage." },
          { role: "user", content: JSON.stringify({ sourceTitle: src.title || item.sourceTitle || "", sourceText, headline: item.headline || "", standfirst: item.standfirst || "", body: Array.isArray(item.body) ? item.body : [] }) }
        ], {task:"revision"});
    const normalized = normalizeEditorialResponse(parsed);
    if (!normalized.ok) {
      return { ...item, languagePolish: "failed_invalid_response", languagePolishNote: normalized.reason + " Concept blijft geblokkeerd." };
    }
    const edited = normalized.value;
    // A valid skip is a successful editorial decision, not a malformed article.
    // Handle it before checking fields required only for a kept article.
    if (edited.editorialDecision === "skip") return {
      ...item,
      headline: "",
      editorialStatus: "rejected_low_priority",
      editorialSkipReason: edited.skipReason,
      languagePolish: "skipped_low_priority",
      languagePolishNote: "Niet getoond: lage nieuwswaarde of te weinig onafhankelijke onderbouwing. Het oorspronkelijke bronrecord blijft bewaard."
    };
    const finalDraftText = [edited.headline, edited.standfirst, ...edited.body].join("\\n");
    if (hasLongVerbatimOverlap(sourceText, finalDraftText)) return {
      ...item,
      headline: "",
      editorialStatus: "rejected_verbatim_overlap",
      editorialSkipReason: "De automatische originaliteitscontrole vond meerdere lange, letterlijke woordreeksen die overeenkomen met de bron. Niet tonen als uitgewerkt artikel; herschrijf zelfstandig en controleer handmatig.",
      languagePolish: "skipped_verbatim_overlap",
      languagePolishNote: "Niet getoond: te veel letterlijke overlap met bronmateriaal. Er is geen artikel automatisch gepubliceerd."
    };
    if (edited.editorialDecision === "skip") return {
      ...item,
      headline: "",
      editorialStatus: "rejected_low_priority",
      editorialSkipReason: String(edited.skipReason || "Te beperkte nieuwswaarde voor de Veldio-selectie.").slice(0, 500),
      languagePolish: "skipped_low_priority",
      languagePolishNote: "Niet getoond: lage nieuwswaarde of te weinig onafhankelijke onderbouwing. Het oorspronkelijke bronrecord blijft bewaard."
    };
    return {
      ...item,
      headline: edited.headline.slice(0, 240),
      standfirst: edited.standfirst.slice(0, 700),
      body: edited.body.slice(0, 5).map(p => p.slice(0, 1200)),
      languagePolish: "ai_edited_source_limited",
      languagePolishNote: "AI-taalredactie uitgevoerd op basis van opgeslagen broninformatie; geen onafhankelijke factcheck."
    };
  } catch {
    return { ...item, languagePolish: "failed" };
  }
}
async function getArticles(view = "current") {
  if (!client?.isReady) throw new Error("REDIS_UNAVAILABLE");
  const keys = await client.keys("article:*");
  const candidates=await require("./article-storage").readPublished(client,keys);
  const visible = await articleImages.migrate(client, candidates,{fixtures:football47.cachedVerifiedFixtures()});
  const articles = visible.map(article => require("./brand").article(article));
  return require("./feed-policy").selectFeed(articles, {view});
}
const football47=require("./football-data47").create({redis:client});
const europeanEditorial=require('./editorial-match55').europeanRegistry({
  token:process.env.FOOTBALL_DATA_API_KEY?.trim()||process.env.FOOTBALL_DATA_TOKEN?.trim()
});
const contactHandler=require("./contact-mail").createContactHandler({redis:client});
const quizHandler=require("./quiz39/service").create({redis:client,football:football47});
function publicationId(record) {
  if(record.payload.articleKind==='transfer_news')return require('./transfer-desk143').topic(record.payload.transfer);
  if (!record.payload.matchId) return record.payload.replacePreviewId || record.id.slice(14);
  const hash = require('node:crypto').createHash('sha256').update(record.payload.matchId).digest('hex');
  return hash.slice(0,8)+'-'+hash.slice(8,12)+'-5'+hash.slice(13,16)+'-a'+hash.slice(17,20)+'-'+hash.slice(20,32);
}
async function automaticEvidenceIssue(payload) {
  if(payload?.articleKind==='transfer_news')return require('./transfer-desk143').issue(payload);
  const matchArticle = ['match_report', 'score_update'].includes(payload?.articleKind);
  if (matchArticle && !payload.matchId) return 'Wedstrijdpublicatie vereist een geregistreerd wedstrijd-ID.';
  const newsArticle = ['preview','announcement'].includes(payload?.articleKind);
  if (!payload?.matchId && !payload?.primaryAuthority && !newsArticle) return '';
  if (!Number.isInteger(payload.journalismScore) || payload.journalismScore < 85 || payload.journalismScore > 100)
    return 'Automatische publicatie vereist een journalistieke score van minimaal 85.';
  if (!Number.isInteger(payload.reliabilityScore) || payload.reliabilityScore < 90 || payload.reliabilityScore > 100)
    return 'Automatische publicatie vereist een betrouwbaarheidsscore van minimaal 90.';
  if (!Number.isInteger(payload.editorialScore) || payload.editorialScore < 85 || payload.editorialScore > 100)
    return 'Automatische publicatie vereist een redactionele score van minimaal 85.';
  // Recheck the two official scoreboards and the source report in production.
  // An AI draft or a user-supplied JSON proof is never sufficient to establish
  // a men's international final. Any upstream outage fails closed.
  if (payload.officialFinalProof) {
    const desk=require('./editorial-desk-model');
    if (!desk.officialInternationalFinal(payload))
      return 'Officiële interlandregistratie is onvolledig of strijdig.';
    try {
      const official=require('./scripts/editorial-official-finals98w');
      const {officialPage}=require('./scripts/automatic-publication');
      const secondary=payload.officialFinalProof.uefaResultsUrl===official.UEFA_RESULTS?
       official.UEFA_RESULTS:payload.officialFinalProof.dfbResultsUrl===official.DFB_RESULTS?
       official.DFB_RESULTS:null;
      if(!secondary)return 'Onbekende tweede officiële interlandbron.';
      const [knvb,second,story]=await Promise.all([
        officialPage(official.KNVB_RESULTS),
        officialPage(secondary),
        officialPage(payload.officialFinalProof.sourceNewsUrl)
      ]);
      const verified=official.officialRecentFinals(knvb,second,[story],Date.now());
      const exact=verified.some(item=>
        JSON.stringify(item.candidate.match)===JSON.stringify(payload.match)&&
        JSON.stringify(item.candidate.facts.map(fact=>fact.text))===JSON.stringify(payload.verifiedFacts)&&
        item.proof.sourceNewsUrl===payload.sources[0].url);
      if(!exact)return 'KNVB en de tweede officiële bond bevestigen deze interlandfeiten niet allebei letterlijk.';
    }catch{
      return 'Officiële interlandbronnen konden niet opnieuw worden gecontroleerd.';
    }
  }
  if (payload.matchId) {
    const credit=require('./football-results52').CREDIT;
    const prose=/^fd-cl-\d+$/.test(payload.matchId||'')&&payload.sources?.[0]?.url===require('./editorial-match55').FD&&payload.draft?.body?.at(-1)===credit
      ?{...payload.draft,body:payload.draft.body.slice(0,-1)}:payload.draft;
    const chronology = require('./editorial-match-guidance133').paragraphChronologyIssues(payload, prose);
    if (chronology.length) return chronology.join(' ');
    if (typeof payload.matchId !== 'string') return 'Ongeldig wedstrijd-ID.';
    const registration = require('./editorial-match55');
    const fixtures = await registration.registrationFixtures(payload, {
      european: europeanEditorial,
      domestic: competition => football47.get(competition),
      recent: competition => football47.editorialRecent(competition)
    });
    if (!registration.matchesRegistration(payload, fixtures, Date.now()))
      return 'De primaire wedstrijdregistratie bevestigt de aangeleverde feiten niet.';
    if (payload.sources[0].url === require('./editorial-match55').FD &&
        !payload.draft?.body?.some(p => typeof p === 'string' && p.includes(require('./football-results52').CREDIT)))
      return 'Verplichte bronvermelding ontbreekt.';
  } else if (payload.primaryAuthority) {
    const {articleUrl, officialSourceAuthority} = require('./scripts/editorial-discovery53');
    const source = payload.sources?.[0]?.url;
    const canonical = articleUrl(source, require('./automatic-editorial.json').newsIndexes);
    if (!canonical || payload.sources.length !== 1 || payload.articleKind !== 'announcement' ||
        payload.primaryAuthority !== officialSourceAuthority(canonical))
      return 'De opgegeven primaire bron is niet bevoegd voor deze publicatieroute.';
  }
  return '';
}
async function handle(req, res) {
  security.harden(req,res,process.env);
  const url = new URL(req.url, "http://localhost");
  if(req.method==='GET'&&url.pathname==='/integrations/football/catalog')return send(res,200,{competitions:football47.catalog()});
  if(req.method==='GET'&&['/integrations/statistics','/integrations/football'].includes(url.pathname)){
    const key=url.searchParams.get('competition')||'eredivisie';
    // Installed Android clients use the old name as a shirt lookup key.
    const options={legacy:url.searchParams.get("clubNames")!=="nl"};
    try{return send(res,200,await (url.searchParams.get("view")==="veldio50"&&key==="eredivisie"?football47.overview(options):football47.get(key,options)));}catch{return send(res,400,{error:'Onbekende competitie.'});}
  }
  // All 18 clubs / 36 slots in a protected editorial review queue.
  // Protected review-only image bytes. Never add these files to the public catalogue.
  const stadiumReviewImage=url.pathname.match(/^\/editorial\/stadium-review74\/([a-z0-9-]{1,80})\/image$/);
  if(stadiumReviewImage && (req.method==='GET'||req.method==='HEAD')){
    if(!authorizeRequest(req,res))return;
    const candidate=require('./stadium-review78').readCandidate(stadiumReviewImage[1]);
    if(candidate.status!==200)return send(res,candidate.status,{error:candidate.error});
    res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'private, no-store, max-age=0',
      'Content-Length':candidate.bytes.length,'X-Content-Type-Options':'nosniff','Vary':'Authorization'});
    return req.method==='HEAD'?res.end():res.end(candidate.bytes);
  }
  if (req.method === "GET" && url.pathname === "/editorial/stadium-review74") {
    if (!authorizeRequest(req,res)) return;
    return send(res,200,require('./stadium-desk74').overview());
  }
  if (req.method === "GET" && url.pathname === "/beeldcollectie")
    return send(res, 410, {error:"De illustraties verschijnen bij Veldio-artikelen."});
  if(require('./transfer-desk143').serve(req,res,url.pathname))return;
  if(require("./image-library49").serve(req,res,url.pathname))return;
  if(require("./media43").serve(req,res,url.pathname))return;
  if(await quizHandler(req,res))return;
  if(req.method==="GET"&&url.pathname==="/editorial/veldio-arena.webp"){
    const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),manifest=JSON.parse(fs.readFileSync(path.join(__dirname,"public/editorial/visual-rights38.json"),"utf8")),bytes=fs.readFileSync(path.join(__dirname,"public/editorial/veldio-arena.webp"));
    if(manifest.generated!==true||crypto.createHash("sha256").update(bytes).digest("hex")!==manifest.sha256)return send(res,503,{error:"Sfeerbeeld tijdelijk niet beschikbaar."});
    res.writeHead(200,{"Content-Type":"image/webp","Cache-Control":"public,max-age=86400","X-Content-Type-Options":"nosniff"});return res.end(bytes);
  }

  if(require("./policy-pages").serve(req,res,url.pathname))return;
  if(req.method==="GET"&&url.pathname==="/ready"){const ready=await runtime.readiness(client);return send(res,ready?200:503,{ready,backend:"node-redis",revision:runtime.revision(process.env)});}
  if(url.pathname==="/contact") {
    if(req.method==="GET") {
      res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"});
      return res.end(require("node:fs").readFileSync(require("node:path").join(__dirname,"android-ui/assets/contact.html")));
    }
    return contactHandler(req,res);
  }
  if(req.method==="GET"&&url.pathname==="/brand/veldio-logo.png") {
    const bytes=require("node:fs").readFileSync(require("node:path").join(__dirname,"public/brand/veldio-logo.png"));
    res.writeHead(200,{"Content-Type":"image/png","Cache-Control":"public,max-age=3600","X-Content-Type-Options":"nosniff"});return res.end(bytes);
  }
  if(req.method==="GET"&&url.pathname==="/brand/fixture-image") {
    const source=url.searchParams.get("source")||"";
    if(!require("./brand").ownMedia(source))return send(res,400,{error:"Niet-toegestane beeldbron."});
    try{const bytes=await require("./brand-images").remoteImage(source,fetch,{kind:url.searchParams.get("kind"),label:url.searchParams.get("label")});res.writeHead(200,{"Content-Type":"image/webp","Cache-Control":"public,max-age=86400","X-Content-Type-Options":"nosniff"});return res.end(bytes);}
    catch{return send(res,502,{error:"Afbeelding tijdelijk niet beschikbaar."});}
  }

  if (req.method === "GET" && url.pathname.startsWith("/article-covers/")) {
    const bytes = readCover(url.pathname.slice("/article-covers/".length));
    if (!bytes) return send(res, 404, {error:"Afbeelding niet gevonden."});
    res.writeHead(200, {"Content-Type":"image/webp", "Content-Length":bytes.length,
      "Cache-Control":"public, max-age=86400", "X-Content-Type-Options":"nosniff"});
    return res.end(bytes);
  }
  const deskAssets = {"/desk-facts.js": "editorial-facts.js", "/desk-model.js": "editorial-desk-model.js", "/desk.js": "public/desk.js"};
  if (req.method === "GET" && Object.hasOwn(deskAssets, url.pathname)) {
    res.writeHead(200, {"Content-Type":"text/javascript; charset=utf-8", "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff"});
    return res.end(require("node:fs").readFileSync(require("node:path").join(__dirname, deskAssets[url.pathname]), "utf8"));
  }
  if (req.method === "GET" && url.pathname === "/voorbeeld-verslagen") {
    res.writeHead(200, {"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
    return res.end(`<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Veldio | Voorbeeldverslagen</title><style>:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#090c0e;color:#f4f6f8;font:16px system-ui,sans-serif}main{max-width:840px;margin:auto;padding:28px 18px}h1{color:#a6ff00;font-size:32px}h2{font-size:22px}article{background:#151b1e;border:1px solid #303a3f;border-radius:16px;padding:22px;margin:22px 0}p{line-height:1.65}.flag{display:inline-block;border:1px solid #a6ff00;color:#a6ff00;border-radius:30px;padding:6px 12px;font-size:12px;font-weight:700}small{color:#b8c1c5}a{color:#b9ff55}</style><main><h1>Veldio · Voorbeeldverslagen</h1><p class="flag">DEMONSTRATIE · GEEN ECHT NIEUWS</p><p>Dit zijn fictieve demonstraties van de schrijfstijl. De clubs, wedstrijdsituaties en uitslagen hieronder zijn verzonnen en niet gecontroleerd bij Flashscore. Ze verschijnen niet in de reguliere nieuwsfeed.</p><article><small>Demo 1 · wedstrijdverslag · fictieve clubs</small><h2>SV Noordstad trekt duel in slotfase naar zich toe</h2><p>SV Noordstad heeft in deze fictieve oefenwedstrijd laten zien hoe een wedstrijd in de slotfase kan kantelen. Lange tijd ging het gelijk op, maar in de laatste minuten nam de thuisploeg het initiatief.</p><p>Na rust kreeg de bezoekende ploeg meer ruimte op het middenveld. Noordstad bleef echter geduldig combineren en wist het spel terug naar de helft van de tegenstander te verplaatsen.</p><p>De demonstratie laat zien hoe Veldio wedstrijdverloop, belangrijke momenten en de betekenis van een resultaat in helder Nederlands kan beschrijven. Een echt verslag krijgt pas een eindstand na controle bij Flashscore.</p></article><article><small>Demo 2 · wedstrijdanalyse · fictieve clubs</small><h2>FC Rivierdam houdt controle dankzij sterk middenveld</h2><p>FC Rivierdam bepaalde in dit verzonnen wedstrijdscenario vooral het tempo. De ploeg speelde compact en zocht via korte combinaties naar ruimte achter de verdediging.</p><p>De tegenstander probeerde met snelle omschakelingen gevaarlijk te worden, maar Rivierdam bleef georganiseerd. Vooral de samenwerking tussen de middenvelders zorgde voor rust aan de bal.</p><p>Dit voorbeeld toont een andere vorm van verslaggeving: minder nadruk op losse gebeurtenissen, meer op het spelbeeld. Er zijn bewust geen echte statistieken of uitslagen opgenomen.</p></article><p><small>Bronbeleid: Flashscore voor gecontroleerde wedstrijdgegevens; VI en VoetbalPrimeur als vertrouwde nieuwsbronnen. Overname van uitgeversteksten blijft gebonden aan publicatierechten.</small></p><p><a href="/publish-desk">Naar de Publicatiedesk</a></p></main></html>`);
  }
  if (req.method === "GET" && url.pathname === "/demo-artikelen") {
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
    res.end(require("./editorial-demo-loadtest").html());return;
  }
  if (req.method === "GET" && url.pathname === "/demo-artikelen.json") {
    return send(res,200,{demo:true,notRealNews:true,count:36,articles:require("./editorial-demo-loadtest").records()});
  }
  if (req.method === "GET" && (url.pathname === "/nieuwslinks" || url.pathname === "/nieuws")) {
    let articles;
    try { articles = await getArticles(); } catch { return send(res, 503, {error:"Nieuwsoverzicht tijdelijk niet beschikbaar."}); }
    // Public pages must never mirror publisher headlines, RSS text or unlicensed copies.
    const originals = require("./feed-policy").articleEnvelope(articles).articles.filter(item => item && item.status === "published" &&
      item.sourcePolicy?.status !== "link_only" && item.sourcePolicy?.status !== "unapproved" &&
      item.sourcePolicy?.status !== "unknown" && !item.publicationGate?.blocked &&
      Array.isArray(item.body) && (item.body.length >= 3 || item.compactVerified === true) &&
      String(item.headline || "").trim() && String(item.standfirst || "").trim());
    const escNews = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
    const cards = originals.slice(0,30).map(item => '<article id="artikel-'+escNews(item.id)+'">'+(['cleared','licensed'].includes(item.imageRights) && /^https:\/\//i.test(item.imageUrl || '') ? '<img style="width:100%;height:auto;display:block" src="'+escNews(item.imageUrl)+'" alt="'+escNews(item.imageCredit || 'Afbeelding bij artikel')+'">' : '')+'<div class="source">Veldio · Eigen redactie</div><h2>'+escNews(item.headline)+'</h2><p>'+escNews(item.standfirst)+'</p><details><summary>Lees het artikel</summary>' + item.body.map(p=>'<p>'+escNews(p)+'</p>').join("") + '</details></article>').join("");
    res.writeHead(200, {"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
    return res.end('<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Veldio · Nieuws</title><style>:root{color-scheme:dark}body{background:#090c0e;color:#f3f6f7;font:16px system-ui;margin:auto;max-width:860px;padding:24px}h1{color:#a6ff00}article{background:#151b1e;border:1px solid #303a3f;border-radius:14px;padding:18px;margin:15px 0}.source,summary{color:#a6ff00;font-size:13px;font-weight:700}h2{font-size:22px}p{color:#c5ced2;line-height:1.6}details{margin-top:12px}</style><h1>Veldio · Nieuws</h1><p>Hier verschijnen uitsluitend eigen, goedgekeurde Veldio-artikelen. Geen gekopieerde uitgeversteksten of automatisch gepubliceerde RSS-berichten.</p>'+(cards||'<p>Er zijn nog geen eigen artikelen goedgekeurd voor publicatie.</p>')+'</html>');
  }
  if (req.method === "GET" && url.pathname === "/release-status") {
    return send(res, 200, {
      service: "Veldio Redactie",
      gitCommit: process.env.RENDER_GIT_COMMIT || null,
      gitBranch: process.env.RENDER_GIT_BRANCH || null,
      deploymentVerified: Boolean(process.env.RENDER_GIT_COMMIT),
      sourcePolicy: "trusted-three-sources",
      automaticImagePublication: "approved-article-v69",
      autoPublishing: false
    });
  }
  if (req.method === "OPTIONS") { res.writeHead(204,{"Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type","Vary":"Origin"}); return res.end(); }
  if (req.method === "GET" && url.pathname === "/legacy-desk") {
    res.writeHead(200, {"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"});
    return res.end(`<!doctype html><html lang="nl"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Veldio | Redactiedesk</title><style>
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#0b0d10;color:#f3f5f7;font:16px system-ui,-apple-system,sans-serif}.wrap{max-width:900px;margin:auto;padding:20px}header{border-bottom:1px solid #292e35;padding:20px 0;margin-bottom:20px}h1{margin:0;color:#a6ff00;font-size:27px}p{color:#b7bec7}.pill{display:inline-block;border:1px solid #3b424c;border-radius:99px;padding:5px 10px;font-size:12px;color:#c9d0d8}.card{background:#15191f;border:1px solid #303741;border-radius:14px;padding:16px;margin:14px 0;overflow-wrap:anywhere}h2{font-size:21px;margin:10px 0}h3{font-size:16px;margin-bottom:6px;color:#cbd3dd}a{color:#b5ff37}input,button{width:100%;padding:13px;border-radius:9px;margin:6px 0;border:1px solid #444d58;background:#20252c;color:white;font:inherit}button{background:#a6ff00;color:#101010;font-weight:750;border:0}button.secondary{background:#29313a;color:#fff;border:1px solid #46515e}.muted{color:#aab2bd;font-size:13px}.body p{line-height:1.55;color:#e1e5ea}.row{display:flex;gap:8px;flex-wrap:wrap}.row button{flex:1;min-width:130px}.error{color:#ff8b8b}.ok{color:#b5ff37}details{margin-top:12px}summary{cursor:pointer;color:#cbd3dd}</style><div class="wrap"><header><h1>Veldio Redactiedesk</h1><p>Automatische concepten • broncontrole • publicatie blijft handmatig</p><span class="pill">PUBLICATIE AUTOMATISCH UITGESCHAKELD</span></header><section class="card"><label for="secret">HUB_API_SECRET</label><input id="secret" type="password" autocomplete="off" placeholder="Vul je redactiesleutel in"><button id="load">Laad concepten</button><div id="status" class="muted">Je sleutel wordt alleen gebruikt voor deze aanvraag en niet opgeslagen.</div></section><section id="items"></section></div><script>
const $=id=>document.getElementById(id);function legacyWarning(x){return ""}function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
$("load").onclick=async()=>{const secret=$("secret").value.trim();if(!secret){$("status").textContent="Vul eerst HUB_API_SECRET in.";return}$("load").disabled=true;$("status").textContent="Concepten ophalen…";try{const r=await fetch("/inbox",{headers:{Authorization:"Bearer "+secret}});const d=await r.json();if(!r.ok)throw Error(d.error||"Ophalen mislukt");const list=(d.items||[]).filter(x=>x&&typeof x==="object"&&x.headline);$("status").innerHTML='<span class="ok">'+list.length+' concept(en) gevonden.</span>';if(!list.length){$("items").innerHTML='<div class="card">Nog geen automatische concepten gevonden. Start de workflow handmatig en probeer opnieuw.</div>';return}$("items").innerHTML=list.map(x=>'<article class="card"><span class="pill">'+esc(x.status||"draft_for_review")+'</span> <span class="pill">'+esc(x.category||"Voetbal")+'</span>'+(legacyWarning(x)?'<p class="error"><strong>'+esc(legacyWarning(x))+'</strong></p>':'')+'<h2>'+esc(x.headline)+'</h2><p>'+esc(x.standfirst||"")+'</p><div class="body">'+(Array.isArray(x.body)?x.body:(typeof x.body==="string"?x.body.split(/\n\s*\n/):typeof x.draft?.body==="string"?x.draft.body.split(/\n\s*\n/):Array.isArray(x.draft?.body)?x.draft.body:[])).filter(p=>String(p||"").trim()).map(p=>'<p>'+esc(p)+'</p>').join("")||'<p class="muted">Voor dit concept is geen verslagtekst opgeslagen. Kies Verslag bewerken / beoordelen om de tekst te controleren.</p>'+'</div><h3>Bron</h3>'+(x.source&&x.source.url?'<p><a href="'+esc(x.source.url)+'" target="_blank" rel="noopener">'+esc(x.source.title||x.source.url)+'</a></p>':'<p class="muted">Geen bronlink opgeslagen</p>')+(x.languagePolish==="ai_edited_source_limited"?'<p class="ok"><strong>Taalredactie:</strong> '+esc(x.languagePolishNote||"AI-taalredactie uitgevoerd; menselijke broncontrole blijft verplicht.")+'</p>':x.languagePolish&&x.languagePolish!=="not_run"&&x.languagePolish!=="skipped_no_source_text"?'<p class="error"><strong>Taalredactie niet uitgevoerd.</strong> Controleer de tekst handmatig.</p>':'')+(x.qualityReview&&Array.isArray(x.qualityReview.warnings)?'<p class="error"><strong>Kwaliteitssignalen</strong></p><ul>'+x.qualityReview.warnings.map(w=>'<li>'+esc(w)+'</li>').join("")+'</ul>':'')+'<details open><summary>Redactionele kwaliteitscontrole</summary><p><strong>Status:</strong> '+esc(x.verification_status||"needs_review")+'</p><p>'+esc(/RSS-CONTROLE, GEEN ONAFHANKELIJKE FACTCHECK/i.test(String(x.verification_notes||""))?"Alleen RSS-gegevens gebruikt. Dit is geen onafhankelijke factcheck; controleer concrete claims rechtstreeks bij de oorspronkelijke bron.":x.verification_notes||"NIET GECONTROLEERD: controleer alle feiten onafhankelijk vóór publicatie.")+'</p>'+(x.sourceEvidence?'<p><strong>Bronbewijs:</strong> '+esc(x.sourceEvidence.evidenceLevel||"onbekend")+'</p>'+(x.sourceEvidence.evidenceLevel==="rss_title_and_description_only"?'<p class="muted">RSS-beschrijving verborgen: deze tekst is alleen bronmateriaal en wordt niet als artikeltekst getoond.</p>':'<p>'+esc(x.sourceEvidence.description||"Geen beschrijving in de RSS-feed; alleen de kop is beschikbaar.")+'</p>'):'<p>Geen apart bronbewijs opgeslagen. Controleer de bron handmatig.</p>')+(Array.isArray(x.claims)&&x.claims.length?'<h3>Controleerbare claims</h3><ul>'+x.claims.map(cl=>'<li><strong>'+esc(cl.status||"unverified")+'</strong> — '+esc(cl.claim||"Claim ontbreekt")+'<br><span class="muted">Bewijs: '+esc(cl.evidence||"Niet aangetoond in aangeleverde RSS-gegevens")+'</span></li>').join("")+'</ul>':'<p class="muted">Geen claim-voor-claim-overzicht beschikbaar. Controleer alle feitelijke beweringen handmatig.</p>')+'<p class="muted">Dit is een bronvergelijking, geen onafhankelijke feitelijke verificatie. Publicatie blijft handmatig.</p></details><p class="muted">Aangemaakt: '+esc(x.createdAt||"tijd onbekend")+'</p></article>').join("")}catch(e){$("status").innerHTML='<span class="error">'+esc(e.message)+'</span>'}finally{$("load").disabled=false}};
</script></html>`);
  }
  if(req.method==='GET'&&url.pathname==='/football-desk'){
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"});
    return res.end(require('node:fs').readFileSync(require('node:path').join(__dirname,'redactie/dashboard/index.html'),'utf8'));
  }
  if (req.method === "GET" && (url.pathname === "/publish-desk" || url.pathname === "/desk" || url.pathname === "/")) {
    res.writeHead(200, {"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"});
    return res.end(require("node:fs").readFileSync(require("node:path").join(__dirname, "public/publish-desk.html"), "utf8"));
  }
  if (req.method === "GET" && url.pathname === "/editor") {
    res.writeHead(200, {"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"});
    return res.end(`<!doctype html><html lang="nl"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Veldio Redactie</title><style>body{font:16px system-ui;background:#101010;color:#f5f5f5;max-width:760px;margin:24px auto;padding:16px}h1{color:#9cff00}input,textarea,button{box-sizing:border-box;width:100%;margin:7px 0;padding:12px;border-radius:8px;border:1px solid #555;background:#202020;color:#fff}button{background:#a6ff00;color:#111;font-weight:bold}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#202020;padding:12px;border-radius:8px}small{color:#bbb}</style><h1>Veldio Redactie</h1><p>Maak één concept. Publiceren gebeurt pas na jouw expliciete goedkeuring.</p><label>Geheime HUB_API_SECRET (blijft alleen in deze pagina)</label><input id="secret" type="password" autocomplete="off"><label>Onderwerp</label><input id="topic" value="FC Groningen: vooruitblik op NEC-uit"><label>Categorie</label><input id="category" value="FC Groningen"><label>Gecontroleerd feit 1</label><textarea id="f1"></textarea><label>Bron-URL 1</label><input id="u1" placeholder="https://primaire-bron.example/actueel-bericht"><label>Gecontroleerd feit 2</label><textarea id="f2"></textarea><label>Bron-URL 2 (verplicht: andere onafhankelijke bron)</label><input id="u2" placeholder="https://onafhankelijke-bron.example/actueel-bericht"><fieldset style="border:1px solid #555;border-radius:8px;padding:12px;margin:12px 0"><legend>Verplichte controle vóór publicatie</legend><label><input type="checkbox" id="checkSource" style="width:auto"> Ik heb het oorspronkelijke artikel zelf geopend en gelezen.</label><br><label><input type="checkbox" id="checkClaims" style="width:auto"> Ik heb de feitelijke claims onafhankelijk gecontroleerd.</label><br><label><input type="checkbox" id="checkDuplicates" style="width:auto"> Ik heb gecontroleerd dat dit geen dubbel nieuwsbericht is.</label><br><label><input type="checkbox" id="checkLanguage" style="width:auto"> Ik heb de Nederlandse kop en tekst gecontroleerd.</label></fieldset><button id="draft">Maak concept (AI-kosten kunnen ontstaan)</button><div id="result"></div><script>
let current=null;const $=id=>document.getElementById(id);function show(v){$('result').innerHTML='<pre>'+JSON.stringify(v,null,2).replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</pre>'}
$('draft').onclick=async()=>{ $('draft').disabled=true;try{const r=await fetch('/draft',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+$('secret').value},body:JSON.stringify({topic:$('topic').value,category:$('category').value,facts:[$('f1').value,$('f2').value],sourceUrls:[$('u1').value,$('u2').value]})});const d=await r.json();current=d.draft;show(d);if(r.ok&&current){const b=document.createElement('button');b.textContent='GOEDKEUREN EN PUBLICEREN';b.onclick=async()=>{if(!confirm('Weet je zeker dat je dit artikel wilt publiceren?'))return;const p=await fetch('/publish',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+$('secret').value},body:JSON.stringify({approved:true,draft:current,category:$('category').value,verifiedFacts:[$('f1').value,$('f2').value],sources:[{url:$('u1').value},{url:$('u2').value}],editorialChecks:{originalSourceReviewed:$('checkSource').checked,claimsIndependentlyChecked:$('checkClaims').checked,duplicateChecked:$('checkDuplicates').checked,languageChecked:$('checkLanguage').checked}})});show(await p.json())};$('result').appendChild(b)}}catch(e){show({error:String(e)})}finally{$('draft').disabled=false}};
</script></html>`);
  }
  if (req.method === "GET" && url.pathname === "/source-policy") {
    return send(res, 200, {
      version: SOURCE_POLICY_VERSION,
      policy: "No source is treated as a blanket content licence. This registry is an editorial triage aid, not legal advice or a guarantee of permission.",
      rules: [
        { status: "primary_fact_check_only", label: SOURCE_POLICY.primary_fact_check_only.label, allowedUse: SOURCE_POLICY.primary_fact_check_only.allowedUse, domains: SOURCE_POLICY.primary_fact_check_only.domains },
        { status: "link_only", label: SOURCE_POLICY.link_only.label, allowedUse: SOURCE_POLICY.link_only.allowedUse, domains: SOURCE_POLICY.link_only.domains },
        { status: "data_provider", label: SOURCE_POLICY.data_provider.label, allowedUse: SOURCE_POLICY.data_provider.allowedUse, domains: SOURCE_POLICY.data_provider.domains }
      ],
      default: { status: "unapproved", label: "Bron niet beoordeeld", allowedUse: "Niet automatisch gebruiken totdat rechten handmatig zijn gecontroleerd." },
      autoPublish: false
    });
  }
  if (req.method === "GET" && url.pathname === "/health") {
    return send(res, 200, { ok: true, service: "Veldio Redactie API", revision:runtime.revision(process.env), manualAuthorColumns: true, contact: require("./contact-mail").contactConfiguration(), storage: client?.isReady ? "connected" : "not_connected", aiConfigured: editorialRouter.configured().some(p=>p.enabled), editorialProviders:editorialRouter.configured(), imagePipeline: { version:44, providerConfigured:!!process.env.OPENAI_API_KEY }, draftMode: "verified_facts_only", automaticSourceIngestion: false, autoPublish: false });
  }
  if (req.method === "GET" && url.pathname === "/articles") {
    try { const started=Date.now(); const view = url.searchParams.get("view") || "current";
      if (!["current","archive","all"].includes(view)) return send(res,400,{error:"Onbekende nieuwsweergave."});
      const id = url.searchParams.get("id");
      const feed = await runtime.withDeadline(() => getArticles(view), 9000);
      const articles = id ? feed.filter(article => article.id === id) : feed;
      res.setHeader("Server-Timing","articles;dur="+(Date.now()-started).toFixed(1));
      return send(res, 200, {...require("./feed-policy").articleEnvelope(articles), imagePolicyVersion:69}); }
    catch { return send(res, 503, { error: "Artikelen tijdelijk niet beschikbaar. Probeer het later opnieuw." }); }
  }
  if (req.method === "GET" && url.pathname === "/editorial-drafts") {
    if (!authorizeRequest(req,res)) return;
    if (!client?.isReady) return send(res,503,{error:"Conceptenopslag tijdelijk niet beschikbaar."});
    const items=await require("./editorial-drafts").listDrafts(client);
    return send(res,200,{items,autoPublish:false});
  }
  if (req.method === "GET" && url.pathname === "/inbox") {
    if (!authorizeRequest(req,res)) return;
    if (!client?.isReady) return send(res, 503, { error: "Opslag niet verbonden. Controleer REDIS_URL en de Redis-verbinding in Render." });
    const items = [];
    // Read the automatic inbox explicitly so the scheduled pipeline's records are always included.
    try {
      const automaticRaw = await client.get("inbox:auto");
      const automatic = automaticRaw ? JSON.parse(automaticRaw) : [];
      if (Array.isArray(automatic)) items.push(...automatic.filter(item => item && typeof item === "object" && typeof item.headline === "string"));
    } catch (e) { console.error("Could not parse inbox:auto:", e.message); }
    // Include older editorial inboxes too, while avoiding double-counting inbox:auto.
    const keys = (await client.keys("inbox:*")).filter(key => key !== "inbox:auto" && key !== "inbox:auto-draft-urls");
    for (const key of keys.slice(0, 30)) {
      const raw = await client.get(key);
      try {
        const batch = JSON.parse(raw || "[]");
        if (Array.isArray(batch)) items.push(...batch.filter(item => item && typeof item === "object" && typeof item.headline === "string"));
      } catch {}
    }
    const uniqueByIdentity = new Map();
    for (const item of items) {
      const urlKey = String(item.source?.url || item.sourceUrl || "").trim().replace(/#.*$/, "");
      const titleKey = normalizeHeadline(item.headline);
      const key = urlKey ? "url:" + urlKey : (titleKey ? "title:" + titleKey : (item.id || crypto.randomUUID()));
      const existing = uniqueByIdentity.get(key);
      if (!existing || String(item.createdAt || "") > String(existing.createdAt || "")) uniqueByIdentity.set(key, item);
    }
    // Exclude low-value items from the editorial queue. This is a display/queue filter:
    // records stay in Redis for auditability, but old records are filtered on every /inbox read.
    const isLowQualityFeedItem = item => {
      // Test every plausible headline field. Some legacy records have a feed/source
      // title before the actual headline, which previously let bad titles slip through.
      const candidates = [
        item.headline, item.title, item.sourceEvidence?.title,
        item.source?.title, item.feedTitle
      ].map(value => String(value || "").trim().toLowerCase()).filter(Boolean);
      if (!candidates.length) return true;
      const normalize = value => value
        .replace(/[’‘]/g, "'")
        .replace(/[^a-z0-9à-ÿ' -]/g, " ")
        .replace(/\s+/g, " ").trim();
      const excludedPhrases = [
        "quiz", "who am i", "today's other quizzes", "gossip", "transfer gossip",
        "praat mee", "live blog", "live discussion", "match thread", "predictions thread",
        "spelersbattle", "southampton technical director", "technical director",
        "trump bezorgd om nfl", "nfl-duel", "nfl duel"
      ];
      const englishSignals = new Set([
        "the","and","could","would","should","after","before","with","without","from",
        "their","they","them","he","she","his","her","are","was","were","has","have",
        "will","weeks","fear","happy","unsure","journey","taken","hospital","lay","down",
        "marker","define","seasons","today","saturday","continues","start","new","put",
        "me","in","difficult","position","technical","director","manager","says","reports",
        "reveals","confirmed","statement","ahead","draw","win","loss","players","coach",
        "boss","injury","return","signing","transfer","deal","talks","club","football",
        "premier","league","not","for","to","of","on","at","is","been","amid","as",
        "over","under","into","out","up","vs"
      ]);
      const dutchSignals = new Set([
        "de","het","een","van","voor","bij","met","door","na","naar","zijn","haar","wint",
        "verliest","zegt","blikt","terug","speelt","krijgt","maakt","club","trainer",
        "voetbal","doelman","spelers","gaat","moet","kan","heeft","wordt","op","als",
        "maar","niet","tegen","weer","nu","dit","dat","uit","over","nog","komt","wil",
        "zou","blijft","eindelijk","twee","rond","en","bij"
      ]);
      return candidates.some(candidate => {
        const normalized = normalize(candidate);
        if (excludedPhrases.some(phrase => normalized.includes(phrase))) return true;
        const words = normalized.split(" ").filter(Boolean);
        const englishCount = words.filter(word => englishSignals.has(word)).length;
        const dutchCount = words.filter(word => dutchSignals.has(word)).length;
        // Conservative language check: only hide clear English headlines, not mixed Dutch titles.
        return words.length >= 5 && englishCount >= 3 && englishCount > dutchCount * 2;
      });
    };
    const filteredUnique = [...uniqueByIdentity.values()].filter(item => !isLowQualityFeedItem(item));
    const unique = filteredUnique.map(item => {
      const sourcePolicy = sourcePolicyForItem(item);
      // Existing Redis drafts may predate the RSS-only AI rewrite guard. Do not
      // display their AI-expanded copy as an article when the saved evidence is only RSS.
      const ev = item.sourceEvidence || {};
      const rssOnly = ev.evidenceLevel === "rss_title_and_description_only" || (!ev.content && !ev.excerpt);
      const sourceHeadline = String(ev.title || item.source?.title || item.feedTitle || "").trim();
      const sourceDescription = String(ev.description || item.source?.description || item.feedDescription || "").trim();
      const restrictedSource = ["link_only", "unapproved", "unknown"].includes(sourcePolicy.status);
      // Legacy records can contain AI copy and full publisher articles created
      // before the source-policy guard. Never expose them through the review API.
      // Keep Redis originals untouched for internal audit; only return a safe view.
      const safeItem = restrictedSource ? {
        ...item,
        headline: sourceHeadline || item.headline,
        standfirst: "Bronverwijzing — controleer feiten onafhankelijk voordat je een eigen artikel schrijft.",
        body: [],
        intro: "",
        articleText: "",
        claims: [],
        sourceEvidence: {
          ...ev,
          content: "",
          excerpt: "",
          evidenceLevel: "publisher_link_only"
        },
        languagePolish: "skipped_link_only_source",
        languagePolishNote: "Oude AI-tekst en overgenomen uitgeversinhoud verborgen; uitsluitend bronverwijzing beschikbaar."
      } : rssOnly ? {
        ...item,
        headline: sourceHeadline || item.headline,
        // Do not promote a long RSS description or legacy AI copy into an article.
        standfirst: "Alleen RSS-informatie beschikbaar. Open de oorspronkelijke bron en schrijf het artikel na controle zelf uit.",
        body: [],
        intro: "",
        articleText: "",
        claims: [],
        languagePolish: "skipped_rss_only_source",
        languagePolishNote: "AI-uitbreiding en oude claims verborgen omdat geen volledige artikeltekst beschikbaar is."
      } : {
        ...item,
        sourceEvidence: item.sourceEvidence ? {
          ...item.sourceEvidence,
          content: cleanExtractedSourceText(item.sourceEvidence.content),
          excerpt: cleanExtractedSourceText(item.sourceEvidence.excerpt)
        } : item.sourceEvidence
      };
      const auditedItem = auditClaims(safeItem);
      const qualityReview = editorialQuality(auditedItem);
      const claims = Array.isArray(auditedItem.claims) ? auditedItem.claims : [];
      const hasFullSourceEvidence = !rssOnly;
      const allClaimsSupported = hasFullSourceEvidence && claims.length > 0 && claims.every(claim => claim && claim.status === "supported_by_feed");
      const existingNotes = String(auditedItem.verification_notes || auditedItem.verificationNotes || "").trim();
      const disclaimer = "RSS-CONTROLE, GEEN ONAFHANKELIJKE FACTCHECK: bronvergelijking is geen onafhankelijke factcheck; controleer claims rechtstreeks bij de oorspronkelijke bron.";
      return {
        ...auditedItem,
        sourcePolicy,
        verification_status: allClaimsSupported ? "supported_by_feed" : "needs_review",
        verification_notes: existingNotes.toUpperCase().startsWith("RSS-CONTROLE, GEEN ONAFHANKELIJKE FACTCHECK")
          ? existingNotes
          : disclaimer + (existingNotes ? " " + existingNotes : ""),
        qualityReview,
        publicationGate: {
          blocked: true,
          reasons: [...new Set([...editorialHardStops({ ...auditedItem, sourcePolicy }), ...qualityReview.warnings])],
          note: "Dit concept blijft geblokkeerd totdat de bron onafhankelijk is gecontroleerd en de definitieve tekst opnieuw is beoordeeld."
        }
      };
    });
    // Collapse near-duplicate reports about the same event; keep the newest record and
    // preserve all underlying Redis records for auditability.
    const dedupedUnique = [];
    for (const item of unique) {
      const duplicate = dedupedUnique.some(existing => {
        const urlA = String(item.source?.url || item.sourceUrl || "").split("#")[0];
        const urlB = String(existing.source?.url || existing.sourceUrl || "").split("#")[0];
        return (urlA && urlB && urlA === urlB) || duplicateSimilarity(item.headline, existing.headline);
      });
      if (!duplicate) dedupedUnique.push(item);
    }
    unique.length = 0; unique.push(...dedupedUnique);
    unique.sort((a,b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    return send(res, 200, { count: unique.length, items: unique.slice(0, 200), serverTime: new Date().toISOString(), autoPublish: false, note: "Kwaliteitssignalen zijn waarschuwingen, geen onafhankelijke factcheck." });
  }
  if (req.method === "GET" && url.pathname.startsWith("/generated-image/") && /^[0-9a-f-]{36}$/i.test(url.pathname.slice("/generated-image/".length))) {
    if (!client?.isReady) return send(res, 503, { error: "Opslag niet beschikbaar." });
    const id = url.pathname.split("/").pop();
    const encoded = await client.get("generated-image:" + id);
    if (!encoded) return send(res, 404, { error: "Afbeelding niet gevonden of verlopen." });
    res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" });
    return res.end(Buffer.from(encoded, "base64"));
  }
  // Protected editorial-only verified final scores. Never expose a partial
  // season as a complete league table to Android clients.
  if (req.method === 'GET' && url.pathname === '/editorial-sportmonks-recent') {
    if (!authorizeRequest(req,res)) return;
    const competition=url.searchParams.get('competition')||'eredivisie';
    if(!Object.hasOwn(require('./sportmonks-football').EDITORIAL_LEAGUES,competition))
      return send(res,400,{error:'Onbekende redactiecompetitie.'});
    try{
      const fixtures=await football47.editorialRecent(competition);
      return send(res,200,{status:fixtures.length?'available':'empty_recent_window',
        competition,coverage:'verified_recent_finals_only',fixtures,
        source:'Sportmonks Football API',standings:[]});
    }catch(error){
      // Report source outages without exposing credentials or private API URLs.
      console.warn('editorial Sportmonks recent unavailable:',error.message);
      return send(res,200,{status:'source_unavailable',competition,
        coverage:'verified_recent_finals_only',fixtures:[],standings:[]});
    }
  }
  // Protected, read-only transfer scouting. Never automatically publish a transfer.
  if(req.method==='GET'&&url.pathname==='/editorial-sportmonks-transfer-signals'){
    if(!authorizeRequest(req,res))return;
    if(process.env.SPORTMONKS_EDITORIAL_EXTRA_REQUESTS!=='true')return send(res,200,{status:'disabled',signals:[],complete:false});
    return send(res,200,await require('./sportmonks-scout139').cachedTransfers({
      token:process.env.SPORTMONKS_API_TOKEN?.trim(),sourceBody:require('./football-data47').sourceBody
    }));
  }
  // Internal subscription inventory. No raw provider records or tokens leave this route.
  if (req.method === 'GET' && url.pathname === '/editorial-sportmonks-entitlements') {
    if (!authorizeRequest(req,res)) return;
    const report=await require('./sportmonks-entitlements126b').cachedInspect({
      token:process.env.SPORTMONKS_API_TOKEN?.trim(),
      sourceBody:require('./football-data47').sourceBody
    });
    return send(res,200,report);
  }
  if (req.method === 'GET' && url.pathname === '/editorial-sportmonks-coverage') {
    if (!authorizeRequest(req,res)) return;
    const report=await require('./sportmonks-coverage126').cachedAudit({
      token:process.env.SPORTMONKS_API_TOKEN?.trim(),
      sourceBody:require('./football-data47').sourceBody
    });
    return send(res,200,report);
  }
  if (req.method === 'GET' && url.pathname === '/editorial-sportmonks-statistics') {
    if (!authorizeRequest(req,res)) return;
    const {fixtures}=await football47.get('eredivisie');
    const fixture=fixtures.filter(row=>row.status==='FT'&&/^sm-\d+$/.test(row.id)).at(-1);
    const coverage=await require('./sportmonks-football').statisticsCoverage({
      fixtureId:fixture?.id||'',token:process.env.SPORTMONKS_API_TOKEN?.trim(),
      sourceBody:require('./football-data47').sourceBody
    });
    return send(res,200,coverage);
  }
  if (req.method === 'GET' && url.pathname === '/editorial-champions-league') {
    if (!authorizeRequest(req,res)) return;
    return send(res,200,await europeanEditorial());
  }
  if (req.method !== "POST") return send(res, 404, { error: "Gebruik GET /health, GET /articles, GET /inbox of POST /draft en POST /publish." });
  if (!authorizeRequest(req,res)) return;
  let body;
  try { body = await readBody(req); } catch (e) { return send(res, 400, { error: e.message === "body_too_large" ? "Verzoek te groot." : "Ongeldige JSON." }); }
  if(url.pathname==='/football-review'){
    try{return send(res,200,{snapshot:await football47.publish(body),published:true});}catch(e){return send(res,400,{error:e.message});}
  }
  if (url.pathname === "/editorial-drafts") {
    if (!client?.isReady) return send(res,503,{error:"Conceptenopslag tijdelijk niet beschikbaar."});
    try {
      if (body.approve === true) {
        const issue = await automaticEvidenceIssue(body.payload);
        if (issue) return send(res,400,{error:issue});
      }
      const record=await require("./editorial-drafts").saveDraft(client,{id:body.id,expectedRevision:body.expectedRevision,payload:body.payload,approve:body.approve===true});
      return send(res,200,{record,published:false});
    } catch(error) { return send(res,error.status||500,{error:error.status?error.message:"Concept kon niet worden opgeslagen."}); }
  }
  if (url.pathname === "/editorial-image44") {
    if (body.approvedGeneration !== true) return send(res,400,{error:"approvedGeneration:true is vereist."});
    if (!body.payload?.draft?.headline) return send(res,400,{error:"Gecontroleerde artikeltekst ontbreekt."});
    if (imageGenerationInProgress) return send(res,429,{error:"Beeldgeneratie is al bezig."});
    imageGenerationInProgress=true;
    try {
      const result=await require('./editorial-image44-service').create(body.payload,{client,remaining:body.remaining,priorHashes:Array.isArray(body.priorHashes)?body.priorHashes.slice(0,200):[]});
      return send(res,200,result);
    } catch { return send(res,503,{error:"Beeldcontrole tijdelijk niet beschikbaar."}); }
    finally { imageGenerationInProgress=false; }
  }
  // Author columns expose a capability flag so publication can follow a completed rollout.
  if (url.pathname === "/publish-column") {
    if (!client?.isReady) return send(res,503,{error:"Artikelenopslag is nog niet verbonden."});
    try {return send(res,200,await require("./column-publication").publishColumn(client,body));}
    catch(error){return send(res,error.status||500,{error:error.status?error.message:"Column kon niet worden gepubliceerd."});}
  }
  if (url.pathname === "/auto-inbox") {
    if (!client?.isReady) return send(res, 503, { error: "Opslag niet verbonden." });
    const item = body.item;
    if (!item || typeof item.headline !== "string" || !Array.isArray(item.body)) return send(res, 400, { error: "Ongeldig concept." });
    const key = "inbox:auto";
    const raw = await client.get(key);
    const inbox = raw ? JSON.parse(raw) : [];
    const incomingUrl = String(item.source?.url || item.sourceUrl || "").trim().replace(/#.*$/, "");
    const incomingHeadline = normalizeHeadline(item.headline);
    const isDuplicate = inbox.some(x => {
      const existingUrl = String(x.source?.url || x.sourceUrl || "").trim().replace(/#.*$/, "");
      const existingHeadline = normalizeHeadline(x.headline);
      return (incomingUrl && existingUrl && incomingUrl === existingUrl) ||
        (incomingHeadline && existingHeadline && incomingHeadline === existingHeadline);
    });
    if (isDuplicate) return send(res, 200, { status: "duplicate_skipped" });
    const sourcePolicy = sourcePolicyForItem(item);
    // Publisher feeds and unreviewed domains are discovery/link-only: do not ask AI to
    // rewrite their article text into a competing Veldio article.
    const linkOnly = sourcePolicy.status === "link_only" || sourcePolicy.status === "unapproved" || sourcePolicy.status === "unknown";
    const preparedItem = linkOnly ? {
      ...item,
      headline: String(item.source?.title || item.sourceEvidence?.title || item.headline || "").slice(0, 240),
      standfirst: "Bron gevonden — controleer onafhankelijke feiten en schrijf alleen na eigen verificatie een origineel artikel.",
      body: [],
      intro: "",
      articleText: "",
      claims: [],
      sourcePolicy,
      languagePolish: "skipped_link_only_source",
      languagePolishNote: "AI-herschrijven uitgeschakeld voor nieuwsuitgevers en niet-goedgekeurde bronnen."
    } : { ...item, sourcePolicy };
    const polishedItem = linkOnly ? preparedItem : await polishIncomingDraft(preparedItem);
    const auditedItem = auditClaims(polishedItem);
    const quality = editorialQuality(auditedItem);
    inbox.unshift({ ...auditedItem, id: "auto-" + crypto.randomUUID(), status: "draft_for_review", createdAt: new Date().toISOString(), editorialReviewRequired: true, autoPublish: false, qualityReview: quality });
    await client.set(key, JSON.stringify(inbox.slice(0, 200)));
    return send(res, 200, { status: "saved_for_review", count: Math.min(inbox.length + 1, 200) });
  }
  if (url.pathname === "/draft") {
    const topic = typeof body.topic === "string" ? body.topic.trim().slice(0,300) : "";
    const facts = Array.isArray(body.facts) ? body.facts.filter(x => typeof x === "string" && x.trim()).slice(0,20) : [];
    if (!topic || facts.length < 2) return send(res, 400, { error: "Onderwerp en minimaal twee gecontroleerde feiten zijn vereist." });
    if (!editorialRouter.configured().some(p=>p.enabled)) return send(res, 503, { error: "Geen geschikte redactionele AI-provider geconfigureerd." });
    const uniqueFacts = [...new Set(facts.map(f => f.trim()))];
    if (uniqueFacts.length < 2) return send(res, 400, { error: "Vul minimaal twee verschillende gecontroleerde feiten in." });
    try {
      const draft = await require("./editorial-ai").createEditorialDraft({
        topic, category: String(body.category || "Voetbal").slice(0,80),match:body.match||null,
        facts: uniqueFacts.map(f => f.slice(0,5000)),
        sourceUrls: (Array.isArray(body.sourceUrls) ? body.sourceUrls : []).filter(u => typeof u === "string" && /^https:\/\//i.test(u)).slice(0,10)
      }, {apiKey:GROQ_API_KEY,model:MODEL,router:editorialRouter});
      let savedDraft=null,storageWarning="";
      if (client?.isReady) {
        try { savedDraft=await require("./editorial-drafts").saveDraft(client,{payload:{draft,category:body.category,reviewNotes:body.reviewNotes||"",match:body.match||null,verifiedFacts:uniqueFacts,sources:(body.sourceUrls||[]).map(url=>({url})),imageRights:"not_needed"}}); }
        catch { storageWarning="Concept gemaakt, maar nog niet op de server bewaard. Gebruik Concept opslaan."; }
      } else storageWarning="Concept gemaakt; serveropslag is niet beschikbaar. Houd de bewerking open.";
      return send(res, 200, {status:"draft_for_review",editorialReviewRequired:true,publishingEnabled:false,draft,savedDraft,storageWarning});
    } catch(error) {
      if (error.retryAfter) res.setHeader("Retry-After", String(error.retryAfter));
      return send(res, error.status || 502, {error:error.message || "Concept kon niet worden gemaakt.", ...(error.retryAfter ? {retryAfter:error.retryAfter} : {})});
    }
  }
  if (url.pathname === "/image-prompt") {
    // Protected prompt preparation; image creation is a separate opt-in call.
    const draft = body.draft && typeof body.draft === "object" ? body.draft : body;
    const headline = String(draft.headline || draft.title || "").trim().slice(0,180);
    if (!headline) return send(res, 400, { error: "Een gecontroleerde artikelkop is verplicht." });
    const category = String(body.category || draft.category || "Voetbal").slice(0,70);
    const verifiedFacts = (Array.isArray(body.verifiedFacts) ? body.verifiedFacts : [])
      .filter(f => typeof f === "string").map(f => f.trim().slice(0,240)).filter(Boolean).slice(0,12);
    const details = body.match && typeof body.match === "object" ? body.match : {};
    const field = key => String(details[key] || "").trim().slice(0,100);
    const home = field("homeTeam"), away = field("awayTeam"), score = field("finalScore");
    const validScore = /^\d{1,2}\s*[-–:]\s*\d{1,2}$/.test(score);
    const matchVerified = home && away && validScore && verifiedFacts.length >= 2 && body.factsApproved === true;
    const scene = matchVerified
      ? `Wedstrijdillustratie: ${home} tegen ${away}, eindstand ${score}. Clubnamen als tekst, stadion alleen wanneer gecontroleerd.`
      : "Algemene voetbalnieuwsillustratie met stadion, voetbalveld of tactisch grafisch element. GEEN scorebord of wedstrijduitslag.";
    const prompt = [
      "Maak ÉÉN originele, fotorealistische, hoogwaardige 16:9 Veldio nieuwsillustratie.",
      "Visuele stijl: nachtelijk voetbalstadion, filmische schijnwerpers, dynamische rook, diepzwart, fris neon-groen, krachtige redactionele typografie, overzichtelijke compositie.",
      "Veldio linksboven; de korte gecontroleerde nieuwskop links; het belangrijkste abstracte voetbalonderwerp rechts.",
      `Artikelkop: ${JSON.stringify(headline)}. Categorie: ${JSON.stringify(category)}.`,
      scene,
      `Uitsluitend geverifieerde feiten: ${JSON.stringify(verifiedFacts)}.`,
      "Geen spelers, gezichten, voetbalshirts, sponsors, handtekeningen of nagebootste officiële clublogo's.",
      "Gebruik clubnamen als tekst, geen beschermde logo's tenzij afzonderlijk commercieel gelicentieerd en buiten het AI-beeld geplaatst.",
      "Geen verzonnen feiten, transferbedragen, datums, uitslagen, quotes of stadionnamen.",
      "Voeg klein en duidelijk toe: AI-ILLUSTRATIE. Geen overbodige tekst. Controleer spelling.",
      "Maak een origineel beeld, geen reconstructie van een bestaande pers- of wedstrijdfoto."
    ].join("\n");
    return send(res, 200, {
      status: "prompt_ready_for_review", imageGenerated: false, autoPublish: false,
      providerConfigured: !!process.env.OPENAI_API_KEY, requiresHumanReview: true,
      imageRights: "pending", ratio: "16:9", prompt,
      warnings: ["Gebruik POST /generate-article-image met approvedGeneration:true om een conceptafbeelding te maken; OPENAI_API_KEY moet op de server ingesteld zijn.", "Controleer alle tekst in het gegenereerde beeld en de commerciële rechten vóór publicatie."]
    });
  }
  if (url.pathname === "/generate-article-image") {
    if (body.approvedGeneration !== true) return send(res, 400, { error: "Expliciete toestemming voor betaalde beeldgeneratie vereist: approvedGeneration:true." });
    if (!process.env.OPENAI_API_KEY) return send(res, 503, { error: "OPENAI_API_KEY ontbreekt op de server. Beeldgeneratie is nog niet actief." });
    if (!client?.isReady) return send(res, 503, { error: "Redis-opslag niet beschikbaar." });
    const draft = body.draft && typeof body.draft === "object" ? body.draft : body;
    const headline = String(draft.headline || draft.title || "").trim().slice(0,180);
    if (!headline) return send(res, 400, { error: "Een artikelkop is verplicht." });
    const category = String(body.category || draft.category || "Voetbal").slice(0,70);
    const verifiedFacts = (Array.isArray(body.verifiedFacts) ? body.verifiedFacts : [])
      .filter(f => typeof f === "string").map(f => f.trim().slice(0,240)).filter(Boolean).slice(0,12);
    const details = body.match && typeof body.match === "object" ? body.match : {};
    const field = key => String(details[key] || "").trim().slice(0,100);
    const home = field("homeTeam"), away = field("awayTeam"), score = field("finalScore");
    const validScore = /^\d{1,2}\s*[-–:]\s*\d{1,2}$/.test(score);
    const matchVerified = home && away && validScore && verifiedFacts.length >= 2 && body.factsApproved === true;
    const scene = matchVerified
      ? `Wedstrijdillustratie: ${home} tegen ${away}, eindstand ${score}. Clubnamen als tekst, stadion alleen wanneer gecontroleerd.`
      : "Algemene voetbalnieuwsillustratie met stadion, voetbalveld of tactisch grafisch element. GEEN scorebord of wedstrijduitslag.";
    const prompt = [
      "Maak ÉÉN originele, fotorealistische, hoogwaardige 16:9 Veldio nieuwsillustratie.",
      "Visuele stijl: nachtelijk voetbalstadion, filmische schijnwerpers, dynamische rook, diepzwart, fris neon-groen, krachtige redactionele typografie, overzichtelijke compositie.",
      "Veldio linksboven; de korte gecontroleerde nieuwskop links; het belangrijkste abstracte voetbalonderwerp rechts.",
      `Artikelkop: ${JSON.stringify(headline)}. Categorie: ${JSON.stringify(category)}.`,
      scene,
      `Uitsluitend geverifieerde feiten: ${JSON.stringify(verifiedFacts)}.`,
      "Geen spelers, gezichten, voetbalshirts, sponsors, handtekeningen of nagebootste officiële clublogo's.",
      "Gebruik clubnamen als tekst, geen beschermde logo's tenzij afzonderlijk commercieel gelicentieerd en buiten het AI-beeld geplaatst.",
      "Geen verzonnen feiten, transferbedragen, datums, uitslagen, quotes of stadionnamen.",
      "Voeg klein en duidelijk toe: AI-ILLUSTRATIE. Geen overbodige tekst. Controleer spelling.",
      "Maak een origineel beeld, geen reconstructie van een bestaande pers- of wedstrijdfoto."
    ].join("\n");
    // One request at a time per server instance; avoids accidental duplicate spend.
    if (imageGenerationInProgress) return send(res, 429, { error: "Er wordt al een afbeelding gegenereerd. Probeer het later opnieuw." });
    imageGenerationInProgress = true;
    try {
      const upstream = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: { Authorization: "Bearer " + process.env.OPENAI_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ model: process.env.OPENAI_IMAGE_MODEL || "gpt-image-1", prompt, size: "1536x1024", n: 1, output_format: "png" }),
        signal: AbortSignal.timeout(110000)
      });
      const result = await upstream.json();
      const encoded = result?.data?.[0]?.b64_json;
      if (!upstream.ok || typeof encoded !== "string" || encoded.length > 14000000)
        return send(res, 502, { error: "Beeldgeneratie mislukt.", detail: String(result?.error?.message || "Geen geldig beeld ontvangen.").slice(0,300) });
      const id = require("node:crypto").randomUUID();
      await client.set("generated-image:" + id, encoded, { EX: 7 * 86400 });
      return send(res, 200, {
        status: "image_pending_review", imageGenerated: true, autoPublish: false,
        imageUrl: "https://" + (process.env.PUBLIC_HOST || "voetbalhub-redactie.onrender.com") + "/generated-image/" + id,
        imageId: id, expiresInDays: 7, imageRights: "pending", requiresHumanReview: true,
        warnings: ["Controleer feiten, spelling en commerciële rechten. Afbeelding is NIET gepubliceerd.", "De afbeelding verloopt na 7 dagen en moet voor definitieve publicatie duurzaam worden opgeslagen."]
      });
    } catch (err) {
      return send(res, 502, { error: "Beeldservice niet bereikbaar.", detail: String(err.message || err).slice(0,180) });
    } finally { imageGenerationInProgress = false; }
  }
  if (url.pathname === "/article-image") {
    if (!client?.isReady) return send(res, 503, { error: "Artikelenopslag niet beschikbaar." });
    if (body.approved !== true) return send(res, 400, { error: "Expliciete goedkeuring ontbreekt." });
    const id = typeof body.articleId === "string" ? body.articleId.trim() : "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) return send(res, 400, { error: "Ongeldig artikel-ID." });
    return send(res, 409, {error:"Keur het bestand en de onderwerpcontext goed in de centrale beeldcatalogus."});
  }
  if (url.pathname === "/publish") {
    if (!client?.isReady) return send(res, 503, { error: "Opslag niet verbonden. Controleer REDIS_URL en de Redis-verbinding in Render." });
    let reviewedDraft=null;
    if (body.editorialDraftId) {
      try {
        reviewedDraft=await require("./editorial-drafts").getDraft(client,body.editorialDraftId);
        const matchingContent=require("./editorial-drafts").fingerprint(body)===reviewedDraft.contentHash;
        if (reviewedDraft.status==="published" && matchingContent) {
          const existing=await client.get("article:"+publicationId(reviewedDraft));
          if(existing)return send(res,200,{status:"published",article:JSON.parse(existing)});
        }
        if (body.expectedRevision!==reviewedDraft.revision || reviewedDraft.status!=="approved" || !matchingContent)
          return send(res,409,{error:"Deze versie is nog niet inhoudelijk goedgekeurd of is gewijzigd. Sla op en keur de huidige tekst opnieuw goed."});
      } catch(error) { return send(res,error.status||500,{error:error.status?error.message:"Concept niet beschikbaar."}); }
    }
    if(reviewedDraft)body={...reviewedDraft.payload,approved:body.approved};
    if(body.articleKind==='transfer_news'&&!reviewedDraft)return send(res,400,{error:'Beoordeeld transferdossier vereist.'});
    if ((body.matchId || body.primaryAuthority || ["match_report", "score_update", "preview", "announcement"].includes(body.articleKind)) && !reviewedDraft)
      return send(res,400,{error:"Automatische publicatie vereist een goedgekeurd concept."});
    const automaticIssue = await automaticEvidenceIssue(body);
    if (automaticIssue) return send(res,400,{error:automaticIssue});
    const cover = articleImages.resolve({...body, ...body.draft}).article;
    if (cover) body = {...body, imageUrl:cover.imageUrl, imageSource:cover.imageSource,
      imageCredit:cover.imageCredit, imageRights:cover.imageRights, imageReview:cover.imageReview};
    let feedLifecycle;
    try { feedLifecycle = require("./feed-policy").publicationLifecycle(body.feedLifecycle); }
    catch(error) { return send(res,400,{error:error.message}); }
    let replacementRaw, replacement;
    if(body.articleKind==='transfer_news'){
      const id=publicationId(reviewedDraft);
      replacementRaw=await client.get('article:'+id);
      replacement=replacementRaw&&JSON.parse(replacementRaw);
      if(replacement?.editorialDraftId===reviewedDraft.id)return send(res,200,{status:'published',article:replacement});
      if(body.transferStatus==='rumour'){
        if(replacement)return send(res,409,{error:'Dit transferdossier bestaat al.'});
      }else if(!replacement||replacement.articleKind!=='transfer_news'||replacement.status!=='published'||
         replacement.transferStatus!=='rumour'||replacement.editorialDraftId!==body.transfer.previousDraft||
         Date.parse(body.transfer.reviewedAt)<=Date.parse(replacement.transfer.reviewedAt)){
        return send(res,409,{error:'Deze update past niet meer bij het openstaande gerucht.'});
      }
    }
    if (body.replacePreviewId) {
      if (!reviewedDraft || body.articleKind !== 'preview' || !/^uefa-\d+$/.test(body.fixture?.id || '') ||
          !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(body.replacePreviewId) ||
          !feedLifecycle || feedLifecycle.expiresAt !== body.fixture.date)
        return send(res,400,{error:"Correctie vereist een beoordeeld concept voor dezelfde interland en aftrap."});
      replacementRaw=await client.get("article:"+body.replacePreviewId);
      replacement=replacementRaw&&JSON.parse(replacementRaw);
      if (replacement?.editorialDraftId===reviewedDraft.id)
        return send(res,200,{status:"published",article:replacement});
      if (!replacement || replacement.status!=="published" || replacement.articleKind!=="preview" ||
          replacement.fixture?.id!==body.fixture.id || replacement.feedLifecycle?.expiresAt!==feedLifecycle.expiresAt ||
          !require("./editorial-desk-model").storyIssues({...replacement,draft:replacement}).length)
        return send(res,409,{error:"De bestaande voorbeschouwing komt niet in aanmerking voor deze correctie."});
    }
    const d = body.draft || {};
    const facts = Array.isArray(body.verifiedFacts) ? body.verifiedFacts.filter(x => typeof x === "string" && x.trim()) : [];
    const sources = Array.isArray(body.sources) ? body.sources.filter(s => s && typeof s.url === "string" && s.url.startsWith("https://")) : [];
    if (body.approved !== true) return send(res, 400, { error: "Expliciete goedkeuring vereist: approved moet true zijn." });
    const preflightIssues = require("./editorial-desk-model").publicationIssues(body);
    if (headlineContradictions(d)) preflightIssues.push("Tegenstrijdige kop: controleer de uitslag en herschrijf de kop.");
    if (preflightIssues.length) return send(res, 400, {error: "Publicatie geblokkeerd: " + preflightIssues.join(" "), issues: preflightIssues});
    const review = body.editorialChecks || {};
    const requiredChecks = ["originalSourceReviewed", "claimsIndependentlyChecked", "duplicateChecked", "languageChecked"];
    const missingChecks = requiredChecks.filter(key => review[key] !== true);
    if (missingChecks.length) return send(res, 400, { error: "Publicatie geblokkeerd: voltooi alle redactionele controles.", missingChecks });
    const publishBody = Array.isArray(d.body) ? d.body.filter(p => typeof p === "string").map(p => p.trim()).filter(Boolean) : [];
    // Shared preflight already checks headline, intro, paragraphs and repeated copy.
    const imageUrl = typeof body.imageUrl === "string" ? body.imageUrl.trim().slice(0,1000) : "";
    const imageSource = typeof body.imageSource === "string" ? body.imageSource.trim().slice(0,300) : "";
    const imageCredit = typeof body.imageCredit === "string" ? body.imageCredit.trim().slice(0,200) : "";
    const imageRights = typeof body.imageRights === "string" ? body.imageRights.trim() : "not_needed";
    if (imageUrl && (!/^https:\/\//i.test(imageUrl) || !["cleared","licensed"].includes(imageRights) || !imageSource || !imageCredit)) return send(res,400,{error:"Een foto vereist een HTTPS-URL, bron, naamsvermelding en bevestigde rechten (cleared/licensed)."});
    if (!imageUrl && !["not_needed","pending","rejected"].includes(imageRights)) return send(res,400,{error:"Beeldrechtenstatus zonder foto is ongeldig."});
    if (imageUrl && (!body.imageReview || body.imageReview.kitVerified !== true || body.imageReview.playerIdentityVerified !== true || body.imageReview.aiDisclosureVerified !== true)) return send(res,400,{error:"Beeldpublicatie vereist controle van tenues, spelers en AI-vermelding."});
    // Reject repeated publication even when the editor marks "duplicate checked".
    const canonical = value => String(value || "").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const incomingHeadline = canonical(d.headline);
    const incomingBody = canonical([d.standfirst, ...publishBody].join(" "));
    const existingKeys = await client.keys("article:*");
    for (const key of existingKeys) {
      const raw = await client.get(key);
      if (!raw) continue;
      let existing;
      try { existing = JSON.parse(raw); } catch { continue; }
      if (existing.status !== "published" || (replacement && key === "article:"+replacement.id)) continue;
      const oldHeadline = canonical(existing.headline);
      const oldBody = canonical([existing.standfirst, ...(Array.isArray(existing.body) ? existing.body : [])].join(" "));
      const oldWords = new Set(oldBody.split(" ").filter(w => w.length > 4));
      const newWords = new Set(incomingBody.split(" ").filter(w => w.length > 4));
      const shared = [...oldWords].filter(w => newWords.has(w)).length;
      const overlap = Math.min(oldWords.size, newWords.size) ? shared / Math.min(oldWords.size, newWords.size) : 0;
      const sameRecoveredMatch = body.articleKind === 'match_report' && existing.articleKind === 'match_report' &&
        body.match && existing.match &&
        body.match.playedAt === existing.match.playedAt &&
        canonical(body.match.homeTeam) === canonical(existing.match.homeTeam) &&
        canonical(body.match.awayTeam) === canonical(existing.match.awayTeam);
      if ((body.matchId && body.matchId === existing.matchId) || sameRecoveredMatch || incomingHeadline === oldHeadline || (oldWords.size >= 18 && newWords.size >= 18 && overlap >= 0.88)) {
        return send(res, 409, { error: "Dubbele publicatie geblokkeerd: een vrijwel identiek artikel bestaat al.", existingArticleId: existing.id });
      }
    }
    if (!cover) return send(res, 422, {error:"Publicatie geblokkeerd: geen passend goedgekeurd artikelbeeld."});
    const compactVerified = reviewedDraft && publishBody.length < 3 && imageUrl &&
      (body.matchId || body.articleKind === "preview" || require("./editorial-desk-model").briefEligible(body));
    if (feedLifecycle?.kind === 'preview' && Date.parse(feedLifecycle.expiresAt) <= Date.now())
      return send(res,409,{error:"Voorbeschouwing verlopen: de aftrap is bereikt."});
    const now = new Date().toISOString();
    const article = { ...(compactVerified ? {compactVerified:true} : {}), ...(feedLifecycle ? {feedLifecycle} : {}), id: reviewedDraft ? publicationId(reviewedDraft) : crypto.randomUUID(), ...(body.matchId ? {matchId:body.matchId} : {}), ...(body.articleKind ? {articleKind:body.articleKind} : {}), ...(body.imageCategory ? {imageCategory:body.imageCategory} : {}), status: "published", author: "Veldio Redactie", headline: d.headline.slice(0,200), standfirst: d.standfirst.slice(0,500), body: publishBody.slice(0,5), why_it_matters: String(d.why_it_matters || "").slice(0,1000), category: String(body.category || "Voetbal").slice(0,80), publishedAt: now, ...(body.match ? {match: body.match} : {}), ...(reviewedDraft && body.fixture ? {fixture:body.fixture} : {}), verifiedFacts: facts, sources, editorialChecks: requiredChecks.reduce((out, key) => (out[key] = true, out), {}), ...(imageUrl ? {imageUrl,imageSource,imageCredit,imageRights,imageReview:body.imageReview} : {imageRights}), autoPublish: false };
    if(body.articleKind==='transfer_news'){
      const {player,club,cover,reviewedAt}=body.transfer;
      Object.assign(article,{transferStatus:body.transferStatus,transfer:{player,club,cover,reviewedAt},editorialDraftId:reviewedDraft.id});
    }
    if (reviewedDraft) Object.assign(article,require('./editorial-recovery-desk').publicationExampleMetadata(article,reviewedDraft.payload));
    if (replacement) {
      if(body.articleKind==='transfer_news'){
        const oldSources=replacement.sources.filter(s=>!sources.some(n=>n.url===s.url));
        article.sources=[...sources,...oldSources];
        article.originalPublishedAt=replacement.publishedAt;
        article.updatedAt=now;
        const written=await require('./editorial-revisions64').archiveAndReplace(client,'article:'+article.id,
          'article-revision:transfer:'+article.id+':'+replacement.editorialDraftId,replacementRaw,article);
        if(Number(written)!==1)return send(res,409,{error:'Transferbericht intussen gewijzigd.'});
      }else{
      Object.assign(article,{publishedAt:replacement.publishedAt,updatedAt:now,editorialDraftId:reviewedDraft.id});
      const written=await require("./editorial-revisions64").archiveAndReplace(client,"article:"+article.id,
        "article-revision:preview:"+article.id,replacementRaw,article);
      if (Number(written)!==1) return send(res,409,{error:"De bestaande voorbeschouwing is intussen gewijzigd."});
      }
    } else {
      const written=await client.set("article:" + article.id, JSON.stringify(article), {NX:true});
      if(written===null&&body.articleKind==='transfer_news')return send(res,409,{error:'Transferdossier bestaat al.'});
      if(written===null){const existing=await client.get("article:"+article.id);return send(res,200,{status:"published",article:JSON.parse(existing)});}
    }
    if(reviewedDraft) { try {await require("./editorial-drafts").markPublished(client,reviewedDraft,article.id);} catch {console.warn("Published article retained; draft status update deferred.");} }
    return send(res, 200, { status: "published", article });
  }
  return send(res, 404, { error: "Onbekend endpoint." });
}
async function start() {
  if (client) {
    // Listen immediately; storage routes report 503 while Redis reconnects.
    client.on("ready", () => {
      // Finish older fact-reviewed revisions first, then carefully copyedit
      // previously published supplier narration. Both operations archive the
      // original and are safe to repeat after Redis reconnects.
      require("./article-feed-recovery").restore(client).then(() => require("./editorial-revisions64").apply(client, async () =>
        (await football47.get("eredivisie")).fixtures || []
      )).then(() => require("./editorial-match-copyedit96").apply(client))
       .catch(error => console.error("Published match revision/copyedit failed:", error.message));
      getArticles("all").catch(error => console.error("Article image migration:", error.message));
    });
    client.connect().then(() => console.log("Redis connected"))
      .catch(() => console.error("Redis connection unavailable; background reconnect enabled."));
  } else {
    console.warn("REDIS_URL is not configured; storage endpoints will return 503 until configured.");
  }
  const server = http.createServer((req,res) => { handle(req,res).catch(() => send(res,500,{error:"Interne serverfout."})); });
  server.requestTimeout=15000;server.headersTimeout=10000;server.keepAliveTimeout=5000;
  server.listen(PORT, "0.0.0.0", () => console.log("Veldio API listening on", PORT));
}
start();

