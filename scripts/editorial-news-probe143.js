'use strict';
// Manual, read-only shadow probe. No credentials, writes, AI or publication.
const {scanWithFallback}=require('./editorial-gal-shadow143');
const {scanOfficialReserve}=require('./editorial-official-shadow143');
const {researchOfficial,supplementResearch}=require('./editorial-news-research143');
const {officialPage,partnerDocuments}=require('./automatic-publication');
const {media,summarize}=require('./editorial-transfer-rumours143');
async function main(){
 const report=await scanWithFallback(media,{now:Date.now(),officialScanner:scanOfficialReserve});
 const supplement=await supplementResearch(report,{now:Date.now(),officialScanner:scanOfficialReserve,limit:30});
 const research=await researchOfficial(supplement.hints,{now:Date.now(),reader:officialPage,partnerFinder:partnerDocuments,limit:30});
 const categories={};
 for(const item of report.results)for(const category of item.categories)categories[category]=(categories[category]||0)+1;
 console.log(JSON.stringify({attribution:report.attribution,status:report.status,source:report.source,docStatus:report.docStatus??null,docRetryAt:report.docRetryAt,requests:report.requests+(supplement.supplement?.requests||0)+research.counts.selected,supplement:supplement.supplement,researchableBeforeSupplement:supplement.before,researchableAfterSupplement:supplement.after,counts:report.counts,attempts:report.attempts,sources:report.sources??null,categories,transferRumours:summarize(report.results,Date.now()),research:research.counts,researchByCategory:research.byCategory,reviewLog:research.reviewLog,researchStatus:research.statusCounts,researchAudit:research.audit,researchCandidates:research.candidates,verifiedPublisherTimestamps:research.counts.current,confirmedIndependentFacts:0,articlesWritten:0,articlesPublished:0},null,2));
 if(!report.results.length||!research.counts.current)process.exitCode=2;
}
main().catch(e=>{console.error('Shadow probe failed:',e.message,JSON.stringify({attempts:e.attempts??[],requests:e.requests??null,docRetryAt:e.docRetryAt??null}));process.exitCode=1;});
