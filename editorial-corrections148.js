'use strict';
const corrections=[
 ['fb784376-3a2b-56b0-a679-7728e8aa69df','sm-19714564','had NEC 15 schoten op doel tegenover 8 voor AZ Alkmaar.',[
 'AZ Alkmaar – NEC Nijmegen eindigde in 0-1.',
 'Sportmonks registreerde voor AZ Alkmaar 8 en voor NEC Nijmegen 15 bij schoten.',
 'Sportmonks registreerde voor AZ Alkmaar 4 en voor NEC Nijmegen 4 bij schoten op doel.'
 ],'NEC had vijftien doelpogingen, AZ acht. Beide ploegen schoten vier keer op doel.',
 'De eerdere versie verwarde alle schoten met schoten op doel.'],
 ['e6c5181f-a5e9-50dc-aec2-7cbfcad96eca','sm-19714550',' met een kopbal.',[
 'PSV – PEC Zwolle eindigde in 1-0.',
 'Sportmonks registreerde voor PSV 26 en voor PEC Zwolle 3 bij schoten.'
 ],'','De beschrijving van de treffer als kopbal is niet bevestigd en is verwijderd.']
];
function prepare(article){
 const row=corrections.find(([id,match])=>id===article?.id&&match===article.matchId);
 if(!row||article.status!=='published'||!article.sources?.some(x=>x.url==='https://www.sportmonks.com/football-api/')||
 !row[3].every(s=>article.verifiedFacts?.includes(s))||!Array.isArray(article.body))return null;
 const bad=row[2];
 if(!article.body.some(p=>p.includes(bad)))return null;
 const body=article.body.map(p=>row[4]?p.replace('In de wedstrijd, die in de Eredivisie speelronde 16 op 13 december 2026 plaatsvond, '+bad,row[4]):p.replace(bad,'.'));
 if(body.some(p=>p.includes(bad)))return null;
 if(row[4])body[0]=body[0].replace('Het enige doelpunt werd gemaakt door Bryan Linssen, waardoor NEC al bij rust in de leiding kwam.', 'AZ kwam na de treffer van Linssen niet meer langszij.');
 else if(body[0].includes('PSV schoot 26 keer, Zwolle drie.')&&article.verifiedFacts.some(f=>f.includes('minuut 52 een doelpunt van Ricardo Pepi')))
  body[0]='PSV schoot 26 keer, PEC Zwolle drie keer. Pas in de 52e minuut viel het enige doelpunt van de wedstrijd.';
 const draft={headline:article.headline,standfirst:article.standfirst,body};
 const desk=require('./editorial-desk-model');
 if(desk.matchNarrativeIssues({...article,draft}).length)return null;
 return {...article,body,updatedAt:new Date().toISOString(),correctionNote:row[5]};
}
async function apply(client,write,logger){
 for(const [id] of corrections){
  const key='article:'+id,history='article-revision:148:'+id;
  const [raw,prior]=await client.mGet([key,history]);
  if(!raw||prior)continue;
  const next=prepare(JSON.parse(raw));
  if(next&&await write(client,key,history,raw,next))logger.info('148 correctie opgeslagen',id);
 }
}
module.exports={prepare,apply};
