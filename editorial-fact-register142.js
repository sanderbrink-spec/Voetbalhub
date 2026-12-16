'use strict';

// References belong to the exact, already verified dossier version. This
// module never determines whether an upstream fact is true or publishable.
function factCards(facts){
 return Array.isArray(facts)?facts.map((text,index)=>({id:'F'+(index+1),index,text})):[];
}

// Filtering is a writer-only operation. Retain the original reference so
// independent reviewer findings can be translated even after dropping stats.
function writerFactMap(selectedCards){
 return selectedCards.map((card,index)=>({writerFactId:'F'+(index+1),reviewFactId:card.id}));
}

// The existing literal-source guard is supplied by the verification layer.
// Keep identical scope, quote lengths and F identifiers to the legacy ledger.
function independentReviewEvidenceLedger(candidate,docs,literalClaimQuote){
 if(!Array.isArray(candidate?.facts)||!Array.isArray(docs))return [];
 return candidate.facts.slice(0,20).flatMap((fact,index)=>{
  if(typeof fact?.text!=='string'||!Array.isArray(fact.evidence))return [];
  const citations=fact.evidence.filter(e=>Number.isInteger(e?.source)&&
   typeof e?.quote==='string'&&typeof docs[e.source]?.text==='string'&&
   literalClaimQuote(docs[e.source].text,e.quote)).map(e=>({
    sourceIndex:e.source,quote:e.quote.slice(0,650)
   }));
  return citations.length?[{id:'F'+(index+1),fact:fact.text.slice(0,650),citations}]:[];
 });
}
module.exports={factCards,writerFactMap,independentReviewEvidenceLedger};
