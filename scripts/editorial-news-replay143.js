'use strict';
// Offline replay of the current-news portion of stored Veldio run reports.
// Distinct URLs are not necessarily distinct stories or independent sources.
const {classifyHeadline}=require('./editorial-news-shadow143');
const outcomes=new Set(['no_national_relevance','unsupported_result','duplicate_primary_source',
 'confirmed_oranje_draw','international_scorers','verified_first_party_reaction',
 'primary_authority','partner_found','no_corroboration','used_as_draw_evidence']);
function replay(reports){
 const links=new Map();
 let observations=0;
 for(const report of reports){
  if(!Array.isArray(report?.signals))throw TypeError('Expected report.signals');
  for(const s of report.signals){
   if(!outcomes.has(s?.outcome)||typeof s.topic!=='string'||!s.topic.trim()||typeof s.url!=='string')continue;
   let url;
   try{url=new URL(s.url);}catch{continue;}
   if(url.protocol!=='https:'||url.username||url.password)continue;
   url.hash='';
   for(const key of [...url.searchParams.keys()])if(/^(?:utm_|fbclid$|gclid$)/i.test(key))url.searchParams.delete(key);
   url.searchParams.sort();
   observations++;
   // Supply reports newest first. Do not mix multiple outcomes for one URL.
   if(!links.has(url.href))links.set(url.href,s);
  }
 }
 const categories={},outcomeCounts={};
 let classified=0;
 for(const s of links.values()){
  const labels=classifyHeadline(s.topic);
  if(labels.length)classified++;
  outcomeCounts[s.outcome]=(outcomeCounts[s.outcome]||0)+1;
  for(const label of labels)categories[label]=(categories[label]||0)+1;
 }
 return {observations,uniqueUrls:links.size,classified,unclassified:links.size-classified,
  categories,outcomeCounts,publicationAllowed:false};
}
if(require.main===module){
 const paths=process.argv.slice(2);
 if(!paths.length)throw Error('Provide report.json files, newest first');
 console.log(JSON.stringify(replay(paths.map(p=>JSON.parse(require('node:fs').readFileSync(p,'utf8')))),null,2));
}
module.exports={replay};
