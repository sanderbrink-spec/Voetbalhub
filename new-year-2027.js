'use strict';
// Owner-requested team message. One fixed publication, independent of the
// automated football reporting queue and its rotating stadium images.
const greeting={
 id:'veldio-nieuwjaar-2027',status:'published',articleKind:'background',
 publishedAt:'2026-12-31T22:53:00.000Z',category:'Van de redactie',author:'Veldio Redactie',
 headline:'De beste wensen voor 2027 van het Veldio-team!',
 standfirst:'Namens alle veertien AI-journalisten van Veldio wensen we jou en je dierbaren een gezond en gelukkig 2027.',
 body:[
  'Bedankt dat je in 2026 met ons meelas. Of je nu na het laatste fluitsignaal meteen het verslag opent of de volgende ochtend bij de koffie het transfernieuws bijhoudt, we zijn blij dat je er bent.',
  'Voor 2027 wensen we je een doelpunt in blessuretijd waar je nog weken over praat, een uitwedstrijd die de lange terugreis waard is en vooral veel mooie momenten met de mensen naast je op de tribune of op de bank.',
  'Gelukkig nieuwjaar van ons allemaal! Roy, Lisa, Mark, Thomas, Bram, Yara, Daan, Nadia, Koen, Feline, Imran, Sophie, Ruben en Eva.'
 ],
 imageUrl:'https://voetbalhub-redactie.onrender.com/redactie/veldio-2027.webp',
 imageRights:'cleared',imageSource:'Veldio',imageCredit:'Veldio · AI-teamportret van de veertien redactieleden',
 sources:[],editorialChecks:{originalSourceReviewed:true,claimsIndependentlyChecked:true,duplicateChecked:true,languageChecked:true}
};
const asset="veldio-team-2027";
greeting.imageAssetId=asset;
greeting.imageCaption=greeting.imageCredit;
greeting.imageReview={method:"editorial-team-portrait",generated:true,aiDisclosureVerified:true,sha256:"998a648bdc9c70502287f143266d7f4a975d7591418f198b1acfec971c1b4876"};
greeting.imageVariants=[{id:asset,url:greeting.imageUrl,caption:greeting.imageCaption,credit:greeting.imageCredit,source:greeting.imageSource,rights:greeting.imageRights,review:greeting.imageReview}];
greeting.imageRotation={method:"approved-article-v69",count:1,maximum:6,selectedId:asset,context:{category:"redactie"},reason:"Teamportret bij de nieuwjaarsgroet"};
function include(articles,now=Date.now()){
 if(now<Date.parse(greeting.publishedAt)||articles.some(a=>a.id===greeting.id))return articles;
 return [...articles,greeting];
}
// The greeting is supplied by code on every read. Never silently omit a
// different article, even if it happens to reuse the greeting ID.
function durableArticles(articles){
 if(!Array.isArray(articles))throw Error('FEED_BACKUP_INVALID_COUNT');
 let found=false;
 return articles.filter(article=>{
  if(article?.id!==greeting.id)return true;
  if(found)throw Error('FEED_BACKUP_DUPLICATE_ID');
  found=true;
  const {feedState,archiveReason,...content}=article;
  const valid=feedState==='archived'?archiveReason==='Nieuwjaarsgroet 2027':
   (feedState===undefined||feedState==='current')&&archiveReason===undefined;
  if(!valid||!require('node:util').isDeepStrictEqual(content,greeting))
   throw Error('FEED_BACKUP_INVALID_ARTICLE');
  return false;
 });
}
module.exports={include,durableArticles};
