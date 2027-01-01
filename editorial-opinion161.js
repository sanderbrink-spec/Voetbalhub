'use strict';
const staff=require('./editorial-journalists154');
const mix=require('./editorial-mix158');

// One manuscript, two explicitly simulated perspectives. No extra model call.
function commission({candidate,group,writer,facts,compact,published,now,focused,omitStats}){
 if(focused||candidate.transferStatus||group.officialFinalCandidate||group.officialReactionCandidate||
    !staff.validWriter(writer)||writer==='Ruben'||!mix.due(published,now))return null;
 const text=facts.join(' ');
 if(/\b(?:blessure\w*|ziek\w*|overleden|strafzaak|schorsing|gerucht\w*|injur\w*|suspension|rumou?rs?|overlijden|misbruik|onderzoek naar)\b/i.test(text))return null;
 const match=!!group.matchRecord;
 if(match){
  // A result, formation or possession percentage alone cannot establish tactics.
  if(candidate.kind!=='match_report'||compact||omitStats||facts.length<5||
     !/\b(?:drukzetten|hoge druk|omschakeling|formatiewijziging|tactische wissel|schakelde over|pressing)\b/i.test(text))return null;
 }else if(candidate.kind!=='announcement'||!mix.suitable(facts)||
    !(candidate.primaryAuthority==='club_decision'||(candidate.primaryAuthority==='association_decision'&&
      /\b(?:oeuvre award|selectie|opgeroepen)\b/i.test(candidate.topic))))return null;
 const other=writer==='Roy'?'Mark':writer==='Lisa'?'Thomas':writer==='Sophie'?'Lisa':'Roy';
 return {writer,mode:match?'tactiek':compact?'column':'debat',other:compact?null:other};
}
function instructions(plan){
 if(!plan)return '';
 const {writer,other,mode}=plan;
 const counter=other?staff.profiles[other]:null;
 return [
  'Schrijf als '+writer+' een scherpe '+(other?'AI-discussie':'persoonlijke column')+' voor de rubriek Opinie. Geef de kop een prikkelend waardeoordeel na “Opinie | ”. De intro blijft feitelijk en noemt de bron bij club- of bondsnieuws.',
  'Kies een concreet dilemma. Gebruik een originele vergelijking, ritme of retorische vraag. De ik-vorm mag in de gemarkeerde afwegingen. Geen eigen waarneming, verzonnen gesprek, citaat, intentie, voorspelling of onbewezen oorzaak.',
  mode==='tactiek'?'Behoud uitslag en chronologie. Weeg de gedocumenteerde tactische keuze. Leid geen spelbeeld af uit cijfers.':'Houd alle voorwaarden en bronvermeldingen intact.',
  other?'Gebruik drie tot vijf alinea’s. Eventuele feitelijke alinea’s komen eerst. Eindig met precies deze drie alinea’s in volgorde.':'Gebruik precies twee korte alinea’s.',
  '“Stelling | ” bevat jouw uitgesproken visie op één bewezen detail.',
  other?'“Tegenstem | '+other+' (AI) ” geeft het sterkste tegengestelde argument op grond van een ander feit. Schrijf in deze stem: '+counter.beat+'. '+counter.voice+' '+counter.pitfall+' Dit is een gesimuleerde redactionele stem, geen interview.':'Open de slotalinea na het label met het sterkste tegenargument uit een ander feit.',
  '“Oordeel | ” bevat jouw reactie in de ik-vorm. Leg uit waarom één belang zwaarder weegt. Gebruik per alinea een ander bewezen detail. Geen ondertekening. Bij te weinig basis uitsluitend feitelijk nieuws zonder labels en zonder ik-vorm.'
 ].join(' ');
}
const marker=/\b(?:Opinie|Stelling|Tegenstem|Oordeel)\s*\|/gi;
const personal=/\b(?:ik|mij|mijns inziens|volgens mij|naar mijn mening)\b/i;
function classify(draft,plan){
 const {headline='',standfirst='',intro='',body}=draft;
 if(!Array.isArray(body)||body.some(p=>typeof p!=='string'))return 'invalid';
 const fields=[headline,standfirst,intro,...body];
 const count=fields.reduce((n,s)=>n+(String(s).match(marker)||[]).length,0);
 if(!count)return personal.test(fields.join(' '))||/^Opinie\b/i.test(headline)?'invalid':null;
 if(!plan||!/^Opinie\s*\|\s*\S/i.test(headline))return 'invalid';
 const size=plan.other?3:2;
 if(count!==size+1||body.length<size||fields.slice(0,-size).some(s=>personal.test(s)))return 'invalid';
 if(!/^Stelling\s*\|\s*\S/i.test(body.at(-size))||!/^Oordeel\s*\|\s*\S/i.test(body.at(-1))||
    !/\bik\b/i.test(body.at(-1)))return 'invalid';
 if(plan.other){
  const prefix='Tegenstem | '+plan.other+' (AI) ';
  if(!body.at(-2).startsWith(prefix)||!body.at(-2).slice(prefix.length).trim())return 'invalid';
 }
 if(/\b(?:ik zag|ik hoorde|ik sprak|ik was erbij|mijn bronnen|volgens mijn bronnen)\b/i.test(fields.join(' ')))return 'invalid';
 return 'Opinie';
}
const review=' Beoordeel Stelling, eventuele Tegenstem en Oordeel als herkenbare persoonlijke interpretaties. De naam direct na Tegenstem met (AI) is een gesimuleerde Veldio-stem, geen bron. Bevat de tekst een verzonnen gesprek, waarneming, motief, voorspelling of onbewezen tactische oorzaak, keur af. Geef opinionSupported:true alleen bij een scherpe stelling, een wezenlijk tegengesteld argument op basis van een ander gecontroleerd feit en een inhoudelijke repliek die uitlegt waarom één argument zwaarder weegt. Toets ook de kop en alle feitelijke onderdelen volledig. Een mening kan nooit bewijs zijn.';
module.exports={commission,instructions,classify,review};
