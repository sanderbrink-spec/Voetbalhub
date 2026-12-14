'use strict';
// Manual, read-only shadow probe. No credentials, writes, AI or publication.
const {scanWithFallback}=require('./editorial-gal-shadow143');
const {scanOfficialReserve}=require('./editorial-official-shadow143');
const {candidates}=require('./editorial-news-source-review143.json');
async function main(){
 const report=await scanWithFallback(candidates,{now:Date.now(),officialScanner:scanOfficialReserve});
 const categories={};
 for(const item of report.results)for(const category of item.categories)categories[category]=(categories[category]||0)+1;
 console.log(JSON.stringify({attribution:report.attribution,status:report.status,source:report.source,docStatus:report.docStatus??null,docRetryAt:report.docRetryAt,requests:report.requests,counts:report.counts,attempts:report.attempts,sources:report.sources??null,categories,verifiedPublicationDates:0,articlesWritten:0,articlesPublished:0},null,2));
 if(!report.results.length)process.exitCode=2;
}
main().catch(e=>{console.error('Shadow probe failed:',e.message,JSON.stringify({attempts:e.attempts??[],requests:e.requests??null,docRetryAt:e.docRetryAt??null}));process.exitCode=1;});
