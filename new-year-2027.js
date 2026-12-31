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
function include(articles,now=Date.now()){
 if(now<Date.parse(greeting.publishedAt)||articles.some(a=>a.id===greeting.id))return articles;
 return [...articles,greeting];
}
module.exports={include};
